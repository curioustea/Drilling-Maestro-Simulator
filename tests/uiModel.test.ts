import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getPayProgress, getMudWindow } from '../src/components/drilling/uiModel.ts';
import { DrillingPhysicsEngine } from '../src/simulation/physicsEngine.ts';
import { DRILLING_SCENARIOS } from '../src/simulation/locations.ts';
import { advanceDrillingWarnings, createStickingWarning, dismissStickingWarning } from '../src/components/drilling/warningPolicy.ts';

test('pay progress is present before entry and uses the entire project as denominator', () => {
  const engine = new DrillingPhysicsEngine(DRILLING_SCENARIOS[0]);
  const target = { ...engine.targetSpec, targetHorizontalMD: 300 };
  assert.deepEqual(getPayProgress(undefined, target, 100), { planned: 300, total: 0, saturated: 0, percent: 0 });
  const kpi = { ...engine.getKpiProgress(), totalDrilledInReservoirWindow: 100, effectivePayLength: 84 };
  const result = getPayProgress(kpi, target, 100);
  assert.equal(result.planned, 300);
  assert.equal(result.total, 100);
  assert.equal(result.saturated, 84);
  assert.ok(Math.abs(result.percent - 28) < 1e-8);
});

test('progress bars stay bounded while retaining actual drilled values', () => {
  const engine = new DrillingPhysicsEngine(DRILLING_SCENARIOS[0]);
  const kpi = { ...engine.getKpiProgress(), totalDrilledInReservoirWindow: 450, effectivePayLength: 400 };
  const progress = getPayProgress(kpi, undefined, 300);
  assert.equal(progress.percent, 100);
  assert.equal(progress.total, 450);
  assert.equal(progress.saturated, 400);
});

test('the mud-window lower bound includes both collapse and pore pressure', () => {
  const { pressurePrognosis: _forecast, ...layer } = DRILLING_SCENARIOS[0].layers[0];
  assert.deepEqual(getMudWindow({ ...layer, collapseGrad: 1.1, porePressureGrad: 1.2, fracGrad: 1.6 }), { lower: 1.2, upper: 1.6 });
  assert.deepEqual(getMudWindow({ ...layer, collapseGrad: 1.3, porePressureGrad: 1.2, fracGrad: 1.6 }), { lower: 1.3, upper: 1.6 });
});

const warningInput = { risk: 0, incident: 'NONE' as const, resistance: 'NONE' as const, completed: false, timeWarp: 5000 as const };

test('fluid incidents stop fast drilling but permit high speed during controlled washout', () => {
  const state = createStickingWarning();
  for (const incident of ['KICK', 'CAVING', 'MUD_LOSS'] as const) {
    const input = { ...warningInput, incident };
    assert.equal(advanceDrillingWarnings(state, input).timeWarp, 1);
    assert.equal(advanceDrillingWarnings(state, { ...input, controlledWashout: true }).timeWarp, 5000);
  }
  assert.equal(advanceDrillingWarnings(state, { ...warningInput, incident: 'STICKING', controlledWashout: true }).timeWarp, 1);
});

test('the risk advisory slows once, then permits acceleration even while risk keeps increasing', () => {
  let result = advanceDrillingWarnings(createStickingWarning(), { ...warningInput, risk: 39.9 });
  assert.equal(result.timeWarp, 5000);
  assert.equal(result.state.issued, false);
  result = advanceDrillingWarnings(result.state, { ...warningInput, risk: 40 });
  assert.equal(result.timeWarp, 10);
  assert.equal(result.state.open, true);
  result = advanceDrillingWarnings(result.state, { ...warningInput, risk: 70 });
  assert.equal(result.timeWarp, 5000);
});

test('closing the risk advisory acknowledges it for the well, including later threshold crossings', () => {
  const initial = advanceDrillingWarnings(createStickingWarning(), { ...warningInput, risk: 45 });
  let state = dismissStickingWarning(initial.state);
  for (const risk of [50, 65, 10, 45, 84]) {
    const result = advanceDrillingWarnings(state, { ...warningInput, risk });
    assert.equal(result.state.open, false);
    assert.equal(result.timeWarp, 5000);
    state = result.state;
  }
  const nextWell = advanceDrillingWarnings(createStickingWarning(), { ...warningInput, risk: 45 });
  assert.equal(nextWell.state.open, true);
  assert.equal(nextWell.timeWarp, 10);
});

test('an advisory seen at normal speed does not force a later speed choice', () => {
  const first = advanceDrillingWarnings(createStickingWarning(), { ...warningInput, risk: 45, timeWarp: 1 });
  assert.equal(first.timeWarp, 1);
  assert.equal(first.state.open, true);
  assert.equal(advanceDrillingWarnings(dismissStickingWarning(first.state), { ...warningInput, risk: 60 }).timeWarp, 5000);
});

test('ignoring a risk advisory does not suppress handling of an actual incident or force stall', () => {
  const state = dismissStickingWarning(advanceDrillingWarnings(createStickingWarning(), { ...warningInput, risk: 45 }).state);
  const stuck = advanceDrillingWarnings(state, { ...warningInput, risk: 85, incident: 'STICKING' });
  assert.equal(stuck.timeWarp, 1);
  assert.equal(stuck.state.open, false);
  assert.equal(advanceDrillingWarnings(state, { ...warningInput, risk: 60, resistance: 'MOTOR_STALL' }).timeWarp, 1);
  const completed = advanceDrillingWarnings(state, { ...warningInput, risk: 60, completed: true });
  assert.equal(completed.state.open, false);
});
