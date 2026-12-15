import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DrillingPhysicsEngine } from '../src/simulation/physicsEngine.ts';
import { DRILLING_SCENARIOS } from '../src/simulation/locations.ts';
import { advanceDrillingWarnings, createStickingWarning, dismissStickingWarning } from '../src/components/drilling/warningPolicy.ts';

// Park at mid-pay to isolate pressure, exposure and recovery from geosteering.
function parkedInPay(seed = 42, field = 0) {
  const engine = new DrillingPhysicsEngine(DRILLING_SCENARIOS[field], seed);
  const bounds = engine.getReservoirBounds(100);
  engine.currentPoint = { ...engine.currentPoint, md: 2400, tvd: (bounds.top + bounds.bottom) / 2, east: 100, inclination: 90, signedInclination: 90 };
  engine.signedInclination = 90;
  engine.resistancePath.reset([{ md: 0, angle: 0 }, { md: 1800, angle: 0 }, { md: 2300, angle: 90 }, { md: 2400, angle: 90 }]);
  engine.trajectory = [{ ...engine.currentPoint }];
  engine.updateControls({ wob: 0, rpm: 95, flowRate: 40, mudDensity: 1.06, steeringMode: 'SLIDE', deflectorDirection: 'NONE' });
  return engine;
}

test('a long slide above pay cannot cause an instant differential sticking on entry', () => {
  const engine = parkedInPay();
  engine.slideDistanceWithoutRotation = 250;
  engine.update(2);
  assert.equal(engine.activeIncident, 'NONE');
  assert.equal(engine.stickingRisk, 0);
  assert.equal(engine.telemetry.cavingSeverity, 0);
});

test('Yugra 1.06 and Tatarstan 1.18 provide stable, manageable conditions across geology seeds', () => {
  for (const [field, density] of [[0, 1.06], [1, 1.18]]) {
    for (let seed = 0; seed < 100; seed++) {
      const engine = parkedInPay(seed, field);
      engine.updateControls({ mudDensity: density });
      engine.slideDistanceWithoutRotation = 250;
      engine.update(600);
      assert.equal(engine.activeIncident, 'NONE', `field=${field} seed=${seed}`);
      assert.equal(engine.telemetry.cavingSeverity, 0);
      assert.ok(engine.stickingRisk < 10);
    }
  }
});

test('risk grows gradually in prolonged unrotated overbalance and rotation reduces it', () => {
  const engine = parkedInPay();
  engine.updateControls({ mudDensity: 1.30 });
  for (let step = 0; step < 100 && engine.stickingRisk < 45; step++) engine.update(30);
  assert.equal(engine.activeIncident, 'NONE');
  assert.ok(engine.stickingRisk >= 45 && engine.stickingRisk < 85);
  engine.updateControls({ steeringMode: 'ROTARY' });
  engine.update(600);
  assert.equal(engine.stickingRisk, 0);
  assert.equal(engine.activeIncident, 'NONE');
});

test('exposure accumulation agrees between different update sizes', () => {
  const coarse = parkedInPay(), fine = parkedInPay();
  coarse.update(600);
  for (let step = 0; step < 300; step++) fine.update(2);
  assert.ok(Math.abs(coarse.stickingRisk - fine.stickingRisk) < 1e-9);
});

test('caving at 1.05 can be cleared at 1.06 by the actual work-string action without deepening', () => {
  const engine = parkedInPay();
  engine.updateControls({ mudDensity: 1.05, steeringMode: 'ROTARY' });
  for (let step = 0; step < 100 && engine.activeIncident === 'NONE'; step++) engine.update(30);
  assert.equal(engine.activeIncident, 'CAVING');
  const md = engine.currentPoint.md;
  assert.equal(engine.workString(), false);
  assert.equal(engine.activeIncident, 'CAVING');
  engine.updateControls({ mudDensity: 1.06, wob: 14, steeringMode: 'SLIDE' });
  const hours = engine.financials.rigTimeHours;
  assert.equal(engine.workString(), true);
  assert.equal(engine.activeIncident, 'NONE');
  assert.equal(engine.telemetry.cavingSeverity, 0);
  assert.equal(engine.stickingRisk, 0);
  assert.equal(engine.currentPoint.md, md);
  assert.ok(Math.abs(engine.financials.rigTimeHours - hours - 1 / 6) < 1e-9);
  assert.equal(engine.controls.wob, 0);
  assert.equal(engine.controls.steeringMode, 'ROTARY');
  assert.equal(engine.controls.mudDensity, 1.06);
  engine.updateControls({ wob: 14 });
  engine.update(60);
  assert.ok(engine.currentPoint.md > md);
  assert.equal(engine.activeIncident, 'NONE');
});

test('severe caving stops deepening and cannot clean itself without circulation', () => {
  const engine = parkedInPay();
  engine.activeIncident = 'CAVING';
  engine.telemetry.cavingSeverity = 90;
  engine.updateControls({ wob: 14, pumpsRunning: false, steeringMode: 'ROTARY' });
  const md = engine.currentPoint.md, cost = engine.financials.totalCost;
  assert.equal(engine.workString(), false);
  assert.equal(engine.financials.totalCost, cost);
  engine.update(30);
  assert.equal(engine.currentPoint.md, md);
  assert.equal(engine.telemetry.cavingSeverity, 90);
  assert.equal(engine.activeIncident, 'CAVING');
});

test('a real sticking event can be worked free at unchanged stable density with finite, visible progress', () => {
  for (const topDrive of [true, false]) {
    const engine = parkedInPay();
    engine.equipment.topDrive = topDrive;
    // Even a stable density can stick after a long unrotated exposure. Free it
    // at that same 1.06, with no pressure reduction hidden in the recovery.
    for (let step = 0; step < 200 && engine.activeIncident === 'NONE'; step++) engine.update(600);
    assert.equal(engine.activeIncident, 'STICKING');
    assert.equal(engine.incidentCounts.sticking, 1);
    const md = engine.currentPoint.md, hours = engine.financials.rigTimeHours;
    const cost = engine.financials.totalCost, incidentCost = engine.financials.incidentsCost;
    let cycles = 0, previous = engine.incidentSeverity;
    while (engine.activeIncident === 'STICKING' && cycles < 5) {
      engine.workString();
      cycles++;
      assert.ok(engine.incidentSeverity < previous);
      previous = engine.incidentSeverity;
    }
    assert.equal(engine.activeIncident, 'NONE');
    assert.equal(cycles, topDrive ? 3 : 4);
    assert.equal(engine.controls.mudDensity, 1.06);
    assert.equal(engine.currentPoint.md, md);
    assert.equal(engine.controls.wob, 0);
    assert.equal(engine.controls.steeringMode, 'ROTARY');
    assert.ok(Math.abs(engine.financials.rigTimeHours - hours - cycles / 4) < 1e-9);
    const rigCost = engine.scenario.dayRate / 24 * cycles / 4;
    assert.ok(Math.abs(engine.financials.totalCost - cost - rigCost * 2) < 1e-8);
    assert.ok(Math.abs(engine.financials.incidentsCost - incidentCost - rigCost) < 1e-8);
    engine.updateControls({ wob: 14 });
    engine.update(60);
    assert.ok(engine.currentPoint.md > md);
    assert.equal(engine.activeIncident, 'NONE');
  }
});

test('an oil pill frees only sticking and does not erase other incidents', () => {
  const engine = parkedInPay();
  for (const incident of ['NONE', 'CAVING', 'KICK', 'PIPE_BREAK'] as const) {
    engine.activeIncident = incident;
    const cost = engine.financials.totalCost;
    assert.equal(engine.spotOilPill(), false);
    assert.equal(engine.activeIncident, incident);
    assert.equal(engine.financials.totalCost, cost);
  }
  engine.activeIncident = 'STICKING';
  engine.incidentSeverity = 100;
  engine.stickingRisk = 100;
  const cost = engine.financials.totalCost;
  assert.equal(engine.spotOilPill(), true);
  assert.equal(engine.activeIncident, 'NONE');
  assert.equal(engine.stickingRisk, 0);
  assert.equal(engine.incidentSeverity, 0);
  assert.equal(engine.controls.mudDensity, 1.06);
  assert.equal(engine.financials.totalCost, cost + 18000);
});

test('pulling the string for a trip clears contact exposure before a new slide', () => {
  const engine = parkedInPay();
  engine.updateControls({ mudDensity: 1.30 });
  for (let step = 0; step < 100 && engine.stickingRisk < 45; step++) engine.update(30);
  assert.ok(engine.stickingRisk >= 45);
  assert.equal(engine.activeIncident, 'NONE');
  assert.notEqual(engine.tripPipe({ bha: 'MOTOR', bentSubAngle: 1.5, replaceBit: false }), false);
  assert.equal(engine.stickingRisk, 0);
  engine.update(2);
  assert.equal(engine.stickingRisk, 0);
  assert.equal(engine.activeIncident, 'NONE');
});

test('preventive working lowers risk without deepening and restores the chosen slide controls', () => {
  const engine = parkedInPay();
  engine.updateControls({ mudDensity: 1.30 });
  for (let step = 0; step < 100 && engine.stickingRisk < 45; step++) engine.update(30);
  engine.updateControls({ wob: 14, deflectorDirection: 'LEFT_WEST', toolfaceAngle: 180 });
  const controls = { ...engine.controls }, point = { ...engine.currentPoint };
  const hours = engine.financials.rigTimeHours, cost = engine.financials.totalCost;
  assert.equal(engine.workString(), true);
  assert.equal(engine.activeIncident, 'NONE');
  assert.equal(engine.stickingRisk, 0);
  assert.equal(engine.currentPoint.md, point.md);
  assert.equal(engine.currentPoint.tvd, point.tvd);
  assert.equal(engine.currentPoint.east, point.east);
  assert.deepEqual(engine.controls, controls);
  assert.ok(Math.abs(engine.financials.rigTimeHours - hours - 1 / 6) < 1e-9);
  assert.ok(engine.financials.totalCost > cost);
});

test('preventive working cannot run without the required circulation', () => {
  const engine = parkedInPay();
  engine.stickingRisk = 45;
  engine.updateControls({ pumpsRunning: false });
  const controls = { ...engine.controls }, hours = engine.financials.rigTimeHours;
  assert.equal(engine.workString(), false);
  assert.deepEqual(engine.controls, controls);
  assert.equal(engine.financials.rigTimeHours, hours);
  assert.equal(engine.stickingRisk, 45);
});

test('a new hydraulic incident during preventive working is preserved and drilling remains unloaded', () => {
  const engine = parkedInPay();
  engine.stickingRisk = 45;
  engine.updateControls({ mudDensity: 1.6, wob: 14 });
  assert.equal(engine.workString(), false);
  assert.equal(engine.activeIncident, 'MUD_LOSS');
  assert.equal(engine.controls.wob, 0);
  assert.equal(engine.controls.steeringMode, 'ROTARY');
});

test('a player who dismisses the warning can keep accelerated slide drilling until an actual sticking event', () => {
  const engine = parkedInPay();
  let state = createStickingWarning(), warned = false;
  for (let step = 0; step < 400 && engine.activeIncident === 'NONE'; step++) {
    engine.update(120);
    const result = advanceDrillingWarnings(state, { risk: engine.stickingRisk, incident: engine.activeIncident,
      resistance: engine.telemetry.resistanceState, completed: false, timeWarp: 5000 });
    state = result.state;
    if (result.state.open) {
      assert.equal(warned, false);
      assert.equal(result.timeWarp, 10);
      state = dismissStickingWarning(state);
      warned = true;
    } else if (warned && engine.activeIncident === 'NONE') {
      assert.equal(result.timeWarp, 5000);
    }
  }
  assert.equal(warned, true);
  assert.equal(engine.activeIncident, 'STICKING');
  assert.equal(engine.controls.steeringMode, 'SLIDE');
  assert.equal(engine.incidentCounts.sticking, 1);
});
