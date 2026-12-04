"""Publish a verified CRA build through the existing Caddy document root."""
import ctypes
import fcntl
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shlex
import signal
import shutil
import subprocess
import sys
import tarfile
import tempfile
from urllib.parse import quote, urlsplit
from urllib.request import Request, urlopen

COMMIT = re.compile(r"[0-9a-f]{40}")
RELEASE = re.compile(r"release-[0-9a-f]{40}-[a-z0-9_]+")
REQUIRED = {"index.html", "version.json", "asset-manifest.json", "service-worker.js"}
HASHED_STATIC = re.compile(r"static/(?:js|css|media)/[^/]+\.[0-9a-f]{8,}(?:\.chunk)?\.[a-z0-9]+")


def static_path(name):
    path = PurePosixPath(name)
    return (
        not path.is_absolute()
        and name == path.as_posix()
        and all(part not in {".", ".."} and not part.startswith(".") for part in path.parts)
        and (len(path.parts) == 1 or path.parts[0] == "static")
        and path.suffix in {".html", ".json", ".txt", ".css", ".js", ".map", ".png",
                            ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".woff", ".woff2",
                            ".ttf", ".eot", ".webp", ".otf"}
    )


def deployment_paths(value):
    root = Path(value)
    if (str(root) != value or not root.is_absolute() or len(root.parts) < 4
            or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]*", root.name)
            or root.parent.resolve() != root.parent):
        raise ValueError("Expected the canonical, dedicated Caddy document root")
    releases = root.parent / f".{root.name}-releases"
    if releases.resolve() != releases:
        raise ValueError("Unexpected release directory symlink")
    return root, releases


def is_compatible_asset(name):
    return static_path(name) and HASHED_STATIC.fullmatch(name) is not None


def verify_release(directory, commit, *, installed=False):
    metadata = json.loads((directory / "version.json").read_text())
    if not COMMIT.fullmatch(commit) or metadata["commit"] != commit or metadata["dirty"] is not False:
        raise ValueError("Build revision differs from the requested clean commit")
    hashes = metadata["files"]
    if not REQUIRED - {"version.json"} <= hashes.keys():
        raise ValueError("Incomplete CRA artifact")
    actual = {
        path.relative_to(directory).as_posix()
        for path in directory.rglob("*") if path.is_file() and path.name != "version.json"
    }
    if not hashes.keys() <= actual or any(
        not installed or not is_compatible_asset(name) or (directory / name).resolve() != directory / name
        for name in actual - hashes.keys()
    ):
        raise ValueError("Files differ from the build manifest")
    for name, digest in hashes.items():
        path = directory / name
        if not static_path(name) or path.resolve() != path or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Invalid artifact file: {name}")
    entries = json.loads((directory / "asset-manifest.json").read_text())["entrypoints"]
    if not entries or not all(item in hashes for item in entries):
        raise ValueError("Missing CRA entrypoint")
    return hashes


def verified_hashes(directory, commit):
    if commit is None:
        return legacy_hashes(directory)
    hashes = verify_release(directory, commit, installed=True)
    hashes["version.json"] = hashlib.sha256((directory / "version.json").read_bytes()).hexdigest()
    return hashes


def legacy_hashes(directory):
    manifest = json.loads((directory / "asset-manifest.json").read_text())
    paths = {"index.html", "asset-manifest.json", *manifest.get("entrypoints", [])}
    hashes = {}
    for name in paths:
        path = directory / name
        if not static_path(name) or not path.is_file() or path.resolve() != path:
            raise ValueError(f"Unexpected legacy artifact file: {name}")
        hashes[name] = hashlib.sha256(path.read_bytes()).hexdigest()
    return hashes


def site_origin(origin):
    parsed = urlsplit(origin)
    if parsed.scheme not in {"https", "http"} or not parsed.hostname or parsed.path not in {"", "/"} or (
        parsed.username or parsed.password or parsed.query or parsed.fragment
    ):
        raise ValueError("Use the existing Caddy site origin")
    return origin.rstrip("/")


def verify_served(directory, origin, commit):
    origin = site_origin(origin)
    hashes = verified_hashes(directory, commit)
    hashes[""] = hashes["index.html"]
    for name, digest in hashes.items():
        url = origin + "/" + quote(name)
        headers = {"Cache-Control": "no-cache", "Accept-Encoding": "identity"}
        with urlopen(Request(url, headers=headers), timeout=15) as result:
            if result.geturl() != url or hashlib.sha256(result.read()).hexdigest() != digest:
                raise ValueError(f"Caddy served different content for /{name}")


def verify_backend(release, origin, commit):
    if commit is None or not json.loads((release / "version.json").read_text()).get("requiresPdfReports"):
        return
    endpoint = site_origin(origin) + "/api/database/openapi.json"
    with urlopen(Request(endpoint, headers={"Cache-Control": "no-cache"}), timeout=10) as result:
        if result.geturl() != endpoint:
            raise ValueError("The PDF backend check must use the configured Caddy origin")
        paths = json.load(result).get("paths", {})
    for path in ("/reports/shopping-list/{beer_id}/pdf", "/reports/finished-brews/pdf"):
        content = paths.get(path, {}).get("get", {}).get("responses", {}).get("200", {}).get("content", {})
        if "application/pdf" not in content:
            raise ValueError("Deploy BeerDataStore with PDF reports before publishing this UI")


def unpack(release):
    with tarfile.open(fileobj=sys.stdin.buffer, mode="r|*") as archive:
        for member in archive:
            if not member.isfile() or not static_path(member.name):
                raise ValueError(f"Unexpected archive entry: {member.name}")
            path = release / member.name
            path.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(member) as source, path.open("xb") as target:
                shutil.copyfileobj(source, target)
            path.chmod(0o644)
    for path in release.rglob("*"):
        if path.is_dir():
            path.chmod(0o755)


def carry_static_assets(previous, release):
    # An open tab keeps the webpack runtime and hashed URLs from its original release.
    for source in (previous / "static").rglob("*"):
        name = source.relative_to(previous).as_posix()
        if not is_compatible_asset(name) or not source.is_file():
            continue
        target = release / name
        if source.resolve() != source or target.resolve() != target:
            raise ValueError(f"Unexpected symlink for static asset: {name}")
        if source == target:
            continue
        if target.exists():
            if source.read_bytes() != target.read_bytes():
                raise ValueError(f"Different content at hashed static asset: {name}")
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        for parent in target.relative_to(release).parents:
            if parent != PurePosixPath("."):
                (release / parent).chmod(0o755)
        with tempfile.TemporaryDirectory(dir=target.parent) as temp:
            staged = Path(temp) / target.name
            shutil.copyfile(source, staged)
            staged.chmod(0o644)
            staged.replace(target)


def switch(root, release):
    with tempfile.TemporaryDirectory(dir=root.parent) as temp:
        link = Path(temp) / "next"
        link.symlink_to(release)
        link.replace(root)


def exchange(first, second):
    """Atomically exchange the existing directory with a release symlink on Linux."""
    rename = ctypes.CDLL(None, use_errno=True).renameat2
    rename.argtypes = (ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint)
    rename.restype = ctypes.c_int
    if rename(-100, os.fsencode(first), -100, os.fsencode(second), 2) != 0:
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error))


def adopt_legacy(root, legacy, release, origin, commit):
    if legacy.exists() or legacy.is_symlink():
        raise ValueError("Existing legacy snapshot requires operator review")
    legacy_hashes(root)
    try:
        legacy.symlink_to(release)
        exchange(root, legacy)
        verify_served(release, origin, commit)
    except BaseException:
        if legacy.is_dir() and not legacy.is_symlink() and root.is_symlink():
            exchange(root, legacy)
        if legacy.is_symlink() and legacy.readlink() == release:
            legacy.unlink()
        raise


def active_release(root, releases):
    if root.is_symlink():
        previous = root.resolve(strict=True)
        if previous.parent != releases or not previous.is_dir() or not (
            RELEASE.fullmatch(previous.name) or previous.name == "legacy"
        ):
            raise ValueError("Document root points outside managed releases")
        return previous
    if root.is_dir() and (root / "index.html").is_file() and (root / "asset-manifest.json").is_file():
        return None
    raise ValueError("Existing dedicated CRA document root required")


def remote(action, root_value, origin, revision):
    root, releases = deployment_paths(root_value)
    if action != "bootstrap":
        active_release(root, releases)
    try:
        releases.mkdir(mode=0o755)
        releases.chmod(0o755)
    except FileExistsError:
        if not releases.is_dir():
            raise
    with (releases / ".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if action == "bootstrap":
            if root.exists() or root.is_symlink() or any(path.name != ".lock" for path in releases.iterdir()):
                raise ValueError("Bootstrap requires an unused document root and release directory")
            if not COMMIT.fullmatch(revision):
                raise ValueError("Expected the full Git SHA")
            release = Path(tempfile.mkdtemp(prefix=f"release-{revision}-", dir=releases))
            try:
                unpack(release)
                verify_release(release, revision)
                verify_backend(release, origin, revision)
                release.chmod(0o755)
                switch(root, release)
                verify_served(release, origin, revision)
            except BaseException:
                if root.is_symlink() and root.readlink() == release:
                    root.unlink()
                shutil.rmtree(release)
                raise
            print(f"Serving {revision} ({release.name})")
            return
        previous = active_release(root, releases)
        if action == "publish":
            if not COMMIT.fullmatch(revision):
                raise ValueError("Expected the full Git SHA")
            release = Path(tempfile.mkdtemp(prefix=f"release-{revision}-", dir=releases))
            unpack(release)
            verify_release(release, revision)
            release.chmod(0o755)
            commit = revision
        else:
            if revision != "legacy" and not RELEASE.fullmatch(revision):
                raise ValueError("Select a previous release by directory name")
            release = releases / revision
            if release.resolve() != release:
                raise ValueError("Unexpected release symlink")
            commit = None if revision == "legacy" else revision.split("-")[1]
            verified_hashes(release, commit)
        verify_backend(release, origin, commit)
        if previous is not None:
            previous_commit = None if previous.name == "legacy" else previous.name.split("-")[1]
            verified_hashes(previous, previous_commit)
        carry_static_assets(previous or root, release)
        if previous is None:
            adopt_legacy(root, releases / "legacy", release, origin, commit)
        else:
            try:
                switch(root, release)
                verify_served(release, origin, commit)
            except BaseException:
                switch(root, previous)
                raise
        print(f"Serving {commit or 'legacy'} ({release.name})")


def local(arguments):

    host = os.environ["BRAUHAUS_DEPLOY_HOST"]
    root = os.environ["BRAUHAUS_DEPLOY_ROOT"]
    origin = os.environ["BRAUHAUS_DEPLOY_ORIGIN"]
    if not re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_.@-]*", host):
        raise ValueError("Invalid SSH hostname/alias")
    if len(arguments) == 2 and arguments[0] == "--rollback":
        action, revision = "rollback", arguments[1]
    elif not arguments or arguments == ["--bootstrap"]:
        action = "bootstrap" if arguments else "publish"
        revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
        if subprocess.check_output(["git", "status", "--porcelain"]):
            raise ValueError("Publish requires a clean checkout")
    else:
        raise ValueError("Usage: deploy-ui.py [--bootstrap | --rollback <release-directory>]")
    command = shlex.join(["python3", "-c", Path(__file__).read_text(), action, root, origin, revision])
    if action == "rollback":
        subprocess.run(["ssh", "--", host, command], check=True)
        return
    directory = Path("build").resolve()
    hashes = verify_release(directory, revision)
    with tempfile.TemporaryFile() as payload:
        with tarfile.open(fileobj=payload, mode="w") as archive:
            for name in sorted({*hashes, "version.json"}):
                archive.add(directory / name, arcname=name, recursive=False)
        payload.seek(0)
        subprocess.run(["ssh", "--", host, command], stdin=payload, check=True)


def terminate(_signal, _frame):
    raise SystemExit(143)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, terminate)
    signal.signal(signal.SIGHUP, terminate)
    try:
        if len(sys.argv) == 5 and sys.argv[1] in {"publish", "bootstrap", "rollback"}:
            remote(*sys.argv[1:])
        else:
            local(sys.argv[1:])
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        sys.exit(f"UI deployment failed: {error}")
