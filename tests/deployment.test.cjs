const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test, after } = require('node:test');

const root = path.resolve(__dirname, '..');
const fixtureBase = path.join(root, '.cache', 'deployment-tests');
const fixtures = [];
function fixture() {
  fs.mkdirSync(fixtureBase, { recursive: true });
  const directory = fs.mkdtempSync(path.join(fixtureBase, 'case-'));
  fixtures.push(directory);
  return directory;
}
function write(directory, name, value) {
  const file = path.join(directory, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, value);
}
function publish(directory, command = 'Publish-GameBundle') {
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const script = `$ErrorActionPreference='Stop'; . ${quote(path.join(root,'scripts','game-files.ps1'))}; ${command} -ProjectRoot ${quote(directory)}`;
  return spawnSync('powershell.exe', ['-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')], { encoding:'utf8', windowsHide:true });
}
function existingGame(directory) {
  write(directory,'release/Maestro Drilling.exe','existing executable');
  write(directory,'release/dist/index.html','old game');
  write(directory,'release/dist/assets/obsolete.js','old chunk');
}
function newBundle(directory) {
  write(directory,'dist/index.html','<script src="./assets/game.js"></script>');
  write(directory,'dist/assets/game.js','updated game');
}
const windowsOnly = { skip: process.platform !== 'win32' };

test('update replaces the bundle beside the real EXE, removes old chunks and preserves the executable', windowsOnly, () => {
  const directory=fixture(); existingGame(directory); newBundle(directory);
  const exe=path.join(directory,'release/Maestro Drilling.exe');
  const modified=fs.statSync(exe).mtimeMs;
  const result=publish(directory);
  assert.equal(result.status,0,result.stderr);
  assert.equal(fs.readFileSync(path.join(directory,'release/dist/assets/game.js'),'utf8'),'updated game');
  assert.equal(fs.existsSync(path.join(directory,'release/dist/assets/obsolete.js')),false);
  assert.equal(fs.readFileSync(exe,'utf8'),'existing executable');
  assert.equal(fs.statSync(exe).mtimeMs,modified);
  assert.equal(fs.readdirSync(path.join(directory,'.cache')).length,0);
});

test('an incomplete update leaves the existing game intact', windowsOnly, () => {
  const directory=fixture(); existingGame(directory);
  write(directory,'dist/index.html','<script src="./assets/missing.js"></script>');
  const result=publish(directory);
  assert.notEqual(result.status,0);
  assert.equal(fs.readFileSync(path.join(directory,'release/dist/index.html'),'utf8'),'old game');
  assert.equal(fs.existsSync(path.join(directory,'release/dist/assets/obsolete.js')),true);
});

test('updating without a built application fails instead of publishing to an unused directory', windowsOnly, () => {
  const directory=fixture(); newBundle(directory);
  assert.notEqual(publish(directory).status,0);
  assert.equal(fs.existsSync(path.join(directory,'release')),false);
});

test('full publication leaves one flat application with its own current bundle', windowsOnly, () => {
  const directory=fixture(); existingGame(directory); newBundle(directory);
  write(directory,'.cache/packaging/win-unpacked/Maestro Drilling.exe','new executable');
  write(directory,'.cache/packaging/win-unpacked/resources/app.asar','new application');
  write(directory,'.cache/packaging/win-unpacked/runtime.dll','runtime');
  const result=publish(directory,'Publish-GameApplication');
  assert.equal(result.status,0,result.stderr);
  assert.equal(fs.readFileSync(path.join(directory,'release/Maestro Drilling.exe'),'utf8'),'new executable');
  assert.equal(fs.readFileSync(path.join(directory,'release/dist/assets/game.js'),'utf8'),'updated game');
  assert.equal(fs.existsSync(path.join(directory,'release/dist/assets/obsolete.js')),false);
  assert.equal(fs.existsSync(path.join(directory,'release/current')),false);
  assert.equal(fs.existsSync(path.join(directory,'release/win-unpacked')),false);
  assert.ok(fs.existsSync(path.join(directory,'release/runtime.dll')));
});

test('an incomplete application cannot replace the working release', windowsOnly, () => {
  const directory=fixture(); existingGame(directory); newBundle(directory);
  write(directory,'.cache/packaging/win-unpacked/Maestro Drilling.exe','incomplete executable');
  assert.notEqual(publish(directory,'Publish-GameApplication').status,0);
  assert.equal(fs.readFileSync(path.join(directory,'release/Maestro Drilling.exe'),'utf8'),'existing executable');
});

test('an update removes the non-runnable archive left by the old directory layout', windowsOnly, () => {
  const directory=fixture(); existingGame(directory); newBundle(directory);
  write(directory,'release/win-unpacked/resources/app.asar','retired archive');
  const result=publish(directory);
  assert.equal(result.status,0,result.stderr);
  assert.equal(fs.existsSync(path.join(directory,'release/win-unpacked')),false);
});

test('update cleanup does not delete an unrelated populated directory', windowsOnly, () => {
  const directory=fixture(); existingGame(directory); newBundle(directory);
  write(directory,'release/win-unpacked/resources/app.asar','archive');
  write(directory,'release/win-unpacked/notes.txt','keep this file');
  const result=publish(directory);
  assert.equal(result.status,0,result.stderr);
  assert.equal(fs.readFileSync(path.join(directory,'release/win-unpacked/notes.txt'),'utf8'),'keep this file');
});

after(() => {
  for (const directory of fixtures) {
    const resolved=path.resolve(directory);
    assert.ok(resolved.startsWith(fixtureBase+path.sep));
    fs.rmSync(resolved,{recursive:true,force:true});
  }
});
