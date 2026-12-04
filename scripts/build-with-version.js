const { spawnSync } = require('child_process');
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');
const { resolveAppVersion } = require('./resolve-app-version');

const script = process.argv[2] || 'build';
const forwardedArgs = process.argv.slice(3);
const appVersion = resolveAppVersion(process.env);
function git(args) {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : null;
}

function assetDigests(directory, prefix = '') {
  const files = {};
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const name = prefix + entry.name;
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      Object.assign(files, assetDigests(filename, name + '/'));
    } else if (entry.isFile() && name !== 'version.json') {
      files[name] = createHash('sha256').update(fs.readFileSync(filename)).digest('hex');
    } else if (!entry.isFile()) {
      throw new Error(`Unexpected build output: ${name}`);
    }
  }
  return files;
}

const commit = script === 'build' ? git(['rev-parse', 'HEAD']) : null;
const dirty = script === 'build' ? git(['status', '--porcelain']) !== '' : null;
const result = spawnSync(process.platform === 'win32' ? 'node_modules/.bin/react-scripts.cmd' : 'node_modules/.bin/react-scripts', [script, ...forwardedArgs], {
  stdio: 'inherit',
  env: {
    ...process.env,
    REACT_APP_VERSION: appVersion,
  },
});

if (script === 'build' && result.status === 0) {
  const build = process.env.BUILD_PATH || 'build';
  const unchanged = commit === git(['rev-parse', 'HEAD']) && git(['status', '--porcelain']) === '';
  const metadata = {
    version: appVersion,
    commit,
    dirty: dirty || !unchanged,
    requiresPdfReports: true,
    files: assetDigests(build),
  };
  fs.writeFileSync(path.join(build, 'version.json'), JSON.stringify(metadata, null, 2) + '\n');
}

process.exit(result.status === null ? 1 : result.status);
