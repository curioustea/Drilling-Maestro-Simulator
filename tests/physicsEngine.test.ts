import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DrillingPhysicsEngine } from '../src/simulation/physicsEngine.ts';
import type { LocationScenario } from '../src/types/drilling.ts';
import { jProfile } from './resistanceFixtures.ts';
import { computeProjectedTrajectory } from '../src/components/drilling/drillingScene.ts';

// A uniform, stable formation isolates trajectory accounting from incidents,
// reservoir entry and formation changes. No production coefficients are mocked.
const scenario: LocationScenario = {
  id: 'curvature-regression',
  name: 'Curvature regression',
  basin: '',
  description: '',
  targetHorizon: '',
  targetDepthTVD: 2000,
  kickoffDepthTVD: 700,
  targetHorizontalMD: 300,
  targetWindowTVD: [2000, 2020],
  budget: 10_000_000,
  dayRate: 100_000,
  reservoirWaveAmplitude: 0,
  reservoirWaveFrequency: 0,
  initialEquipment: { topDrive: true, lwd: true, rss: false },
  layers: [{
    id: 'uniform',
    name: 'Uniform formation',
    description: '',
    topDepth: 0,
    bottomDepth: 10_000,
    hardness: 1.2,
    porePressureGrad: 1.02,
    collapseGrad: 1.05,
    fracGrad: 1.55,
    baseGamma: 45,
    color: '#64748b',
    pattern: 'clay',
    optimalParams: {
      optimalWob: [8, 12],
      optimalRpm: [90, 120],
      optimalFlow: [38, 46],
      preferredBit: 'PDC_STANDARD',
      cavingSensitivity: 0,
      specialRiskText: '',
    },
  }],
};

function createEngine() {
  const engine = new DrillingPhysicsEngine(scenario);
  Object.assign(engine.controls, {
    steeringMode: 'SLIDE',
    deflectorDirection: 'RIGHT_EAST',
    toolfaceAngle: 0,
  });
  return engine;
}

function advance(engine: DrillingPhysicsEngine, seconds: number, frameStep: number) {
  const frames = Math.floor(seconds / frameStep);
  for (let frame = 0; frame < frames; frame++) engine.update(frameStep);
  const remainder = seconds - frames * frameStep;
  if (remainder > 0) engine.update(remainder);
  assert.equal(engine.activeIncident, 'NONE');
}

const timings = [
  { warp: 1, fps: 30 },
  { warp: 1, fps: 60 },
  { warp: 1, fps: 144 },
  { warp: 10, fps: 60 },
  { warp: 100, fps: 60 },
  { warp: 5000, fps: 60 },
];

for (const { warp, fps } of timings) {
  test(`small bends survive ${warp}x at ${fps} FPS`, () => {
    const engine = createEngine();
    const initialAngle = engine.signedInclination;
    advance(engine, 3600, warp / fps);
    const actualBend = engine.signedInclination - initialAngle;
    assert.ok(actualBend > 3, 'the borehole must actually bend');
    assert.ok(Math.abs(engine.cumulativeBendAngle - actualBend) < 1e-8);
    assert.equal(engine.directionReversals, 0);
  });
}

test('matching trajectories produce matching drag across time warps and frame rates', () => {
  const results = timings.map(({ warp, fps }) => {
    const engine = createEngine();
    engine.cumulativeBendAngle = 120;
    advance(engine, 3600, warp / fps);
    return engine;
  });
  for (const engine of results) {
    assert.ok(Math.abs(engine.currentPoint.md - results[0].currentPoint.md) < 0.0001);
    assert.ok(Math.abs(engine.cumulativeBendAngle - results[0].cumulativeBendAngle) < 0.0001);
    assert.equal(engine.telemetry.wallFrictionDrag, results[0].telemetry.wallFrictionDrag);
    assert.equal(engine.telemetry.effectiveDownholeWob, results[0].telemetry.effectiveDownholeWob);
  }
});

for (const { warp, fps } of [timings[0], timings[2], timings[4], timings[5]]) {
  test(`reversals require 2 degrees of drilled reverse curvature at ${warp}x / ${fps} FPS`, () => {
    const engine = createEngine();
    advance(engine, 1800, warp / fps);
    const turnAngle = engine.signedInclination;
    engine.controls.toolfaceAngle = 180;
    advance(engine, 900, warp / fps);
    const partialReverse = turnAngle - engine.signedInclination;
    assert.ok(partialReverse > 1.5 && partialReverse < 2);
    assert.equal(engine.directionReversals, 0);
    advance(engine, 600, warp / fps);
    const fullReverse = turnAngle - engine.signedInclination;
    assert.ok(fullReverse > 2);
    assert.equal(engine.directionReversals, 1);
    assert.ok(Math.abs(engine.cumulativeBendAngle - (turnAngle - 0.2 + fullReverse)) < 1e-8);
  });
}

test('stationary controls and an inclination limit do not create fictitious bends', () => {
  const engine = createEngine();
  engine.controls.pumpsRunning = false;
  advance(engine, 3600, 1);
  assert.equal(engine.cumulativeBendAngle, 0);
  assert.equal(engine.directionReversals, 0);

  engine.controls.pumpsRunning = true;
  engine.signedInclination = 100;
  engine.currentPoint.inclination = 100;
  advance(engine, 600, 1);
  assert.equal(engine.cumulativeBendAngle, 0);
  assert.equal(engine.directionReversals, 0);
});

test('gentle rotary drift contributes curvature without counting as a major reversal', () => {
  const engine = createEngine();
  engine.controls.steeringMode = 'ROTARY';
  engine.signedInclination = 80;
  engine.currentPoint.inclination = 80;
  advance(engine, 3600, 1 / 60);
  assert.ok(engine.cumulativeBendAngle > 0);
  assert.ok(Math.abs(engine.cumulativeBendAngle - (80 - engine.signedInclination)) < 1e-8);
  assert.equal(engine.directionReversals, 0);
});

function placeOnProfile(engine: DrillingPhysicsEngine, horizontal: number) {
  const path = jProfile(horizontal);
  engine.resistancePath.reset(path.stations);
  engine.signedInclination = path.tip.angle;
  Object.assign(engine.currentPoint, { md: path.tip.md, inclination: path.tip.angle, tvd: 500 });
}

test('rotation stall can be recovered with lubrication and available drive capacity', () => {
  const engine = new DrillingPhysicsEngine(scenario);
  engine.equipment.topDrive = false;
  engine.updateControls({ wob: 20 });
  placeOnProfile(engine, 4000);
  engine.update(1);
  assert.equal(engine.telemetry.resistanceState, 'ROTARY_STALL');
  assert.equal(engine.telemetry.rop, 0);
  assert.equal(engine.activeIncident, 'NONE');
  assert.ok(engine.telemetry.wallTorque > 28);
  engine.equipment.mudSystem = 'OIL_BASED';
  engine.equipment.topDrive = true;
  engine.update(1);
  assert.equal(engine.telemetry.torqueOverload, false);
  assert.ok(engine.telemetry.rop > 0);
});

test('a feed stall stops drilling without inventing a sticking incident', () => {
  const engine = createEngine();
  engine.updateControls({ wob: 20 });
  placeOnProfile(engine, 4000);
  const md = engine.currentPoint.md;
  engine.update(1);
  assert.equal(engine.telemetry.resistanceState, 'AXIAL_STALL');
  assert.equal(engine.telemetry.effectiveDownholeWob, 0);
  assert.equal(engine.telemetry.rop, 0);
  assert.equal(engine.currentPoint.md, md);
  assert.equal(engine.activeIncident, 'NONE');
  engine.equipment.mudSystem = 'OIL_BASED';
  engine.updateControls({ steeringMode: 'ROTARY' });
  engine.update(1);
  assert.ok(engine.telemetry.rop > 0);
});

test('a stationary motor drills independently of a previous surface-drive overload', () => {
  const engine = new DrillingPhysicsEngine(scenario);
  engine.equipment.topDrive = false;
  engine.telemetry.cavingSeverity = 100;
  engine.updateControls({ wob: 24 });
  placeOnProfile(engine, 300);
  engine.update(1);
  assert.equal(engine.telemetry.torqueOverload, true);
  engine.updateControls({ steeringMode: 'SLIDE' });
  engine.update(1);
  assert.equal(engine.telemetry.torqueOverload, false);
  assert.equal(engine.telemetry.wallTorque, 0);
  assert.ok(engine.telemetry.rop > 0);
});

test('motor torque stall is distinct and reducing WOB recovers drilling', () => {
  const hardScenario = structuredClone(scenario);
  hardScenario.layers[0].hardness = 5;
  const engine = new DrillingPhysicsEngine(hardScenario);
  engine.resistancePath.reset([{ md: 0, angle: 0 }, { md: 2000, angle: 0 }]);
  engine.currentPoint.md = 2000;
  engine.updateControls({ steeringMode: 'SLIDE', wob: 30 });
  engine.update(1);
  assert.equal(engine.telemetry.resistanceState, 'MOTOR_STALL');
  assert.equal(engine.telemetry.torqueOverload, false);
  assert.equal(engine.telemetry.rop, 0);
  engine.updateControls({ wob: 16 });
  engine.update(1);
  assert.equal(engine.telemetry.motorStalled, false);
  assert.ok(engine.telemetry.rop > 0);
});

test('old cumulative curvature counters no longer impose hidden resistance penalties', () => {
  const engine = new DrillingPhysicsEngine(scenario);
  placeOnProfile(engine, 300);
  engine.update(0.1);
  const wob = engine.telemetry.effectiveDownholeWob;
  const torque = engine.telemetry.wallTorque;
  engine.cumulativeBendAngle = 10000;
  engine.directionReversals = 500;
  engine.update(0.1);
  assert.equal(engine.telemetry.effectiveDownholeWob, wob);
  assert.equal(engine.telemetry.wallTorque, torque);
});

test('a stopped rotary drive is not silently restarted by the simulation step', () => {
  const engine = new DrillingPhysicsEngine(scenario);
  engine.updateControls({ rotaryRunning: false });
  engine.update(1);
  assert.equal(engine.controls.rotaryRunning, false);
  assert.equal(engine.telemetry.rop, 0);
});

test('owning RSS does not install it or permit an underground assembly change', () => {
  const engine = createEngine();
  engine.equipment.rss = true;
  engine.updateControls({ steeringMode: 'RSS', bentSubAngle: 2 });
  assert.equal(engine.equipment.installedBha, 'MOTOR');
  assert.equal(engine.controls.steeringMode, 'SLIDE');
  assert.equal(engine.controls.bentSubAngle, 1.5);
});

test('assembly trips account for time/cost and preserve borehole, bit wear and fatigue', () => {
  const engine = new DrillingPhysicsEngine(scenario);
  engine.equipment.rss = true;
  const point = { ...engine.currentPoint };
  const survey = engine.resistancePath.stations.map(p => ({ ...p }));
  engine.fatigueRevolutions = 1234;
  engine.telemetry.bitWear = 42;
  const options = { bha: 'RSS' as const, bentSubAngle: 1.5, replaceBit: false };
  const estimate = engine.getTripEstimate(options);
  const cost = engine.financials.totalCost, hours = engine.financials.rigTimeHours;
  assert.equal(engine.tripPipe(options), estimate.hours);
  assert.equal(engine.equipment.installedBha, 'RSS');
  assert.equal(engine.controls.steeringMode, 'RSS');
  assert.equal(engine.controls.wob, 0);
  assert.equal(engine.telemetry.bitWear, 42);
  assert.equal(engine.fatigueRevolutions, 1234);
  assert.deepEqual(engine.currentPoint, point);
  assert.deepEqual(engine.resistancePath.stations, survey);
  assert.ok(Math.abs(engine.financials.totalCost - cost - estimate.cost) < 1e-8);
  assert.ok(Math.abs(engine.financials.rigTimeHours - hours - estimate.hours) < 1e-10);
});

test('trips and bend adjustment are blocked while stuck and do not clear incidents', () => {
  const engine = createEngine();
  engine.equipment.rss = true;
  engine.activeIncident = 'STICKING';
  const cost = engine.financials.totalCost;
  assert.equal(engine.tripPipe({ bha: 'RSS', bentSubAngle: 1.5, replaceBit: true }), false);
  assert.equal(engine.activeIncident, 'STICKING');
  assert.equal(engine.equipment.installedBha, 'MOTOR');
  assert.equal(engine.financials.totalCost, cost);
  engine.activeIncident = 'NONE';
  assert.notEqual(engine.tripPipe({ bha: 'MOTOR', bentSubAngle: 2, replaceBit: false }), false);
  assert.equal(engine.controls.bentSubAngle, 2);
});

test('an RSS above 100 degrees can enter rotary mode without changing the drilled angle', () => {
  const engine = new DrillingPhysicsEngine(scenario);
  engine.equipment.rss = true;
  engine.tripPipe({ bha: 'RSS', bentSubAngle: 1.5, replaceBit: false });
  engine.resistancePath.reset([{ md: 0, angle: 0 }, { md: 1000, angle: 0 }, { md: 1500, angle: 105 }]);
  engine.currentPoint.md = 1500;
  engine.currentPoint.inclination = 105;
  engine.signedInclination = 105;
  engine.updateControls({ steeringMode: 'ROTARY', wob: 10 });
  engine.update(1);
  assert.ok(engine.signedInclination > 104.9);
});

test('RSS without a chosen direction drills and projects along the existing tangent', () => {
  for (const angle of [-30, 0, 30]) {
    const engine = new DrillingPhysicsEngine({ ...scenario, initialEquipment: { ...scenario.initialEquipment, rss: true } }, 42);
    engine.signedInclination = angle;
    Object.assign(engine.currentPoint, { signedInclination: angle, inclination: Math.abs(angle), sector: angle < 0 ? 'WEST' : 'EAST' });
    engine.resistancePath.reset([{ md: 0, angle: 0 }, { md: 100, angle }]);
    engine.updateControls({ steeringMode: 'RSS' });
    assert.equal(engine.controls.deflectorDirection, 'NONE');
    const start = { ...engine.currentPoint };
    const projected = computeProjectedTrajectory(start, engine.controls, 75, 2.5, 'RSS').at(-1)!;
    assert.ok(Math.abs(projected.east - start.east - 75 * Math.sin(angle * Math.PI / 180)) < 1e-9);
    assert.ok(Math.abs(projected.tvd - start.tvd - 75 * Math.cos(angle * Math.PI / 180)) < 1e-9);
    advance(engine, 600, 10);
    assert.ok(engine.currentPoint.md > start.md, 'neutral steering must still allow drilling');
    assert.equal(engine.signedInclination, angle);
    assert.equal(engine.currentPoint.dogleg, 0);
    const drilled = engine.currentPoint.md - start.md;
    assert.ok(Math.abs(engine.currentPoint.east - start.east - drilled * Math.sin(angle * Math.PI / 180)) < 1e-8);
    assert.ok(Math.abs(engine.currentPoint.tvd - start.tvd - drilled * Math.cos(angle * Math.PI / 180)) < 1e-8);
  }
});

test('RSS starts steering only after an explicit east or west choice, including after a trip', () => {
  for (const [direction, sign] of [['LEFT_WEST', -1], ['RIGHT_EAST', 1]] as const) {
    const engine = new DrillingPhysicsEngine(scenario, 42);
    engine.equipment.rss = true;
    engine.tripPipe({ bha: 'RSS', bentSubAngle: 1.5, replaceBit: false });
    engine.updateControls({ wob: 10 });
    const initialAngle = engine.signedInclination;
    advance(engine, 300, 10);
    assert.equal(engine.signedInclination, initialAngle);
    const before = { ...engine.currentPoint };
    engine.updateControls({ deflectorDirection: direction });
    const projected = computeProjectedTrajectory(engine.currentPoint, engine.controls, 75, 2.5, 'RSS').at(-1)!;
    assert.ok((projected.east - before.east) * sign > 0);
    advance(engine, 300, 10);
    assert.ok((engine.signedInclination - initialAngle) * sign > 0);
    const drilled = engine.currentPoint.md - before.md;
    assert.ok((engine.currentPoint.east - before.east - drilled * Math.sin(initialAngle * Math.PI / 180)) * sign > 0);
  }
});

test('ending early freezes costs and gives no unearned entry/length points or extra flat penalty', () => {
  const engine = new DrillingPhysicsEngine(scenario);
  const safety = engine.getKpiProgress().costScore;
  engine.endWellEarly();
  const cost = engine.financials.totalCost, md = engine.currentPoint.md;
  engine.update(3600);
  engine.spotOilPill();
  assert.equal(engine.telemetry.endedEarly, true);
  assert.equal(engine.financials.totalCost, cost);
  assert.equal(engine.currentPoint.md, md);
  assert.equal(engine.getKpiProgress().targetHitScore, 0);
  assert.equal(engine.getKpiProgress().landingAngleScore, 0);
  assert.equal(engine.getKpiProgress().payZoneScore, 0);
  assert.equal(engine.getKpiProgress().costScore, safety);
});

test('an early finish keeps earned entry points and scores partial pay length against the whole project', () => {
  const engine = new DrillingPhysicsEngine(scenario);
  Object.assign(engine.firstEntryRecord, {
    isRecorded: true, targetHit: true, distanceToTargetCenter: 0,
    deviationFromCircle: 0, inclination: 90, landingAngleHit: true,
  });
  engine.effectivePayLength = engine.targetSpec.targetHorizontalMD / 2;
  engine.totalDrilledAfterFirstEntry = engine.targetSpec.targetHorizontalMD / 2;
  const before = engine.getKpiProgress();
  engine.endWellEarly();
  const after = engine.getKpiProgress();
  assert.equal(after.targetHitScore, 25);
  assert.equal(after.landingAngleScore, 15);
  assert.equal(after.payZoneScore, 18);
  assert.equal(after.overallScore, before.overallScore);
});

test('a landing just below the required angle cannot earn full marks or a success flag', () => {
  const engine = new DrillingPhysicsEngine(scenario);
  engine.targetSpec.minLandingInclination = 84;
  engine.currentPoint.inclination = 83.9;
  assert.equal(engine.getKpiProgress().landingAngleHit, false);
  engine.currentPoint.inclination = 84;
  assert.equal(engine.getKpiProgress().landingAngleHit, true);
  engine.firstEntryRecord = { ...engine.firstEntryRecord, isRecorded: true, inclination: 83.9, landingAngleHit: true };
  assert.equal(engine.getKpiProgress().landingAngleHit, false);
  assert.equal(engine.getKpiProgress().landingAngleScore, 14);
  engine.firstEntryRecord.inclination = 84;
  assert.equal(engine.getKpiProgress().landingAngleHit, true);
  assert.equal(engine.getKpiProgress().landingAngleScore, 15);
});
