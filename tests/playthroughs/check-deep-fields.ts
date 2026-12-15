import {pathToFileURL} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DrillingPhysicsEngine } from '../../src/simulation/physicsEngine.ts';
import { YAMAL_COAST_SCENARIO } from '../../src/simulation/scenarios/yamalCoast.ts';
import { TAYMYR_SCENARIO } from '../../src/simulation/scenarios/taymyr.ts';
import type { LocationScenario,ProjectOptions } from '../../src/types/drilling.ts';

export function run(scenario: LocationScenario, random: number, seed: number,options?:ProjectOptions) {
  const engine = new DrillingPhysicsEngine(scenario,seed,options ?? {purpose:'DEVELOPMENT',profile:50+random*470<240?'TURN_BACK':'J_SHAPE',targetFraction:random});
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
  // A small landing inset avoids grazing a dipping roof without crossing it.
  const landingInset=target.targetEast<0?.5:0;
  const kop = target.targetTVD + landingInset - curveTvd - westHold * Math.cos(beta * rad) - eastHold * Math.cos(holdAngle * rad);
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
    e.updateControls({ wob: Math.min(24, Math.max(12, e.controls.wob + ((opt.optimalWob[0] + opt.optimalWob[1]) / 2 - e.telemetry.effectiveDownholeWob) * .1)), rpm: (opt.optimalRpm[0] + opt.optimalRpm[1]) / 2 });
    const stages = scenario.id === 'taymyr'
      ? [[1100,1.22],[2500,1.36],[3080,1.55],[3150,1.72],[3200,1.90],[3250,2.00]]
      : [[600,1.22],[1750,1.35],[1950,1.65],[2200,1.91]];
    for (const [depth,density] of stages) if (point.tvd > depth && e.controls.mudDensity < density-.001)
      assert.equal(e.addBarite(Math.round((density-e.controls.mudDensity)/.04*1000)),true);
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
    if (e.telemetry.bitWear > 85) { e.tripPipe({bha:'RSS',bentSubAngle:e.controls.bentSubAngle,replaceBit:true}); e.updateControls({wob:14}); }
    e.update(scenario.id === 'taymyr' ? 20 : 2);
    if (e.telemetry.rop === 0 && !e.telemetry.isCompleted && steps > 10) throw new Error(JSON.stringify({scenario:scenario.id,point:e.currentPoint,telemetry:e.telemetry}));
    minEast = Math.min(minEast, e.currentPoint.east);
    assert.equal(e.activeIncident, 'NONE', `${phase} ${JSON.stringify(e.currentPoint)} incident=${e.activeIncident}`);
  }
  const result = {
    scenario:scenario.id, seed, target, firstBendTVD, minEast, phase, steps,
    firstEntry: e.firstEntryRecord, completed: e.telemetry.isCompleted,
    pay: e.effectivePayLength, drilled: e.totalDrilledAfterFirstEntry,
    finalPoint:e.currentPoint, telemetry:e.telemetry, kpi: e.getKpiProgress(), cost: e.financials.totalCost,
    hours: e.financials.rigTimeHours, incidents: e.incidentCounts,
    mud: e.controls.mudDensity, bitWear: e.telemetry.bitWear,
    reef: e.scenario.reef && {area: e.scenario.reef.areaKm2, width: e.scenario.reef.widthMeters, center: e.scenario.reef.centerEast, gross: e.scenario.reef.grossThickness},
    intersalt: e.scenario.layers.filter(layer => layer.id === 'l_intersalt').map(layer => ({top: layer.topDepth, bottom: layer.bottomDepth, pore: layer.porePressureGrad})),
  };
  assert.ok(result.completed, JSON.stringify(result));
  assert.ok(result.firstEntry.targetHit, JSON.stringify(result));
  assert.ok(result.firstEntry.landingAngleHit, JSON.stringify(result));
  assert.ok(result.pay >= scenario.targetHorizontalMD-1, JSON.stringify(result));
  assert.ok(result.cost < e.scenario.budget);
  console.log(JSON.stringify({scenario:scenario.id,target:target.targetEast,score:result.kpi.totalScore,pay:result.pay,cost:result.cost}));
  return result;
}

export function checkDeepFields() {
fs.mkdirSync('.cache/playthroughs', { recursive: true });
const results = [YAMAL_COAST_SCENARIO,TAYMYR_SCENARIO].flatMap(scenario => [.75,.1,0,.4,.41,.999].map((random,i)=>run(scenario,random,(scenario.id === 'taymyr' ? 142 : 42)+i)));
fs.writeFileSync('.cache/playthroughs/deep-fields-playthrough-check.json',JSON.stringify(results,null,2));
console.log(JSON.stringify(results.map(r=>({scenario:r.scenario,profile:r.target.profileType,target:r.target.targetEast,angle:r.firstEntry.inclination,pay:r.pay,score:r.kpi.totalScore,cost:r.cost,hours:r.hours,bitWear:r.bitWear})),null,2));

}
if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)checkDeepFields();
