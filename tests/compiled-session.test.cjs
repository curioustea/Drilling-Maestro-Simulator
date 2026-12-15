const assert = require('node:assert/strict');
const { test, after } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { createSessionStore } = require('../electron/session-store.cjs');

// Node's direct TS execution keeps uninitialized class fields. The browser
// build does not (useDefineForClassFields=false in the real tsconfig). Exercise
// the compiled JS, in addition to the original engine round-trip tests.
const root = path.resolve(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maestro-session-regression-'));
const bundle = path.join(dir, 'session.cjs');
buildSync({
  stdin: {
    contents: `export {DrillingPhysicsEngine} from './src/simulation/physicsEngine.ts';
      export {DRILLING_SCENARIOS} from './src/simulation/locations.ts';
      export {CASING_TRAINING,GAS_TRAINING} from './src/simulation/scenarios/casingTraining.ts';
      export {encodeSession,decodeSession,loadSession,saveSession} from './src/simulation/sessionStore.ts';`,
    loader: 'ts', resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'cjs', target: 'es2022',
  tsconfig: path.join(root, 'tsconfig.json'), outfile: bundle,
});
const { DrillingPhysicsEngine, DRILLING_SCENARIOS, CASING_TRAINING, GAS_TRAINING,
  encodeSession, decodeSession, loadSession, saveSession } = require(bundle);
const ui = { viewMode: 'OVERVIEW', briefingOpen: false, approached: false, zoomed: false,
  warning: { issued: false, open: false } };
const key = 'maestro.well-session.v1';
const progress = e => { for (let i = 0; i < 250; i++) e.update(80, true); return e; };

function browserStorage(records = {}, write = (data, k, v) => data.set(k, v)) {
  const data = new Map(Object.entries(records));
  globalThis.window = {};
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: k => data.get(k) ?? null, setItem: (k, v) => write(data, k, v),
  } });
  return data;
}

after(() => {
  delete globalThis.window;
  delete globalThis.localStorage;
  // Only this test's two known paths are removed; never touch a real save.
  for (const file of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, file));
  fs.rmdirSync(dir);
});

test('compiled rotary drilling restores the audited seed, depth, budget and optional incident flags', () => {
  const e = new DrillingPhysicsEngine(DRILLING_SCENARIOS[0], 58952252);
  const initialKeys = Object.keys(e);
  assert.equal(initialKeys.includes('cavingActive'), false, 'must test the compiled class-field semantics');
  const initial = encodeSession(e, ui);
  assert.equal(decodeSession(initial).engine.currentPoint.md, 100);
  progress(e);
  assert.ok(e.currentPoint.md > 260);
  assert.equal(typeof e.exportState().state.cavingActive, 'boolean');
  assert.equal(typeof e.exportState().state.lossActive, 'boolean');
  const restored = decodeSession(encodeSession(e, ui)).engine;
  assert.deepEqual(restored.exportState(), e.exportState());
  assert.equal(restored.financials.totalCost, e.financials.totalCost);
  e.update(80, true); restored.update(80, true);
  assert.deepEqual(restored.exportState(), e.exportState());
});

test('compiled snapshots of every field, both training wells and a new exploration project restore unchanged', () => {
  for (const scenario of [...DRILLING_SCENARIOS, CASING_TRAINING, GAS_TRAINING]) {
    const e = new DrillingPhysicsEngine(scenario, 42);
    for (let i = 0; i < 30; i++) e.update(10);
    assert.deepEqual(decodeSession(encodeSession(e, ui)).engine.exportState(), e.exportState(), scenario.id);
  }
  const exploration = new DrillingPhysicsEngine(DRILLING_SCENARIOS[0], 42, { purpose: 'EXPLORATION', profile: 'S_SHAPE' });
  progress(exploration);
  assert.deepEqual(decodeSession(encodeSession(exploration, ui)).engine.exportState(), exploration.exportState());
});

test('saved regional and formation metadata migrates without altering the well state', () => {
  for (const scenario of DRILLING_SCENARIOS) {
    const e = progress(new DrillingPhysicsEngine(scenario, 42));
    const expected = e.exportState();
    const snapshot = JSON.parse(encodeSession(e, ui));
    const targetIndex = scenario.layers.findIndex(layer => layer.isReservoir);
    const target = scenario.layers[targetIndex];
    expected.state.stickingContactLayerId = target.id;
    expected.state.telemetry.lithology = target.name;
    snapshot.engine.state.stickingContactLayerId = 'legacy-layer-' + targetIndex;
    snapshot.engine.state.telemetry.lithology = 'Legacy rock ' + targetIndex;
    for (const key of ['projectScenario', 'scenario', 'displayScenario']) {
      const saved = snapshot.engine.state[key];
      saved.id = 'legacy-field';
      saved.name = 'Legacy field';
      saved.description = 'Legacy regional description';
      saved.targetHorizon = 'Legacy productive formation';
      saved.geologyNote = 'Legacy geological description';
      saved.geologySources = [{ title:'Legacy source', url:'https://example.invalid/source' }];
      saved.difficulty.reason = 'Legacy geological text';
      const ids = new Map();
      for (let i=1;i<saved.layers.length;i++) {
        const layer = saved.layers[i];
        ids.set(layer.id,'legacy-layer-'+i);
        layer.id='legacy-layer-'+i;
        layer.name='Legacy rock '+i;
        layer.description='Legacy rock description';
        if (layer.optimalParams) layer.optimalParams.specialRiskText='Legacy risk text';
      }
      if (saved.reef) {
        saved.reef.memberLayerIds=saved.reef.memberLayerIds.map(id=>ids.get(id)??id);
        saved.reef.interReefLayer.id='legacy-interreef';
        saved.reef.interReefLayer.name='Legacy interreef rock';
        saved.reef.interReefLayer.description='Legacy interreef description';
      }
    }
    const restored = decodeSession(JSON.stringify(snapshot)).engine;
    assert.deepEqual(restored.exportState(), expected, scenario.id);
  }
});

test('valid legacy incident fields survive compiled restoration but unknown or mistyped fields are rejected', () => {
  const e = progress(new DrillingPhysicsEngine(DRILLING_SCENARIOS[0], 42));
  const good = JSON.parse(encodeSession(e, ui));
  good.engine.state.legacyKickActive = false;
  good.engine.state.cavingActive = false;
  good.engine.state.lossActive = false;
  assert.doesNotThrow(() => decodeSession(JSON.stringify(good)));
  for (const [field, value] of [['unexpectedField', 1], ['legacyKickActive', 'false'], ['stickingContactLayerId', 3]]) {
    const bad = structuredClone(good);
    bad.engine.state[field] = value;
    assert.throws(() => decodeSession(JSON.stringify(bad)));
  }
});

test('compiled browser path saves and reloads the latest depth rather than a valid older backup', async () => {
  const storage = browserStorage();
  await loadSession();
  const e = new DrillingPhysicsEngine(DRILLING_SCENARIOS[0], 58952252);
  const initial = encodeSession(e, ui);
  await saveSession(initial);
  progress(e);
  const latest = encodeSession(e, ui);
  await saveSession(latest);
  assert.equal(storage.get(key), latest);
  assert.equal(storage.get(key + '.backup'), initial);
  const restored = await loadSession();
  assert.equal(restored.backup, false);
  assert.deepEqual(restored.engine.exportState(), e.exportState());
});

test('an invalid snapshot or rejected storage write cannot be reported as a successful save', async () => {
  const storage = browserStorage();
  await loadSession();
  const good = encodeSession(new DrillingPhysicsEngine(DRILLING_SCENARIOS[0], 42), ui);
  await saveSession(good);
  const bad = JSON.parse(good);
  bad.engine.state.unexpectedField = 1;
  await assert.rejects(saveSession(JSON.stringify(bad)));
  assert.equal(storage.get(key), good);
  const silent = browserStorage({ [key]: good }, (data, k, v) => { if (k !== key) data.set(k, v); });
  const latest = encodeSession(progress(new DrillingPhysicsEngine(DRILLING_SCENARIOS[0], 42)), ui);
  await assert.rejects(saveSession(latest), /не подтверждено/);
  assert.equal(silent.get(key), good);
});

test('browser fallback explicitly reports backup and repairs primary without overwriting the known good backup', async () => {
  const e = new DrillingPhysicsEngine(DRILLING_SCENARIOS[0], 42);
  const backup = encodeSession(e, ui);
  const storage = browserStorage({ [key]: 'corrupted', [key + '.backup']: backup });
  const restored = await loadSession();
  assert.equal(restored.backup, true);
  assert.equal(restored.engine.currentPoint.md, 100);
  progress(restored.engine);
  const repaired = encodeSession(restored.engine, ui);
  await saveSession(repaired);
  assert.equal(storage.get(key), repaired);
  assert.equal(storage.get(key + '.backup'), backup);
  assert.equal((await loadSession()).backup, false);
});

test('compiled renderer and actual desktop file store preserve progress through save and reload', async () => {
  const store = createSessionStore(dir);
  globalThis.window = { desktopAPI: { loadSession: store.load, saveSession: store.save } };
  await loadSession();
  const e = new DrillingPhysicsEngine(DRILLING_SCENARIOS[0], 58952252);
  const initial = encodeSession(e, ui);
  await saveSession(initial);
  progress(e);
  const latest = encodeSession(e, ui);
  await saveSession(latest);
  assert.deepEqual(await store.load(), { primary: latest, backup: initial });
  const restored = await loadSession();
  assert.equal(restored.backup, false);
  assert.deepEqual(restored.engine.exportState(), e.exportState());

  // A negative acknowledgement from the desktop bridge must not look like a save.
  globalThis.window.desktopAPI.saveSession = async () => ({ saved: false });
  await assert.rejects(saveSession(latest), /не подтверждено/);
  assert.equal((await store.load()).primary, latest);
});
