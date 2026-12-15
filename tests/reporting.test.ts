import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DrillingPhysicsEngine } from '../src/simulation/physicsEngine.ts';
import { DRILLING_SCENARIOS } from '../src/simulation/locations.ts';
import { createRunStatistics, getModeShares, getWellAdvice } from '../src/simulation/reporting.ts';
import { screenBitRotation, signedInclination } from '../src/simulation/drawingGeometry.ts';
import { getProfileViewport } from '../src/simulation/profileImage.ts';
import type { TrajectoryPoint } from '../src/types/drilling.ts';

const point = (angle: number): TrajectoryPoint => ({ md: 500, tvd: 450, east: 80, inclination: Math.abs(angle), signedInclination: angle, sector: angle < 0 ? 'WEST' : 'EAST', azimuth: angle < 0 ? 270 : 90, inPayZone: false, dogleg: 0, gamma: 45, lithology: '' });
const engine = () => new DrillingPhysicsEngine(DRILLING_SCENARIOS[0]);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} vs ${b}`);

test('geosteering bit follows the signed tangent in both sectors, including ascending sections', () => {
  for (const angle of [0, 25, -25, 90, -90, 105, -105]) {
    const rotation = screenBitRotation(point(angle), 12, 16), theta = angle * Math.PI / 180;
    const dx = Math.sin(theta) * 12, dy = Math.cos(theta) * 16, length = Math.hypot(dx,dy);
    near(Math.cos(rotation), dx / length); near(Math.sin(rotation), dy / length);
  }
  near(signedInclination({ ...point(-45), signedInclination: undefined }), -45);
  near(signedInclination({ ...point(-45), signedInclination: undefined, sector: 'VERTICAL' }), -45);
});

test('profile frames actual east/west and ascending geometry within 10 percent margins with one scale', () => {
  for (const points of [[], [{east:0,tvd:2000}], [{east:-1500,tvd:1800},{east:-1700,tvd:1700}], [{east:2500,tvd:1500}]]) {
    const v = getProfileViewport(points);
    for (const p of [{east:0,tvd:0}, ...points]) {
      const x = v.originX + p.east * v.scale, y = v.originY + p.tvd * v.scale;
      assert.ok(x >= v.width * .1 - .001 && x <= v.width * .9 + .001);
      assert.ok(y >= v.height * .1 - .001 && y <= v.height * .9 + .001);
    }
  }
});

test('statistics count only new metres by actual mode and survive display-history thinning', () => {
  const e = engine(), initialMD = e.currentPoint.md;
  e.update(30);
  const rotary = e.currentPoint.md - initialMD;
  e.updateControls({ steeringMode: 'SLIDE', deflectorDirection: 'LEFT_WEST', toolfaceAngle: 0 });
  for (let i = 0; i < 30; i++) e.update(10);
  const s = e.runStatistics, shares = getModeShares(s);
  near(s.drilledByMode.ROTARY, rotary);
  near(shares.total, e.currentPoint.md - initialMD);
  assert.ok(s.drilledByMode.SLIDE > 0 && s.maxRop > 0 && s.maxInclination >= Math.abs(e.signedInclination));
  e.trajectory.splice(1);
  near(getModeShares(e.captureReport().statistics).total, shares.total);
  near(shares.slidePercent + shares.rotaryPercent, 100);
  assert.equal(getModeShares(createRunStatistics()).rotaryPercent, 0);
});

test('expense categories reconcile normal drilling, purchases, mud, СПО and incident charges', () => {
  const e = engine();
  e.update(60); e.recordPurchase('topDrive', 380000); e.equipment.topDrive = true;
  e.recordPurchase('oilBasedMud', 140000); e.addBarite(500);
  e.tripPipe();
  for (const incident of ['STICKING', 'PIPE_BREAK'] as const) {
    e.activeIncident = incident;
    const before = e.financials.totalCost;
    e.update(1);
    near(e.financials.totalCost - before, e.scenario.dayRate / 86400 * (incident === 'STICKING' ? 2 : 1.5));
  }
  e.bopClosed = true; e.update(1);
  const report = e.captureReport();
  near(report.expenses.reduce((sum,p) => sum + p.amount, 0), report.financials.totalCost);
  assert.equal(report.expenses.find(p => p.id === 'equipment')?.amount, 380000);
  assert.equal(report.statistics.tripCount, 1);
});

test('report is a detached snapshot and completion freezes statistics and purchases', () => {
  const e = engine(); e.update(20);
  const r = e.captureReport(), json = JSON.stringify(r);
  e.update(60); e.recordPurchase('topDrive', 380000); e.tripPipe();
  assert.equal(JSON.stringify(r), json);
  e.endWellEarly();
  const ended = JSON.stringify(e.captureReport());
  e.update(100); assert.equal(e.recordPurchase('rss',580000), false); assert.equal(e.tripPipe(), false);
  assert.equal(JSON.stringify(e.captureReport()), ended);
});

test('advice responds to measured losses and avoids recommending equipment already owned', () => {
  const r = engine().captureReport();
  r.statistics.stallSeconds = { axial: 100, rotary: 100, motor: 100 };
  r.statistics.drilledByMode = { ROTARY: 10, SLIDE: 100, RSS: 0 };
  r.equipment.topDrive = false; r.equipment.rss = false; r.equipment.mudSystem = 'WATER_BASED';
  const advice = getWellAdvice(r);
  assert.ok(advice.some(a => a.id === 'drive')); assert.ok(advice.some(a => a.id === 'rss'));
  assert.ok(advice.find(a => a.id === 'motor')?.detail.includes('не предел момента ВЗД'));
  r.equipment.topDrive = true; r.equipment.rss = true; r.equipment.mudSystem = 'OIL_BASED';
  const owned = getWellAdvice(r);
  assert.ok(!owned.some(a => a.id === 'drive' || a.id === 'rss'));
  assert.ok(!owned.find(a => a.id === 'friction')?.detail.includes('$140'));
});
