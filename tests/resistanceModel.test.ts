import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ResistanceModel, ResistancePath } from '../src/simulation/resistanceModel.ts';
import type { ResistanceInput } from '../src/simulation/resistanceModel.ts';
import { BHA_SECTIONS, STRING_DATA } from '../src/simulation/drillString.ts';
import { jProfile } from './resistanceFixtures.ts';

const input: ResistanceInput = { wob: 20, mudDensity: 1.2, mudSystem: 'WATER_BASED', rotaryRpm: 95, bha: 'MOTOR' };
function solve(path: ResistancePath, changes: Partial<ResistanceInput> = {}) {
  return new ResistanceModel(0).solve(path, { ...input, ...changes });
}

test('a vertical string transfers load without wall friction', () => {
  const result = solve(new ResistancePath(2000, 0));
  assert.ok(Math.abs(result.effectiveWob - input.wob) < 0.003);
  assert.equal(result.axialDrag, 0);
  assert.equal(result.wallTorque, 0);
  assert.ok(Math.abs(result.hookLoad + input.wob - result.buoyedWeight) < 1e-8);
});

test('zero friction transfers all available slack-off through a curved string', () => {
  const result = new ResistanceModel(0, 0).solve(jProfile(), input);
  assert.ok(Math.abs(result.effectiveWob - input.wob) < 0.003);
  assert.equal(result.axialDrag, 0);
  assert.equal(result.wallTorque, 0);
});

test('longer horizontal intervals increase drag and rotary torque', () => {
  const short = solve(jProfile(300));
  const long = solve(jProfile(1000));
  assert.ok(long.axialDrag > short.axialDrag);
  assert.ok(long.wallTorque > short.wallTorque);
  assert.ok(long.effectiveWob < short.effectiveWob);
});

test('rotating the string improves axial transfer while requiring wall torque', () => {
  const path = jProfile();
  const slide = solve(path, { rotaryRpm: 0 });
  const rotary = solve(path);
  assert.ok(rotary.effectiveWob > slide.effectiveWob);
  assert.ok(rotary.axialDrag < slide.axialDrag);
  assert.equal(slide.wallTorque, 0);
  assert.ok(rotary.wallTorque > 0);
});

test('lubricating mud improves both transfer and torque', () => {
  const water = solve(jProfile(1000));
  const polymer = solve(jProfile(1000), { mudSystem: 'POLYMER' });
  const oil = solve(jProfile(1000), { mudSystem: 'OIL_BASED' });
  assert.ok(oil.effectiveWob > polymer.effectiveWob && polymer.effectiveWob > water.effectiveWob);
  assert.ok(oil.wallTorque < polymer.wallTorque && polymer.wallTorque < water.wallTorque);
});

test('a long slide can lose all bit load with no artificial minimum', () => {
  const result = solve(jProfile(4000), { rotaryRpm: 0 });
  assert.equal(result.effectiveWob, 0);
  assert.ok(result.axialDrag > input.wob);
});

test('east and west mirrors have identical resistance', () => {
  const east = solve(jProfile(500, 100, 1));
  const west = solve(jProfile(500, 100, -1));
  assert.deepEqual(east, west);
});

test('uphill sections reduce the available axial weight without a 90-degree discontinuity', () => {
  const horizontal = solve(jProfile(300, 90));
  const uphill = solve(jProfile(300, 100));
  assert.ok(uphill.freeHookLoad < horizontal.freeHookLoad);
  const before = solve(jProfile(300, 89.99));
  const after = solve(jProfile(300, 90.01));
  assert.ok(Math.abs(before.axialDrag - after.axialDrag) < 0.02);
  assert.ok(Math.abs(before.effectiveWob - after.effectiveWob) < 0.02);
});

test('location of curvature matters even with the same total turn and terminal angle', () => {
  const first = new ResistancePath(), second = new ResistancePath();
  first.reset([{ md: 0, angle: 0 }, { md: 800, angle: 0 }, { md: 1100, angle: 90 }, { md: 2000, angle: 90 }]);
  second.reset([{ md: 0, angle: 0 }, { md: 100, angle: 0 }, { md: 400, angle: 90 }, { md: 2000, angle: 90 }]);
  assert.ok(Math.abs(solve(first).effectiveWob - solve(second).effectiveWob) > 0.1);
});

test('a short suspended assembly cannot provide arbitrary WOB', () => {
  const result = solve(new ResistancePath(100, 0), { wob: 30 });
  assert.ok(result.effectiveWob <= result.buoyedWeight);
  assert.ok(result.weightShortfall > 0);
  assert.equal(result.hookLoad, 0);
});

test('buoyancy reduces effective string weight as mud density increases', () => {
  const light = solve(new ResistancePath(2000, 0), { mudDensity: 1.05 });
  const heavy = solve(new ResistancePath(2000, 0), { mudDensity: 1.75 });
  assert.ok(heavy.buoyedWeight < light.buoyedWeight);
  assert.ok(Math.abs(heavy.buoyedWeight / light.buoyedWeight - (7.85 - 1.75) / (7.85 - 1.05)) < 1e-10);
});

test('zero requested WOB never generates a fictitious drilling load', () => {
  const result = solve(jProfile(), { wob: 0 });
  assert.equal(result.effectiveWob, 0);
  assert.ok(Number.isFinite(result.wallTorque));
});

test('substation reversals and tiny angular increments remain in physical survey', () => {
  const path = new ResistancePath();
  path.append(101, 0.20001);
  assert.equal(path.angleAt(101), 0.20001);
  path.append(102, 2);
  path.append(103, 1);
  assert.equal(path.angleAt(102), 2);
  assert.equal(path.angleAt(103), 1);
});

test('geometry cache is distance-based; controls and assembly changes invalidate immediately', () => {
  const path = new ResistancePath(100, 0), model = new ResistanceModel();
  const first = model.solve(path, input);
  path.append(100.9, 0.2);
  assert.equal(model.solve(path, input), first);
  path.append(101.1, 0.3);
  assert.notEqual(model.solve(path, input), first);
  const count = model.solveCount;
  model.solve(path, { ...input, mudSystem: 'OIL_BASED' });
  model.solve(path, { ...input, bha: 'RSS' });
  model.solve(path, { ...input, rotaryRpm: 0 });
  assert.equal(model.solveCount, count + 3);
  path.reset([{ md: 0, angle: 0 }, { md: 101.1, angle: 0 }]);
  assert.equal(model.solve(path, input).axialDrag, 0);
});

test('6 km geometry stays bounded and all output is finite', () => {
  const path = new ResistancePath(6000, 90);
  const result = solve(path);
  assert.ok(result.segmentCount >= 1200 && result.segmentCount < 1250);
  for (const value of Object.values(result)) assert.ok(Number.isFinite(value));
});

test('stabilizer bands preserve the specified motor/RSS mass', () => {
  const motor = BHA_SECTIONS.MOTOR.filter(s => s.name.startsWith('ВЗД'));
  const rss = BHA_SECTIONS.RSS.filter(s => s.name.startsWith('РУС'));
  assert.ok(Math.abs(motor.reduce((sum, s) => sum + s.length * s.massPerMeter, 0) - STRING_DATA.motorMass) < 1e-8);
  assert.ok(Math.abs(rss.reduce((sum, s) => sum + s.length * s.massPerMeter, 0) - STRING_DATA.rssMass) < 1e-8);
});

test('invalid surveys and nonfinite controls are rejected rather than poisoning telemetry', () => {
  assert.throws(() => new ResistancePath().reset([{ md: 0, angle: 0 }, { md: 0, angle: 1 }]));
  assert.throws(() => solve(jProfile(), { wob: NaN }));
  assert.throws(() => solve(jProfile(), { mudDensity: 8 }));
});
