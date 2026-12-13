# Deployment

[Back to the Brauhaus overview](../README.md)

## Production Build

Install the dependencies:

```bash
npm ci
```

Create the production build:

```bash
npm run build
```

The build output is created in:

```text
build/
```

## Web Server Requirements

The web server must:

- Serve the static files from `build/`
- Forward `/api/database` to the database backend
- Forward `/api/controller` to the brewing controller
- Forward `/api/audio` to the controller service that owns the audio API
- Route browser requests for React pages back to `index.html`
- Serve the manifest and service worker from the same origin when PWA features are used

## Relative API Routes

Brauhaus uses relative API routes:

```text
/api/database
/api/controller
/api/controller/Command/
/api/controller/Confirm/
/api/audio
```

The actual targets are configured outside the React build.

### Ingredient catalog transfer

The **Zutaten** page uses the same application access as recipe import and
ingredient management. Import preview, confirmation, and ZIP export are
available by default through the existing Caddy route at
`/api/database/ingredients/catalog`.

For acceptance, upload the approved ZIP or JSON files and use **Vorschau prüfen**.
Check the category counts and row details before choosing **Import bestätigen**.
Conflicts or invalid records block confirmation. After a successful import,
verify that the ingredient lists refresh and that the downloaded ZIP contains
the five catalog JSON files with the original IDs and properties.

## Development Proxy

Run the frontend and backend independently. Start BeerDataStore separately at
`http://127.0.0.1:5000`, then run:

```bash
npm start
```

The development proxy forwards only `/api/database` to BeerDataStore and strips
that prefix, preserving the backend's root-mounted routes. HTTP requests for
controller, audio, system, fermentation-gateway, and Socket.IO services receive
HTTP 503 in this mode; no WebSocket proxy is installed. A stopped local backend
produces a controlled HTTP 502; there is no production fallback.

To deliberately connect the local UI to the production API and controller:

```bash
npm run start:prod
```

The active proxy mode is clearly printed at startup. Production mode preserves
the `/api` and `/socket.io` paths, proxies WebSockets, and validates TLS
certificates. It can reach production brewing hardware; use it intentionally.
The browser continues to call same-origin relative URLs in both modes.

## Build Version

The application version is resolved during the build and provided through:

```text
REACT_APP_VERSION
```

The following sources are checked in order:

1. `BRAUHAUS_APP_VERSION`
2. `REACT_APP_VERSION`
3. `APP_VERSION`
4. `BUILD_BUILDNUMBER`
5. A Git tag provided through `BUILD_SOURCEBRANCH`
6. The output of `git describe`
7. The fallback value `unknown`

If the displayed version is `unknown`, verify that the required build variables or Git metadata are available.

## Deployment Scripts

`npm run build-deploy` creates a release build and publishes it.
`npm run deploy` publishes the existing verified build or performs a rollback.

Before using them, review:

- The target host
- The target user
- The destination path
- Authentication method
- File permissions
- Whether confidential values are embedded in the command

Installation-specific values must not be copied into public documentation.

## PWA Deployment

For PWA and Web Push support:

- Brauhaus must be served from a secure origin
- The service worker must be reachable
- The manifest must be reachable
- Browser notification permission must be granted
- Controller push endpoints must be available

See [Web Push](WEB_PUSH.md) for details.

## Security

Do not commit or document:

- Server IP addresses
- Private hostnames
- SSH credentials
- Passwords
- Tokens
- Private keys
- Absolute user paths
- Connection strings
- Push credentials

Use environment variables or external configuration where appropriate.

## Related Documentation

- [API documentation](API.md)
- [Troubleshooting](TROUBLESHOOTING.md)
- [Web Push](WEB_PUSH.md)

### Publish and roll back

`npm run build-deploy` builds and publishes the committed checkout. `npm run
deploy` publishes an existing `build/` from that exact checkout. Set the SSH
target alias in `BRAUHAUS_DEPLOY_HOST`, the canonical Caddy document root (for example `/srv/brauhaus-ui/current`) in `BRAUHAUS_DEPLOY_ROOT`, and the site origin reachable
from the deploy host in `BRAUHAUS_DEPLOY_ORIGIN`.

For an unused document root created by the BeerDataStore installer, set
the WebStorm profile's first-run arguments to `-- --bootstrap` or run
`npm run build-deploy -- --bootstrap`. The first publish checks the backend
and verifies the served release. A failed bootstrap leaves the root
available for retry. Subsequent releases use `npm run build-deploy`.
Builds with server-side PDF export require both PDF routes in the
BeerDataStore OpenAPI response through Caddy.

The build writes `version.json` with the full Git SHA, display version,
worktree status and SHA-256 digests of the static artifact. Publishing checks
the artifact, locks the document root, and creates a fresh release in the
sibling directory `.<root-name>-releases`. The current root must be a dedicated
CRA directory or a link into that release directory. On first adoption, the
existing directory is atomically exchanged with the release link and preserved as `legacy` on the same filesystem. Inventory
local files and adjacent service directories before first adoption. Files that
must remain independently accessible belong outside the Caddy document root.

The active document root switches to the verified release. The deployment
fetches the HTML, version file, service worker, asset manifest and assets
through the configured origin and verifies their bytes. HTTP failure or stale
content restores the previous document root. To publish a prior verified
release, run `npm run deploy -- --rollback <release-directory>`. The first static release can be restored using `npm run deploy -- --rollback legacy` under the same deployment lock.

Before a publish or rollback switches the document root, the deployment carries
forward content-hashed files under `static/js`, `static/css`, and `static/media`
from the current root. This lets open tabs load chunks from their original release.
The deployment verifies the uploaded artifact against its original manifest
before adding those files and rejects different bytes at the same hashed path.
Retained assets accumulate with releases. Account for them when sizing the
release directory or planning cleanup.

For manual cleanup, coordinate with the deployment user and hold the release
directory's `.lock` throughout inspection and removal. Resolve the current
document root and keep it along with the required rollback releases and
`legacy` while that rollback is still needed. Before removing an inactive
directory, verify its hashed assets against their copies in the active root.
Remove only inactive release directories. Keep the inherited assets inside
the active release so that previously opened tabs can still fetch their
chunks. Cleanup of inherited assets requires a separate maintenance decision
based on how long those tabs can remain open.

Check that the existing Caddy instance serves the configured root and
revalidates HTML, version metadata and the service worker. Hashed asset
filenames may be cached. The service worker forwards fetches to the browser
and network. Open tabs can continue using their loaded release after the switch.
The new version is loaded when a tab is opened or reloaded. Validate the public
Caddy origin in the deployment environment.
