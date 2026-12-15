import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRILLING_SCENARIOS } from '../src/simulation/locations.ts';
import { realizeGeology } from '../src/simulation/pressureModel.ts';
import { getMudWindow } from '../src/components/drilling/uiModel.ts';
import { getRockInformation } from '../src/simulation/rockInformation.ts';
import { DrillingPhysicsEngine } from '../src/simulation/physicsEngine.ts';
import { getLayerBounds } from '../src/simulation/layerGeometry.ts';

const project = DRILLING_SCENARIOS[0];
const tatarstan = DRILLING_SCENARIOS[1];

test('Yugra pilot has a contiguous model column and the modeled oil-bearing target', () => {
  const reservoir = project.layers.find(layer => layer.isReservoir)!;
  assert.equal(project.difficulty?.level, 1);
  assert.equal(reservoir.topDepth, 2100);
  assert.equal(reservoir.bottomDepth - reservoir.topDepth, 18);
  const pressure = reservoir.pressurePrognosis!.porePressureGrad * .00981 * 2100;
  assert.ok(pressure > 20.1 && pressure < 20.5);
  project.layers.forEach((layer, index) => {
    assert.equal(layer.pressurePrognosis?.confidence, 'HIGH');
    assert.ok(layer.bottomDepth > layer.topDepth);
    if (index) assert.equal(layer.topDepth, project.layers[index - 1].bottomDepth);
  });
});

test('realization is reproducible and never mutates the project or other wells', () => {
  const original = structuredClone(project);
  const first = realizeGeology(project, 42);
  assert.deepEqual(first, realizeGeology(project, 42));
  assert.notDeepEqual(first.layers, realizeGeology(project, 99).layers);
  first.layers[0].pressurePrognosis!.porePressureGrad = 9;
  assert.deepEqual(project, original);
  for (const scenario of DRILLING_SCENARIOS.slice(4)) {
    const original = structuredClone(scenario);
    const actual = realizeGeology(scenario, 42);
    assert.deepEqual(actual, realizeGeology(scenario, 42));
    assert.notDeepEqual(actual.pressureProfile, scenario.pressureProfile);
    assert.deepEqual(scenario, original);
  }
});

test('realized geology stays inside declared project bands with feasible limits', () => {
  for (const project of DRILLING_SCENARIOS.slice(0, 4)) {
    for (let seed = 0; seed < 200; seed++) {
      for (const layer of realizeGeology(project, seed).layers) {
        const f = layer.pressurePrognosis!;
        assert.ok(Math.abs(layer.porePressureGrad - f.porePressureGrad) <= f.poreUncertainty + 1e-10);
        assert.ok(Math.abs(layer.fracGrad - f.fracGrad) <= f.fracUncertainty + 1e-10);
        assert.ok(Math.max(layer.collapseGrad, layer.porePressureGrad) < (layer.lossOnsetGrad ?? layer.fracGrad));
        if (layer.lossOnsetGrad) assert.ok(layer.lossOnsetGrad < layer.fracGrad);
      }
    }
  }
});

test('operational guidance retains the project and does not disclose hidden limits', () => {
  const layer = realizeGeology(project, 42).layers[4];
  const window = getMudWindow(layer);
  assert.equal(window.lower, layer.pressurePrognosis!.porePressureGrad);
  assert.equal(window.upper, layer.pressurePrognosis!.fracGrad);
  const changed = { ...layer, porePressureGrad: 2.765, fracGrad: 3.654, collapseGrad: 2.987, lossOnsetGrad: 3.123 };
  assert.deepEqual(getMudWindow(changed), window);
  assert.equal(getRockInformation(changed).density, getRockInformation(layer).density);
  assert.ok(!getRockInformation(changed).density.includes('2.987'));
});

test('the wavy roof/base has no false reservoir outside its actual boundaries', () => {
  for (const project of DRILLING_SCENARIOS.slice(0, 4)) {
    const engine = new DrillingPhysicsEngine(project, 42);
    for (const east of [-300, -100, 0, 100, 300, 500]) {
      const bounds = engine.getReservoirBounds(east);
      if (bounds.exists === false) { assert.equal(bounds.isWithin, false); continue; }
      assert.ok(!engine.getLayerAtDepth(bounds.top - .01, east).isReservoir);
      assert.ok(engine.getLayerAtDepth((bounds.top + bounds.bottom) / 2, east).isReservoir);
      assert.ok(!engine.getLayerAtDepth(bounds.bottom + .01, east).isReservoir);
    }
  }
});

test('Tatarstan oil-bearing target targets one terrigenous bed, with a clay separator and a non-target oil bed', () => {
  const target = tatarstan.layers.find(layer => layer.isReservoir)!;
  const separator = tatarstan.layers[tatarstan.layers.indexOf(target) + 1];
  const adjacent = tatarstan.layers[tatarstan.layers.indexOf(target) + 2];
  assert.equal(tatarstan.difficulty?.level, 2);
  assert.equal(target.topDepth, 1680);
  assert.equal(target.bottomDepth - target.topDepth, 8);
  assert.ok(Math.abs(target.porePressureGrad * .00981 * target.topDepth - 17.5) < .02);
  assert.equal(target.pattern, 'oil');
  assert.equal(separator.pattern, 'clay');
  assert.equal(adjacent.fluidType, 'oil');
  assert.ok(!adjacent.isReservoir);
  assert.equal(tatarstan.layers.filter(layer => layer.isReservoir).length, 1);
  assert.equal(tatarstan.targetHorizontalMD, 320);
  assert.ok(tatarstan.reservoirBaseLabel?.includes('ГЛИНИСТЫЙ'));
  tatarstan.layers.forEach((layer, index) => {
    assert.equal(layer.pressurePrognosis?.confidence, 'HIGH');
    if (index) assert.equal(layer.topDepth, tatarstan.layers[index - 1].bottomDepth);
  });
});

test('displayed formation contacts agree with drilling lithology above and below the target', () => {
  for (const project of DRILLING_SCENARIOS.slice(0, 4)) {
    const engine = new DrillingPhysicsEngine(project, 42);
    const target = engine.scenario.layers.find(layer => layer.isReservoir)!;
    for (const east of [-300, -100, 0, 100, 300, 500]) {
      let previousBottom = 0;
      for (const layer of engine.scenario.layers) {
        const section = engine.getReservoirBounds(east);
        const bounds = getLayerBounds(layer, target, section, engine.scenario.reef);
        assert.equal(bounds.top, previousBottom);
        if (layer.isReservoir && section.exists === false) { assert.equal(bounds.top, bounds.bottom); continue; }
        assert.ok(bounds.bottom > bounds.top);
        const expectedId = section.exists === false && engine.scenario.reef?.memberLayerIds.includes(layer.id)
          ? engine.scenario.reef.interReefLayer.id : layer.id;
        assert.equal(engine.getLayerAtDepth((bounds.top + bounds.bottom) / 2, east).id, expectedId);
        previousBottom = bounds.bottom;
      }
    }
  }
});

test('drilling the adjacent oil bed neither registers target entry nor earns pay credit', () => {
  const engine = new DrillingPhysicsEngine(tatarstan, 42);
  const adjacent = engine.scenario.layers.find(layer => layer.id === 'r_adjacent_oil')!;
  engine.currentPoint = { ...engine.currentPoint, md: 1800, tvd: (adjacent.topDepth + adjacent.bottomDepth) / 2, east: 0, inclination: 90 };
  engine.signedInclination = 90;
  engine.updateControls({ wob: 14, rpm: 95, flowRate: 38, mudDensity: 1.18 });
  engine.update(60);
  assert.ok(engine.currentPoint.md > 1800);
  assert.equal(engine.currentPoint.lithology, adjacent.name);
  assert.equal(engine.currentPoint.inPayZone, false);
  assert.equal(engine.firstEntryRecord.isRecorded, false);
  assert.equal(engine.effectivePayLength, 0);
  engine.firstEntryRecord.isRecorded = true;
  engine.update(60);
  assert.ok(engine.totalDrilledAfterFirstEntry > 0);
  assert.equal(engine.effectivePayLength, 0);
});

test('losses can begin below fracture pressure without exposing the onset threshold', () => {
  const engine = new DrillingPhysicsEngine(project, 42);
  const layer = engine.scenario.layers.find(layer => layer.isReservoir)!;
  engine.currentPoint = { ...engine.currentPoint, md: 2110, tvd: 2108, east: 0 };
  engine.controls.wob = 0;
  engine.controls.mudDensity = (layer.lossOnsetGrad! + layer.fracGrad) / 2;
  engine.update(1);
  assert.equal(engine.activeIncident, 'MUD_LOSS');
  assert.ok(engine.controls.mudDensity < layer.fracGrad);
  assert.ok(engine.telemetry.flowOutPercent < 100);
  assert.ok(engine.telemetry.pitVolumeDelta < 0);
});

const yamal = DRILLING_SCENARIOS[2];

test('Yamal separates the Aptian target, transit gas and the gas-water contact', () => {
  const target = yamal.layers.find(layer => layer.isReservoir)!;
  const upperGas = yamal.layers.find(layer => layer.id === 'b_upper_gas')!;
  const lowerGas = yamal.layers.find(layer => layer.id === 'b_lower_gas')!;
  const water = yamal.layers.find(layer => layer.fluidType === 'water')!;
  assert.equal(yamal.difficulty?.level, 3);
  assert.equal(yamal.targetHorizon, 'Газонасыщенный пласт');
  assert.equal(target.topDepth, 1240);
  assert.equal(target.bottomDepth - target.topDepth, 16);
  assert.equal(target.fluidType, 'gas');
  assert.ok(Math.abs(target.porePressureGrad * .00981 * 1240 - 14.0) < .02);
  assert.ok(Math.abs(upperGas.porePressureGrad * .00981 * 670 - 6.73) < .02);
  assert.ok(Math.abs(lowerGas.porePressureGrad * .00981 * 1460 - 14.32) < .02);
  assert.equal(water.topDepth, 1470);
  assert.equal(water.topDepth - 10, 1460); // Absolute GWC -1460, assumed wellhead +10.
  assert.equal(yamal.layers.filter(layer => layer.isReservoir).length, 1);
  assert.ok(target.bottomDepth < water.topDepth);
  assert.equal(yamal.reservoirBaseLabel, 'ГРАНИЦА ЦЕЛЕВОГО ПЛАСТА');
  assert.equal(yamal.targetHorizontalMD, 350);
});

test('Yamal has compatible circulation densities throughout the model column', () => {
  for (let seed = 0; seed < 200; seed++) {
    const engine = new DrillingPhysicsEngine(yamal, seed);
    for (const layer of engine.scenario.layers) {
      const density = layer.topDepth < 1140 ? 1.12 : 1.22;
      assert.ok(density >= layer.collapseGrad);
      assert.ok(density > layer.porePressureGrad);
      assert.ok(density < (layer.lossOnsetGrad ?? layer.fracGrad));
    }
    const target = engine.scenario.layers.find(layer => layer.isReservoir)!;
    engine.currentPoint = { ...engine.currentPoint, md: 1400, tvd: 1248, inclination: 90 };
    engine.updateControls({ wob: 0, mudDensity: 1.22, flowRate: 38, steeringMode: 'RSS', rssTargetInc: 90 });
    engine.update(600);
    assert.equal(engine.activeIncident, 'NONE', `seed=${seed} target=${target.porePressureGrad}`);
    assert.equal(engine.stickingRisk, 0);
  }
});

test('gas-bearing non-target beds show gas without target entry, pay credit or a false kick', () => {
  for (const id of ['b_upper_gas', 'b_lower_gas']) {
    const engine = new DrillingPhysicsEngine(yamal, 42);
    const bed = engine.scenario.layers.find(layer => layer.id === id)!;
    const tvd = (bed.topDepth + bed.bottomDepth) / 2;
    engine.currentPoint = { ...engine.currentPoint, md: tvd, tvd, inclination: 90 };
    engine.signedInclination = 90;
    engine.updateControls({ wob: 12, mudDensity: 1.12, flowRate: 38, steeringMode: 'RSS', rssTargetInc: 90 });
    engine.update(60);
    assert.ok(engine.currentPoint.md > tvd);
    assert.equal(engine.activeIncident, 'NONE');
    assert.equal(engine.telemetry.flowOutPercent, 100);
    assert.ok(engine.telemetry.gasUnits >= 4);
    assert.equal(engine.currentPoint.inPayZone, false);
    assert.equal(engine.firstEntryRecord.isRecorded, false);
    assert.equal(engine.effectivePayLength, 0);
  }
});

test('underbalanced Yamal gas gives a genuine kick; losses can start below FG', () => {
  const engine = new DrillingPhysicsEngine(yamal, 42);
  engine.currentPoint = { ...engine.currentPoint, md: 1300, tvd: 1248 };
  engine.updateControls({ wob: 0, mudDensity: 1.05 });
  for (let i = 0; i < 15; i++) engine.update(2);
  assert.equal(engine.activeIncident, 'KICK');
  assert.ok(engine.telemetry.flowOutPercent > 100);
  assert.ok(engine.telemetry.pitVolumeDelta > .35);
  const layer = engine.scenario.layers.find(layer => layer.isReservoir)!;
  const losses = new DrillingPhysicsEngine(yamal, 42);
  losses.currentPoint = { ...losses.currentPoint, md: 1300, tvd: 1248 };
  losses.updateControls({ wob: 0, mudDensity: (layer.lossOnsetGrad! + layer.fracGrad) / 2 });
  losses.update(2);
  assert.equal(losses.activeIncident, 'MUD_LOSS');
  assert.ok(losses.controls.mudDensity < layer.fracGrad);
  assert.ok(losses.telemetry.flowOutPercent < 100);
});

test('installed RSS can steer west and then turn east without a BHA trip', () => {
  const engine = new DrillingPhysicsEngine(yamal, 42);
  assert.equal(engine.equipment.installedBha, 'RSS');
  engine.currentPoint = { ...engine.currentPoint, md: 700, tvd: 700 };
  engine.updateControls({ steeringMode: 'RSS', deflectorDirection: 'LEFT_WEST', rssTargetInc: 30, wob: 12, rpm: 95, flowRate: 38, mudDensity: 1.12 });
  for (let i = 0; i < 900; i++) engine.update(2);
  assert.ok(engine.signedInclination < -1);
  assert.ok(engine.currentPoint.east < 0);
  engine.updateControls({ deflectorDirection: 'RIGHT_EAST' });
  for (let i = 0; i < 1800; i++) engine.update(2);
  assert.ok(engine.signedInclination > 1);
  assert.equal(engine.equipment.installedBha, 'RSS');
  assert.equal(engine.activeIncident, 'NONE');
});

test('Yamal kick can be killed using available barite and BOP without changing the geology', () => {
  const engine = new DrillingPhysicsEngine(yamal, 42);
  engine.currentPoint = { ...engine.currentPoint, md: 1300, tvd: 1248 };
  engine.updateControls({ wob: 0, mudDensity: 1.05 });
  for (let i = 0; i < 15; i++) engine.update(2);
  assert.equal(engine.activeIncident, 'KICK');
  const forecast = structuredClone(engine.scenario.layers);
  engine.closeBop();
  assert.equal(engine.addBarite(4250), true);
  assert.equal(engine.controls.mudDensity, 1.22);
  for (let i = 0; i < 200; i++) engine.update(2);
  assert.equal(engine.activeIncident, 'NONE');
  assert.equal(engine.telemetry.pitVolumeDelta, 0);
  assert.equal(engine.currentPoint.md, 1300);
  engine.openBop();
  engine.updateControls({ steeringMode: 'RSS', rssTargetInc: 0, flowRate: 38 });
  for (let i = 0; i < 300; i++) engine.update(2);
  assert.equal(engine.activeIncident, 'NONE');
  assert.equal(engine.telemetry.flowOutPercent, 100);
  assert.equal(engine.telemetry.cavingSeverity, 0);
  assert.deepEqual(engine.scenario.layers, forecast);
});

test('Yamal keeps a single kick during simultaneous caving and with pumps stopped', () => {
  const engine = new DrillingPhysicsEngine(yamal, 42);
  engine.currentPoint = { ...engine.currentPoint, md: 1300, tvd: 1248 };
  engine.updateControls({ wob: 0, mudDensity: 1.05 });
  for (let i = 0; i < 20; i++) engine.update(2);
  assert.equal(engine.activeIncident, 'KICK');
  engine.updateControls({ wob: 12 });
  for (let i = 0; i < 20; i++) engine.update(2);
  assert.equal(engine.currentPoint.md, 1300);
  assert.deepEqual(engine.getFluidIncidents(), { kick: true, caving: true, loss: false });
  assert.equal(engine.incidentCounts.kick, 1);
  assert.equal(engine.incidentCounts.caving, 1);

  engine.closeBop();
  engine.updateControls({ mudDensity: 1.22, pumpsRunning: false });
  const influx = engine.telemetry.pitVolumeDelta;
  for (let i = 0; i < 200; i++) engine.update(2);
  assert.equal(engine.telemetry.pitVolumeDelta, influx);
  assert.equal(engine.openBop(), false);
});
