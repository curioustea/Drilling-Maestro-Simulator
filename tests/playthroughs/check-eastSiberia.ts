import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DrillingPhysicsEngine } from '../../src/simulation/physicsEngine.ts';
import { EAST_SIBERIA_SCENARIO } from '../../src/simulation/scenarios/eastSiberia.ts';

function run(random: number, seed: number) {
  const engine = new DrillingPhysicsEngine(EAST_SIBERIA_SCENARIO,seed,{purpose:'DEVELOPMENT',profile:50+random*470<240?'TURN_BACK':'J_SHAPE',targetFraction:random});
  const e = engine!;
  const target = e.targetSpec;
  const rad = Math.PI / 180;
  const radius = 10 / (3.6 * rad);
  const entryAngle = 87;
  const beta = target.profileType === 'TURN_BACK' ? 30 : 0;
  const holdAngle = 60;
  const curveEast = radius * (2 * Math.cos(beta * rad) - 1 - Math.cos(entryAngle * rad));
  const westHold = beta ? Math.max(100, (curveEast - target.targetEast) / Math.sin(beta * rad)) : 0;
  const eastHold = Math.max(0, (target.targetEast - curveEast + westHold * Math.sin(beta * rad)) / Math.sin(holdAngle * rad));
  const curveTvd = radius * (2 * Math.sin(beta * rad) + Math.sin(entryAngle * rad));
  const kop = target.targetTVD - curveTvd - westHold * Math.cos(beta * rad) - eastHold * Math.cos(holdAngle * rad);
  assert.ok(kop >= target.kopDepthTVD, `KOP ${kop} < ${target.kopDepthTVD}`);
  e.updateControls({ steeringMode: 'RSS', rssTargetInc: 0, deflectorDirection: 'RIGHT_EAST', wob: 12, flowRate: 38, rpm: 95 });
  let phase = 'vertical';
  let phaseStartMD = 0;
  let firstBendTVD = 0;
  let minEast = 0;
  let steps = 0;
  while (!e.telemetry.isCompleted && steps++ < 500000) {
    const point = e.currentPoint;
    const layer = e.getLayerAtDepth(point.tvd, point.east);
    const opt = layer.optimalParams;
    e.updateControls({ wob: (opt.optimalWob[0] + opt.optimalWob[1]) / 2, rpm: (opt.optimalRpm[0] + opt.optimalRpm[1]) / 2 });
    if (point.tvd > 1070 && e.controls.mudDensity < 1.24) assert.equal(e.addBarite(2500), true);
    if (point.tvd > 1290 && e.controls.mudDensity < 1.74) assert.equal(e.addBarite(12500), true);
    if (phase === 'vertical' && point.tvd >= kop) {
      firstBendTVD = point.tvd;
      phase = beta ? 'west-build' : 'east-build';
      e.updateControls({ rssTargetInc: 110, deflectorDirection: beta ? 'LEFT_WEST' : 'RIGHT_EAST' });
    }
    if (phase === 'west-build' && e.signedInclination <= -beta) {
      phase = 'west-hold'; phaseStartMD = point.md;
      e.updateControls({ rssTargetInc: beta });
    }
    if (phase === 'west-hold' && point.md - phaseStartMD >= westHold) {
      phase = 'east-build';
      e.updateControls({ rssTargetInc: 110, deflectorDirection: 'RIGHT_EAST' });
    }
    if (phase === 'east-build' && e.signedInclination >= holdAngle) {
      phase = 'east-hold'; phaseStartMD = point.md;
      e.updateControls({ rssTargetInc: holdAngle });
    }
    if (phase === 'east-hold' && point.md - phaseStartMD >= eastHold) {
      phase = 'land-build'; e.updateControls({ rssTargetInc: 110 });
    }
    if (phase === 'land-build' && e.signedInclination >= entryAngle) {
      phase = 'landing'; e.updateControls({ rssTargetInc: entryAngle });
    }
    if (e.firstEntryRecord.isRecorded) {
      phase = 'pay';
      const bounds = e.getReservoirBounds(point.east);
      const next = e.getReservoirBounds(point.east + 1);
      const mid = (bounds.top + bounds.bottom) / 2;
      const tangentAngle = 90 - Math.atan(next.top - bounds.top) / rad;
      e.updateControls({ rssTargetInc: Math.max(82, Math.min(98, tangentAngle + (point.tvd - mid) * 1.8)) });
    }
    e.update(2);
    minEast = Math.min(minEast, e.currentPoint.east);
    assert.equal(e.activeIncident, 'NONE', `${phase} ${JSON.stringify(e.currentPoint)} incident=${e.activeIncident}`);
  }
  const result = {
    seed, target, firstBendTVD, minEast, phase, steps,
    firstEntry: e.firstEntryRecord, completed: e.telemetry.isCompleted,
    pay: e.effectivePayLength, drilled: e.totalDrilledAfterFirstEntry,
    kpi: e.getKpiProgress(), cost: e.financials.totalCost,
    hours: e.financials.rigTimeHours, incidents: e.incidentCounts,
    mud: e.controls.mudDensity, bitWear: e.telemetry.bitWear,
    reef: e.scenario.reef && {area: e.scenario.reef.areaKm2, width: e.scenario.reef.widthMeters, center: e.scenario.reef.centerEast, gross: e.scenario.reef.grossThickness},
    intersalt: e.scenario.layers.filter(layer => layer.id === 'l_intersalt').map(layer => ({top: layer.topDepth, bottom: layer.bottomDepth, pore: layer.porePressureGrad})),
  };
  assert.ok(result.completed, JSON.stringify(result));
  assert.ok(result.firstEntry.targetHit, JSON.stringify(result));
  assert.ok(result.firstEntry.landingAngleHit, JSON.stringify(result));
  assert.ok(result.pay >= 349, JSON.stringify(result));
  assert.ok(result.cost < e.scenario.budget);
  return result;
}

fs.mkdirSync('.cache/playthroughs', { recursive: true });
const results = [.75, .1, 0, .4, .41, .999].map((random, i) => run(random, 42 + i));
fs.writeFileSync('.cache/playthroughs/eastSiberia-playthrough-check.json', JSON.stringify(results, null, 2));
console.log(JSON.stringify(results.map(r => ({ profile: r.target.profileType, target: r.target.targetEast, angle: r.firstEntry.inclination, east: r.firstEntry.east, pay: r.pay, score: r.kpi.totalScore, cost: r.cost })), null, 2));
