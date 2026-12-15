// Verify installed direct dependencies against the committed lock, not just the
// existence of a CLI shim. Used before the two Windows build/update commands.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = read(path.join(root, 'package.json'));
const lock = read(path.join(root, 'package-lock.json'));
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  console.error('Node.js >=22.18.0 is required.');
  process.exit(2);
}
let stale = lock.name !== manifest.name || lock.version !== manifest.version;
for (const [name, range] of Object.entries({...manifest.dependencies, ...manifest.devDependencies})) {
  const locked = lock.packages?.[`node_modules/${name}`];
  const lockedRange = lock.packages?.['']?.dependencies?.[name] ?? lock.packages?.['']?.devDependencies?.[name];
  let installed;
  try { installed = read(path.join(root, 'node_modules', name, 'package.json')).version; } catch {/* missing */}
  if (!locked || lockedRange !== range || installed !== locked.version) {
    console.error(`Dependency mismatch: ${name} (installed ${installed ?? 'missing'}, lock ${locked?.version ?? 'missing'})`);
    stale = true;
  }
}
process.exitCode = stale ? 1 : 0;
