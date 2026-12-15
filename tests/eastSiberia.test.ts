import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DrillingPhysicsEngine } from '../src/simulation/physicsEngine.ts';
import { EAST_SIBERIA_SCENARIO as project } from '../src/simulation/scenarios/eastSiberia.ts';
import { getLayerFlowResponse, realizeGeology } from '../src/simulation/pressureModel.ts';
import { getReefExtent, getReefFactor } from '../src/simulation/reefGeometry.ts';
import { getLayerBounds } from '../src/simulation/layerGeometry.ts';

function createEngine(seed = 42) {
  const random = Math.random;
  try { Math.random = () => .1; return new DrillingPhysicsEngine(project, seed); }
  finally { Math.random = random; }
}

function parked(tvd: number, seed = 42, east = 100) {
  const engine = createEngine(seed);
  engine.currentPoint = { ...engine.currentPoint, md: 1700, tvd, east, inclination: 90 };
  engine.signedInclination = 90;
  engine.updateControls({ wob: 0, mudDensity: 1.74, steeringMode: 'RSS', rssTargetInc: 90, flowRate: 38 });
  return engine;
}

test('EastSiberia distinguishes a nominal 90 m reef package from the selected 18 m bed', () => {
  const target = project.layers.find(layer => layer.isReservoir)!;
  assert.equal(project.difficulty?.level, 4);
  assert.equal(target.topDepth, 1450);
  assert.equal(target.bottomDepth, 1468);
  assert.equal(project.layers.find(layer => layer.id === 'l_reef_base')!.bottomDepth - target.topDepth, 90);
  assert.equal(project.layers.filter(layer => layer.isReservoir).length, 1);
  assert.equal(target.pattern, 'carbonate');
  assert.equal(target.fluidType, 'oil');
  assert.ok(Math.abs(target.porePressureGrad * .00981 * 1450 - 24) < .2);
  assert.ok(project.reservoirBaseLabel?.includes('ПЛАСТА'));
  assert.equal(project.initialEquipment.bariteInventoryKg, 16000);
});

test('intersalt bed is sampled once inside its forecast envelope, with continuous salt contacts and two pressure variants', () => {
  const snapshot = structuredClone(project);
  const forecast = project.layers.find(layer => layer.id === 'l_intersalt')!;
  const depths = new Set<number>();
  let hazardous = 0, normal = 0;
  for (let seed = 0; seed < 500; seed++) {
    const actual = realizeGeology(project, seed);
    assert.deepEqual(actual, realizeGeology(project, seed));
    const bed = actual.layers.find(layer => layer.id === 'l_intersalt')!;
    assert.ok(bed.topDepth >= 1325 && bed.topDepth <= 1365);
    assert.ok(bed.bottomDepth - bed.topDepth >= 6 - 1e-9 && bed.bottomDepth - bed.topDepth <= 10 + 1e-9);
    assert.ok(bed.topDepth >= forecast.topDepth && bed.bottomDepth <= forecast.bottomDepth);
    assert.deepEqual(bed.pressurePrognosis, forecast.pressurePrognosis);
    assert.equal(bed.isReservoir, undefined);
    actual.layers.forEach((layer, index) => { if (index) assert.equal(layer.topDepth, actual.layers[index - 1].bottomDepth); });
    depths.add(bed.topDepth);
    if (bed.porePressureGrad > 1.65) hazardous++; else normal++;
  }
  assert.ok(hazardous > 100 && normal > 100, `${hazardous}/${normal}`);
  assert.equal(depths.size, 500);
  assert.deepEqual(project, snapshot);
});

test('reef pay thickness varies without gaps, overlaps or negative thickness in adjacent rocks', () => {
  const engine = createEngine();
  const thicknesses = new Set<number>();
  for (let east = -500; east <= 1500; east += 10) {
    const bounds = engine.getReservoirBounds(east);
    const thickness = bounds.bottom - bounds.top;
    const factor = getReefFactor(engine.scenario.reef!, east);
    assert.ok(thickness >= 0 && thickness <= 21 + 1e-9);
    if (factor === 1) assert.ok(thickness >= 15 - 1e-9);
    if (factor === 0) { assert.equal(bounds.exists, false); assert.equal(thickness, 0); continue; }
    thicknesses.add(Math.round(thickness * 100));
    assert.equal(engine.getLayerAtDepth(bounds.top - .01, east).id, 'l_lower_salt');
    assert.equal(engine.getLayerAtDepth(bounds.bottom + .01, east).id, 'l_reef_tight');
    assert.ok(bounds.bottom < bounds.grossBottom!);
  }
  assert.ok(thicknesses.size > 50);
});

test('operational pressure guidance retains the entire intersalt bed forecast zone even while drilling salt', () => {
  const engine = new DrillingPhysicsEngine(project, 42);
  const bed = engine.scenario.layers.find(layer => layer.id === 'l_intersalt')!;
  const forecast = project.layers.find(layer => layer.id === 'l_intersalt')!.pressurePrognosis;
  const before = engine.getOperationalLayer(1316, 0);
  assert.notEqual(before.id, bed.id);
  assert.deepEqual(before.pressurePrognosis, forecast);
  assert.deepEqual(engine.getOperationalLayer((bed.topDepth + bed.bottomDepth) / 2, 0).pressurePrognosis, forecast);
  assert.deepEqual(engine.getOperationalLayer(1379, 0).pressurePrognosis, forecast);
  const actual = structuredClone(engine.scenario);
  engine.updateControls({ wob: 0, mudDensity: 1.74 });
  engine.update(600);
  assert.deepEqual(engine.scenario, actual);
});

test('compatible mud densities exist for both intersalt bed variants and the reef target across 500 seeds', () => {
  for (let seed = 0; seed < 500; seed++) {
    const engine = new DrillingPhysicsEngine(project, seed);
    for (const layer of engine.scenario.layers) {
      const density = layer.bottomDepth <= 1100 ? 1.14 : layer.bottomDepth <= 1325 ? 1.24 : 1.74;
      assert.ok(density >= Math.max(layer.collapseGrad, layer.porePressureGrad), `${seed} ${layer.id}`);
      assert.ok(density < (layer.lossOnsetGrad ?? layer.fracGrad), `${seed} ${layer.id}`);
    }
    const bed = engine.scenario.layers.find(layer => layer.id === 'l_intersalt')!;
    const intersalt = parked((bed.topDepth + bed.bottomDepth) / 2, seed);
    intersalt.update(600);
    assert.equal(intersalt.activeIncident, 'NONE');
    const target = parked(1459, seed);
    target.update(600);
    assert.equal(target.activeIncident, 'NONE');
    assert.equal(target.stickingRisk, 0);
  }
});

test('intersalt bed and the adjacent oil bed cannot register target entry or earn pay', () => {
  const engine = new DrillingPhysicsEngine(project, 42);
  for (const id of ['l_intersalt', 'l_adjacent_oil']) {
    const bed = engine.scenario.layers.find(layer => layer.id === id)!;
    const e = parked((bed.topDepth + bed.bottomDepth) / 2);
    e.updateControls({ wob: 15 });
    e.update(60);
    assert.ok(e.currentPoint.md > 1700);
    assert.equal(e.firstEntryRecord.isRecorded, false);
    assert.equal(e.effectivePayLength, 0);
    assert.equal(e.currentPoint.inPayZone, false);
  }
});

test('reef conductivity changes hydraulic response along a fixed formation without changing project pressure', () => {
  const high = parked(1459, 42, 37.5);
  const low = parked(1459, 42, 112.5);
  const bed = high.scenario.layers.find(layer => layer.isReservoir)!;
  assert.ok(getLayerFlowResponse(bed, 37.5) > getLayerFlowResponse(bed, 112.5));
  assert.deepEqual(high.getOperationalLayer(1459, 37.5).pressurePrognosis, low.getOperationalLayer(1459, 112.5).pressurePrognosis);
  high.updateControls({ mudDensity: 1.60 }); low.updateControls({ mudDensity: 1.60 });
  high.update(2); low.update(2);
  assert.ok(high.telemetry.pitVolumeDelta > low.telemetry.pitVolumeDelta);
  const lossesHigh = parked(1459, 42, 37.5), lossesLow = parked(1459, 42, 112.5);
  lossesHigh.updateControls({ mudDensity: 1.85 }); lossesLow.updateControls({ mudDensity: 1.85 });
  lossesHigh.update(2); lossesLow.update(2);
  assert.equal(lossesHigh.activeIncident, 'MUD_LOSS');
  assert.ok(lossesHigh.controls.mudDensity < bed.fracGrad);
  assert.ok(lossesHigh.telemetry.mudLossRate > lossesLow.telemetry.mudLossRate);
});

test('heavy mud is not a safe escape: 2.20 remains finite and causes strong losses', () => {
  const engine = parked(1459);
  engine.updateControls({ mudDensity: 2.20 });
  engine.update(2);
  assert.equal(engine.activeIncident, 'MUD_LOSS');
  for (const value of [engine.telemetry.spp, engine.telemetry.mudLossRate, engine.telemetry.flowOutPercent, engine.financials.totalCost]) assert.ok(Number.isFinite(value));
});

test('permeable reef carbonates can stick during a prolonged overbalanced slide', () => {
  const engine = parked(1459);
  const bed = engine.scenario.layers.find(layer => layer.isReservoir)!;
  assert.notEqual(engine.tripPipe({ bha: 'MOTOR', bentSubAngle: 1.5, replaceBit: false }), false);
  engine.updateControls({ steeringMode: 'SLIDE', mudDensity: Math.min(bed.lossOnsetGrad! - .01, bed.porePressureGrad + .13) });
  for (let i = 0; i < 1000; i++) engine.update(2);
  assert.ok(engine.stickingRisk > 0);
  engine.updateControls({ steeringMode: 'ROTARY' });
  for (let i = 0; i < 300; i++) engine.update(2);
  assert.equal(engine.stickingRisk, 0);
});

test('sampled reefs follow published area and thickness ranges and reserve the full target corridor', () => {
  const snapshot = structuredClone(project);
  for (let seed = 0; seed < 1000; seed++) {
    const engine = createEngine(seed);
    const reef = engine.scenario.reef!;
    const extent = getReefExtent(reef);
    assert.ok(reef.areaKm2 >= .5 && reef.areaKm2 <= 6);
    assert.ok(reef.grossThickness >= 80 && reef.grossThickness <= 100);
    assert.ok(Math.abs(reef.widthMeters ** 2 * Math.PI / 4e6 - reef.areaKm2) < 1e-9);
    const from = engine.targetSpec.targetEast - engine.targetSpec.targetDiameter / 2;
    const to = engine.targetSpec.targetEast + engine.targetSpec.targetHorizontalMD + engine.targetSpec.targetDiameter / 2;
    assert.ok(from > extent.left && to < extent.right);
    assert.equal(getReefFactor(reef, from), 1);
    assert.equal(getReefFactor(reef, to), 1);
    const crest = engine.getReservoirBounds(reef.centerEast);
    const outside = engine.getReservoirBounds(extent.right + 1);
    assert.ok(Math.abs(crest.grossBottom! - crest.grossTop! - reef.grossThickness) < 1e-9);
    assert.ok(Math.abs(outside.grossBottom! - outside.grossTop! - 27.5) < 1e-9);
    assert.equal(outside.exists, false);
    assert.equal(engine.getReservoirBounds(extent.right + 1, outside.top).isWithin, false);
  }
  assert.deepEqual(project, snapshot);
});

test('outside either reef edge the reef-bearing sequence is non-target interreef rock without entry or pay credit', () => {
  const reference = createEngine();
  const extent = getReefExtent(reference.scenario.reef!);
  for (const east of [extent.left - 10, extent.right + 10]) {
    const section = reference.getReservoirBounds(east);
    const tvd = (section.grossTop! + section.grossBottom!) / 2;
    const engine = parked(tvd, 42, east);
    assert.equal(engine.getLayerAtDepth(tvd, east).id, 'l_interreef');
    engine.updateControls({ wob: 15 });
    engine.update(60);
    assert.ok(engine.currentPoint.md > 1700);
    assert.equal(engine.firstEntryRecord.isRecorded, false);
    assert.equal(engine.currentPoint.inPayZone, false);
    assert.equal(engine.effectivePayLength, 0);
    engine.firstEntryRecord.isRecorded = true;
    engine.update(60);
    assert.ok(engine.totalDrilledAfterFirstEntry > 0);
    assert.equal(engine.effectivePayLength, 0);
  }
});

test('all deformed reef contacts match physics and the shared drawing geometry through the flanks', () => {
  const engine = createEngine();
  const target = engine.scenario.layers.find(layer => layer.isReservoir)!;
  const reef = engine.scenario.reef!;
  const extent = getReefExtent(reef);
  for (let east = extent.left - 20; east <= extent.right + 20; east += 5) {
    const section = engine.getReservoirBounds(east);
    let lastBottom = 0;
    for (const layer of engine.scenario.layers) {
      const bounds = getLayerBounds(layer, target, section, reef);
      assert.ok(Math.abs(bounds.top - lastBottom) < 1e-8, `${east} ${layer.id}`);
      assert.ok(bounds.bottom >= bounds.top);
      if (bounds.bottom - bounds.top > 1e-8) {
        const expected = section.exists === false && reef.memberLayerIds.includes(layer.id) ? reef.interReefLayer.id : layer.id;
        assert.equal(engine.getLayerAtDepth((bounds.top + bounds.bottom) / 2, east).id, expected);
      }
      lastBottom = bounds.bottom;
    }
  }
});

test('display geometry follows the selected well while intersalt bed retains its public forecast envelope', () => {
  const engine = createEngine();
  assert.deepEqual(engine.displayScenario.reef, engine.scenario.reef);
  assert.equal(engine.displayScenario.layers, project.layers);
  assert.equal(engine.displayScenario.layers.find(layer => layer.id === 'l_intersalt')!.topDepth, 1315);
  const snapshot = structuredClone(engine.scenario.reef);
  engine.updateControls({ wob: 0, mudDensity: 1.74, rssTargetInc: 80 });
  engine.update(120);
  assert.deepEqual(engine.scenario.reef, snapshot);
});
