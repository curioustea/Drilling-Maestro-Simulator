import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DrillingPhysicsEngine } from '../src/simulation/physicsEngine.ts';
import { calculateCasingPlan, casingPlanLimits, findCasingPlanRanges } from '../src/simulation/casingPlanning.ts';
import { CASING_TRAINING, GAS_TRAINING } from '../src/simulation/scenarios/casingTraining.ts';
import { annularDeficit, calculatePressure, circulationProfile, createHydraulics, gasAtSurfaceInWell, influxInWell, influxWashoutVolume, mudReplaced, tankDensity } from '../src/simulation/wellHydraulics.ts';

const create = () => new DrillingPhysicsEngine(CASING_TRAINING, 42, { purpose: 'DEVELOPMENT', profile: 'J_SHAPE' });

test('the training planner previews isolation, flags an unreachable shoe and leaves the well untouched', () => {
  const engine = create();
  const state = engine.exportState();
  const input = { scenario: CASING_TRAINING, installed: engine.hydraulics!.casing, currentMd: 950,
    bha: 'MOTOR' as const, oil: false, currentDensity: 1.4, currentFlow: 25, nextDensity: 1.77, nextFlow: 30 };
  const shallow = calculateCasingPlan(input, 1100)!;
  assert.deepEqual(shallow.before.issues, []);
  assert.deepEqual(shallow.after.issues, [{ kind: 'loss', mode: 'circulating', md: 1150, formation: 'Верхняя пачка глин' }]);
  const deeper = calculateCasingPlan(input, 1150)!;
  assert.deepEqual(deeper.after.issues, []);
  assert.ok(deeper.after.circulatingCurve.some(point => point.md === 1150));
  assert.ok(deeper.after.circulatingCurve.at(-1)!.density > deeper.after.staticCurve.at(-1)!.density);
  assert.ok(calculateCasingPlan(input, 1230)!.before.issues.some(issue => issue.kind === 'influx'));
  assert.deepEqual(findCasingPlanRanges(input), [{ min: 1150, max: 1200 }]);
  assert.ok(calculateCasingPlan({ ...input, currentMd: 1160 }, 1150)!.passed);
  const afterContact = { ...input, currentMd: 1200.12 };
  assert.ok(calculateCasingPlan(afterContact, 1200)!.passed);
  assert.deepEqual(findCasingPlanRanges(afterContact), []);
  assert.equal(casingPlanLimits({ ...CASING_TRAINING, id: 'other' }, input.installed), undefined);
  assert.deepEqual(engine.exportState(), state);
});

function drill(engine: DrillingPhysicsEngine, md: number, flowRate = 25) {
  engine.updateControls({ wob: 12, flowRate });
  for (let i = 0; i < 1500 && engine.currentPoint.md < md && engine.activeIncident === 'NONE'; i++) engine.update(50);
  assert.ok(engine.currentPoint.md >= md, JSON.stringify({ md: engine.currentPoint.md, incident: engine.activeIncident }));
}

function conditionLowerSection(shoe: number) {
  const engine = create();
  drill(engine, shoe + .05);
  assert.ok(engine.runCasing(), engine.getCasingOperation()?.reason);
  drill(engine, 1198.9);
  engine.updateControls({ wob: 0, flowRate: 20, mudDensity: 1.77 });
  for (let i = 0; i < 700 && !mudReplaced(engine.hydraulics!); i++) {
    engine.update(30);
    if (engine.hydraulics!.active.volume < 8) engine.replenishDrillingMud();
  }
  assert.ok(mudReplaced(engine.hydraulics!));
  return engine;
}

test('raising the setpoint keeps the old downhole column and conserves mud with recovered barite', () => {
  const engine = create();
  engine.updateControls({ wob: 0, mudDensity: 1.50 });
  assert.equal(tankDensity(engine.hydraulics!.active), 1.40);
  const well = engine.hydraulics!;
  const totalMass = () => well.active.mass + well.returns.mass + well.reserve.mass +
    [...well.pipe, ...well.annulus].reduce((sum, batch) => sum + batch.volume * batch.density, 0);
  const before = totalMass();
  engine.update(60);
  assert.ok(tankDensity(well.active) > 1.4);
  assert.ok(Math.abs(well.returnDensity - 1.4) < 1e-8);
  assert.ok(well.mixedBariteKg > 0);
  assert.equal(well.actualFlow, 25);
  assert.ok(Math.abs(well.circulatedM3 - 1.5) < 1e-8);
  assert.ok(Math.abs(totalMass() - before - well.mixedBariteKg / 1000) < .0001);
  const restart = DrillingPhysicsEngine.restoreState(engine.exportState());
  assert.deepEqual(restart.hydraulics, well);
  engine.update(20);
  restart.update(20);
  assert.deepEqual(restart.exportState(), engine.exportState());
});

test('the circulation diagram locates fluid on a common MD scale across the casing shoe', () => {
  const well = createHydraulics(CASING_TRAINING.hydraulics!);
  const batch = (volume: number, density: number) => ({ volume, density, barite: 0, influx: 0 });
  const area = (diameter: number) => Math.PI / 4 * (diameter ** 2 - .127 ** 2);
  const casedArea = area(well.casing[0].insideM);
  const openArea = area(well.casing[0].nextBitM);
  const pipeCapacity = well.pipe[0].volume;
  well.pipe = [batch(pipeCapacity * 50 / 950, 1.70), batch(pipeCapacity * 900 / 950, 1.40)];
  well.annulus = [batch(850 * openArea + 50 * casedArea, 1.70), batch(30 * casedArea, 1.40)];
  const profile = circulationProfile(well, 950);

  const intervals = (segments: typeof profile.pipe) => segments.map(({ topMd, bottomMd, batch }) =>
    [Math.round(topMd), Math.round(bottomMd), batch.density]);
  assert.deepEqual(intervals(profile.pipe), [[0, 50, 1.70], [50, 950, 1.40]]);
  assert.deepEqual(intervals(profile.annulus), [[20, 50, 1.40], [50, 950, 1.70]]);
});

test('the same circulation rate loses mud above the bit with the shallower shoe only', () => {
  const shallow = conditionLowerSection(1100);
  shallow.updateControls({ flowRate: 30 });
  shallow.update(180);
  assert.equal(shallow.activeIncident, 'MUD_LOSS');
  assert.ok(shallow.hydraulicsDisplay!.lossDepth! < 1150.001);
  assert.ok(shallow.hydraulicsDisplay!.bottomEcd < 1.95);
  assert.ok(shallow.hydraulics!.lostM3 > 0);
  shallow.updateControls({ flowRate: 25 });
  shallow.update(30);
  assert.equal(shallow.activeIncident, 'NONE');
  drill(shallow, 1250, 25);
  assert.ok(shallow.telemetry.isCompleted);

  const deep = conditionLowerSection(1150);
  deep.updateControls({ flowRate: 30 });
  deep.update(30);
  assert.equal(deep.activeIncident, 'NONE');
  const staticDensity = deep.hydraulicsDisplay!.bottomEcd;
  deep.updateControls({ pumpsRunning: false });
  deep.update(4);
  assert.equal(deep.telemetry.spp, 0);
  assert.ok(deep.hydraulicsDisplay!.bottomEcd < staticDensity);
  deep.updateControls({ pumpsRunning: true });
  drill(deep, 1250, 30);
  assert.ok(deep.telemetry.isCompleted);
  assert.equal(deep.incidentCounts.mudLoss, 0);
  assert.equal(deep.getKpiProgress().overallScore, 100);
});

test('pressure is evaluated across formation contacts and at two MDs on the same TVD', () => {
  const program = { ...CASING_TRAINING.hydraulics!, startingDepth: 500, initialDensity: 1.4 };
  const well = createHydraulics(program);
  const lookup = () => CASING_TRAINING.layers[1];
  const turn = { md: 200, tvd: 200, east: 0 };
  const short = calculatePressure(well, [], turn, 25, false, lookup);
  const extended = calculatePressure(well, [turn], { md: 500, tvd: 200, east: 300 }, 25, false, lookup);
  assert.ok(extended.bottomEcd > short.bottomEcd);
  const stopped = calculatePressure(well, [turn], { md: 500, tvd: 200, east: 300 }, 0, false, lookup);
  assert.ok(Math.abs(stopped.bottomEcd - 1.4) < 1e-8);
});

test('closing the pilot well retains the influx and unrelated incidents', () => {
  const engine = create();
  engine.hydraulics!.annulus[0].influx = .01;
  engine.activeIncident = 'CAVING';
  const influx = influxInWell(engine.hydraulics!);
  engine.closeBop();
  engine.update(180);
  assert.equal(influxInWell(engine.hydraulics!), influx);
  assert.equal(engine.activeIncident, 'KICK');
  assert.deepEqual(engine.getFluidIncidents(), { kick: true, caving: true, loss: false });
  assert.equal(engine.hydraulics!.returnFlow, 0);
});

test('accelerated washout warns once before the tail exits and permits a fast restart', () => {
  const engine = create();
  const well = engine.hydraulics!;
  const mud = well.annulus[0];
  well.annulus = [
    { ...mud, volume: mud.volume - 9 },
    { ...mud, volume: .35, density: .72, influx: 1 },
    { ...mud, volume: 8.65 },
  ];
  engine.closeBop();
  engine.update(2);
  assert.equal(engine.activeIncident, 'KICK');
  assert.ok(engine.setControlledCirculation(true));
  const initialTail = circulationProfile(well, engine.currentPoint.md).annulus.find(interval => interval.batch.influx > 0)!.bottomMd;
  const before = well.circulatedM3;
  assert.equal(engine.update(500, true), true);
  assert.ok(influxInWell(well) > .005);
  assert.ok(influxWashoutVolume(well, engine.currentPoint.md) <= 1.8);
  assert.ok(well.circulatedM3 - before < 7.5, 'the refresh stops at the warning rather than completing the full fast step');
  const finalTail = circulationProfile(well, engine.currentPoint.md).annulus.find(interval => interval.batch.influx > 0)!.bottomMd;
  assert.ok(finalTail < initialTail);

  const resumed = DrillingPhysicsEngine.restoreState(engine.exportState());
  assert.ok(resumed.setControlledCirculation(false));
  assert.ok(resumed.setControlledCirculation(true));
  assert.notEqual(resumed.update(500, true), true);
  assert.ok(resumed.hydraulics!.kickCleared);
  assert.equal(resumed.activeIncident, 'NONE');
});

test('underbalance during a trip is checked before moving or charging the operation', () => {
  const engine = create();
  engine.hydraulics!.annulus[0].density = 1.10;
  const cost = engine.financials.totalCost;
  assert.match(engine.hydraulicTripIssue()!, /При подъёме/);
  assert.equal(engine.tripPipe(), false);
  assert.equal(engine.financials.totalCost, cost);
  assert.equal(engine.currentPoint.md, 950);
});

test('controlled washout keeps the flow setpoint and warns for a small influx during caving', () => {
  const engine = create();
  const well = engine.hydraulics!;
  const mud = well.annulus[0];
  well.annulus = [
    { ...mud, volume: mud.volume - 9 },
    { ...mud, volume: .013, density: .72, influx: 1 },
    { ...mud, volume: 8.987 },
  ];
  engine.activeIncident = 'CAVING';
  engine.closeBop();
  assert.ok(engine.setControlledCirculation(true));
  assert.notEqual(engine.update(250, true), true);
  assert.equal(engine.controls.flowRate, 25);
  assert.ok(Math.abs(well.actualFlow - 15) < 1e-8);
  assert.ok(Math.abs(well.returnFlow - 15) < .02);
  assert.equal(well.kickOccurred, false);
  assert.equal(engine.update(250, true), true);
  assert.ok(influxInWell(well) > 0);
  assert.notEqual(engine.update(250, true), true);
  assert.equal(influxInWell(well), 0);
  assert.equal(engine.activeIncident, 'CAVING');
  assert.equal(engine.currentPoint.md, 950);
});

test('high-speed circulation honours the assembly limit and pump stop', () => {
  const engine = create();
  engine.updateControls({ flowRate: 6 });
  engine.update(5000 / 60);
  assert.equal(engine.currentPoint.md, 950);
  assert.equal(engine.hydraulics!.actualFlow, 6);
  assert.ok(engine.hydraulicsDisplay!.lowFlow);
  engine.updateControls({ pumpsRunning: false, flowRate: 25 });
  const volume = engine.hydraulics!.circulatedM3;
  engine.update(5000 / 60);
  assert.equal(engine.hydraulics!.circulatedM3, volume);
  assert.equal(engine.hydraulics!.actualFlow, 0);
  assert.ok(Math.abs(engine.hydraulicsDisplay!.bottomEcd - 1.4) < 1e-8);
});

function createAtDepth(depth: number, initialDensity: number, layers = CASING_TRAINING.layers) {
  return new DrillingPhysicsEngine({ ...CASING_TRAINING, layers,
    hydraulics: { ...CASING_TRAINING.hydraulics!, startingDepth: depth, initialDensity },
  }, 42, { purpose: 'DEVELOPMENT', profile: 'J_SHAPE' });
}

test('the BOP remains closed when circulation masks underbalance above the bit', () => {
  const layers = CASING_TRAINING.layers.map(layer => {
    if (layer.id !== 'lower-shale' && layer.id !== 'target') return { ...layer, lossOnsetGrad: 1.85,
      pressurePrognosis: { ...layer.pressurePrognosis!, fracGrad: 1.91 } };
    const porePressureGrad = layer.id === 'lower-shale' ? 1.60 : 1.55;
    return { ...layer, fluidType: 'water' as const, porePressureGrad,
      pressurePrognosis: { ...layer.pressurePrognosis!, porePressureGrad } };
  });
  const engine = createAtDepth(1200.4, 1.588, layers);
  const well = engine.hydraulics!;
  engine.closeBop();
  assert.equal(engine.hydraulicsDisplay!.shutInMpa, 0);
  engine.setControlledCirculation(true);
  engine.update(1);
  assert.ok(engine.hydraulicsDisplay!.shutInMpa > 0);
  assert.equal(well.kickOccurred, false);
  const status = engine.getWellControlStatus()!;
  assert.equal(status.issue, 'underbalance');
  assert.equal(status.limitingInterval?.formation, 'Нижняя пачка глин');
  assert.ok(status.staticEquivalentDensity > 1.55);
  assert.ok(status.poreMargin!.mpa < -.13);
  assert.equal(engine.openBop(), false);
  engine.setControlledCirculation(false);
  assert.equal(well.actualFlow, 0);

  well.annulus[0].density = 1.65;
  assert.equal(engine.getWellControlStatus()?.issue, 'trappedPressure');
  engine.updateControls({ pumpsRunning: false });
  engine.setControlledCirculation(true);
  engine.setChokeOpening(1);
  engine.update(10);
  assert.equal(engine.getWellControlStatus()?.issue, undefined);
  const mud = well.annulus[0];
  mud.volume -= .006;
  well.annulus.push({ volume: .006, density: 1.03, barite: 0, influx: 1, fluid: 'water' });
  assert.equal(engine.getWellControlStatus()?.issue, 'influx');
  assert.equal(engine.openBop(), false);
  well.annulus.pop();
  mud.volume += .006;
  assert.equal(engine.openBop(), true);
  assert.equal(engine.bopClosed, false);
});

test('gas and liquid influx have distinct densities and only returned gas is measured at surface', () => {
  for (const [fluid, density] of [['water', 1.03], ['oil', .83], ['gas', undefined]] as const) {
    const layers = CASING_TRAINING.layers.map(layer => layer.id === 'target' ? { ...layer, fluidType: fluid } : layer);
    const engine = createAtDepth(1200.4, 1.50, layers);
    const well = engine.hydraulics!;
    engine.updateControls({ wob: 0, pumpsRunning: false });
    engine.update(2);
    const packet = well.annulus.find(batch => batch.fluid === fluid)!;
    if (density === undefined) {
      assert.ok(packet.density < .2);
      assert.ok(packet.gasAtSurfaceM3! > packet.volume);
    } else assert.equal(packet.density, density);
    assert.equal(engine.telemetry.gasUnits, 0);
    engine.closeBop();
    assert.equal(engine.openBop(), false);
    assert.ok(['underbalance', 'influx'].includes(engine.getWellControlStatus()?.issue ?? ''));

    well.annulus = [...well.annulus.filter(batch => batch !== packet), packet];
    const restart = DrillingPhysicsEngine.restoreState(engine.exportState());
    assert.equal(restart.hydraulics!.annulus.at(-1)?.fluid, fluid);
    restart.setControlledCirculation(true);
    restart.updateControls({ pumpsRunning: true });
    restart.update(1);
    assert.ok(restart.hydraulics!.returnFlow > 0);
    if (fluid === 'gas') assert.ok(restart.telemetry.gasUnits > 0);
    else assert.equal(restart.telemetry.gasUnits, 0);
    if (fluid === 'gas') for (let i = 0; i < 120 && restart.telemetry.gasUnits > 0; i++) restart.update(2);
    assert.equal(restart.telemetry.gasUnits, 0);
  }
});

function gasWell() {
  const layers = GAS_TRAINING.layers.map(layer => ({ ...layer,
    pressurePrognosis: { ...layer.pressurePrognosis!, porePressureGrad: layer.fluidType === 'gas' ? 1.55 : layer.porePressureGrad, fracGrad: 2.28 },
    collapseGrad: Math.min(layer.collapseGrad, 1.45), lossOnsetGrad: 2.20,
  }));
  const program = GAS_TRAINING.hydraulics!;
  const engine = new DrillingPhysicsEngine({ ...GAS_TRAINING, layers, hydraulics: { ...program,
    startingDepth: 1205, initialDensity: 1.52, surfaceCasing: { ...program.surfaceCasing, shoeIntegrityDensity: 2.20 },
  } }, 42);
  engine.updateControls({ wob: 0, pumpsRunning: false, flowRate: 15 });
  engine.update(100);
  return engine;
}

function verifyGasBalance(engine: DrillingPhysicsEngine) {
  const well = engine.hydraulics!;
  const gas = well.formationVolumes!.gas!;
  const accounted = gasAtSurfaceInWell(well) + (gas.formation ?? 0) + (gas.openReturn ?? 0) + (gas.chokeReturn ?? 0);
  assert.ok(Math.abs(gas.entered! - accounted) < 1e-5, `Entered ${gas.entered}, accounted ${accounted}`);
}

test('gas migrates behind closed BOP with no returns and builds pressure', () => {
  const engine = gasWell();
  const well = engine.hydraulics!;
  engine.closeBop();
  engine.update(220);
  const position = () => circulationProfile(well, 1205).annulus.find(interval => interval.batch.fluid === 'gas')!.topMd;
  const initialMd = position();
  const initialPressure = well.annularPressureMpa!;
  const initialGas = gasAtSurfaceInWell(well);
  engine.update(320);
  assert.ok(position() < initialMd - 20);
  assert.ok(well.annularPressureMpa! > initialPressure + .01);
  assert.equal(well.returnFlow, 0);
  assert.equal(well.actualFlow, 0);
  assert.ok(Math.abs(gasAtSurfaceInWell(well) - initialGas) < 1e-5);
  verifyGasBalance(engine);
});

test('choke adjusts pressure, retains gas mass and records controlled returns', () => {
  const engine = gasWell();
  engine.closeBop();
  engine.update(220);
  engine.setControlledCirculation(true);
  engine.updateControls({ pumpsRunning: true });
  engine.update(120);
  const well = engine.hydraulics!;
  const previous = well.annularPressureMpa!;
  const opening = well.chokeOpening!;
  engine.setChokeOpening(opening * .65);
  engine.update(25);
  assert.ok(well.annularPressureMpa! > previous + .08);
  engine.setChokeOpening(opening);
  const backup = DrillingPhysicsEngine.restoreState(engine.exportState());
  engine.update(80);
  backup.update(80);
  assert.deepEqual(backup.exportState(), engine.exportState());
  for (let step = 0; step < 50 && !well.formationVolumes!.gas!.chokeReturn; step++) engine.update(120);
  assert.ok(well.formationVolumes!.gas!.chokeReturn! > 0);
  assert.equal(well.formationVolumes!.gas!.openReturn, undefined);
  verifyGasBalance(engine);
});

test('expanding gas vents into open returns with pumps off and remains conserved', () => {
  const engine = gasWell();
  const well = engine.hydraulics!;
  const gas = well.annulus.find(batch => batch.fluid === 'gas')!;
  well.annulus = [...well.annulus.filter(batch => batch !== gas), gas];
  engine.update(4);
  assert.ok(well.formationVolumes!.gas!.openReturn! > 0);
  assert.equal(well.actualFlow, 0);
  assert.equal(well.annularPressureMpa, 0);
  assert.ok(well.returnFlow > 0 && well.surfaceHydrocarbonLps! > 0);
  verifyGasBalance(engine);
});

test('kill sheet separates tested shoe headroom from the limiting open interval', () => {
  const engine = create();
  engine.closeBop();
  const plan = engine.getKillPlan()!;
  assert.ok(Math.abs(plan.maasp! - .22563) < 1e-7);
  assert.ok(plan.upper!.mpa < plan.maasp!);
  assert.equal(plan.upper!.formation, 'Верхний песчаник');
  assert.equal(plan.flow, 15);
  assert.ok(plan.capacities.annulus > plan.capacities.pipe);
});

test('working tank deficit recovers immediately on refill while cumulative losses are retained', () => {
  const engine = createAtDepth(950, 1.75);
  const well = engine.hydraulics!;
  const nominal = well.active.volume + well.returns.volume;
  engine.updateControls({ wob: 0 });
  engine.update(1000);
  assert.ok(well.lostM3 > 1);
  assert.ok(engine.telemetry.pitVolumeDelta < -1);
  assert.ok(engine.replenishDrillingMud());
  assert.ok(Math.abs(well.active.volume + well.returns.volume - nominal) < 1e-8);
  assert.ok(Math.abs(engine.telemetry.pitVolumeDelta) < 1e-8);
  assert.ok(well.lostM3 > 1 && well.madeUpM3 > 1);
});

test('reaching the training target with active losses and missing casing leaves the well playable', () => {
  const engine = createAtDepth(1249.8, 1.67);
  engine.updateControls({ wob: 12, flowRate: 44 });
  engine.update(180);
  assert.equal(engine.currentPoint.md, 1250);
  assert.equal(engine.telemetry.rop, 0);
  assert.equal(engine.telemetry.isCompleted, false);
  assert.equal(engine.financials.isBudgetFrozen, false);
  assert.match(engine.hydraulicCompletionIssue()!, /обсадная колонна/);
  assert.equal(engine.getFluidIncidents().loss, true);
  assert.ok(engine.replenishDrillingMud());
});

test('static losses continue behind closed BOP and are counted independently of caving', () => {
  const engine = createAtDepth(1200.4, 1.67);
  const well = engine.hydraulics!;
  engine.updateControls({ wob: 0, flowRate: 25 });
  engine.update(400);
  assert.deepEqual(engine.getFluidIncidents(), { kick: false, caving: true, loss: true });
  assert.equal(engine.incidentCounts.mudLoss, 1);
  const loss = well.lostM3;
  engine.closeBop();
  engine.update(100);
  assert.ok(well.lostM3 > loss);
  assert.ok(annularDeficit(well) > .005);
  assert.equal(well.returnFlow, 0);
  assert.equal(engine.incidentCounts.mudLoss, 1);
  const restored = DrillingPhysicsEngine.restoreState(engine.exportState());
  assert.deepEqual(restored.getFluidIncidents(), engine.getFluidIncidents());
  engine.update(60);
  restored.update(60);
  assert.deepEqual(restored.exportState(), engine.exportState());
});

test('an incomplete annular column cannot show mud replacement even at the target density', () => {
  const engine = createAtDepth(950, 1.90);
  engine.updateControls({ wob: 0, flowRate: 5 });
  engine.update(900);
  assert.equal(engine.hydraulics!.returnFlow, 0);
  assert.ok(annularDeficit(engine.hydraulics!) > .005);
  assert.ok(engine.telemetry.spp > 0);
  assert.equal(mudReplaced(engine.hydraulics!), false);
});

test('stopping the pumps during a sticking incident refreshes hydraulic readings', () => {
  const engine = createAtDepth(950, 1.50);
  engine.updateControls({ wob: 0, rotaryRunning: false, flowRate: 25 });
  for (let step = 0; step < 300 && engine.activeIncident !== 'STICKING'; step++) engine.update(25);
  assert.equal(engine.activeIncident, 'STICKING');
  assert.equal(engine.hydraulics!.actualFlow, 25);
  engine.updateControls({ pumpsRunning: false });
  engine.update(30);
  assert.equal(engine.activeIncident, 'STICKING');
  assert.equal(engine.hydraulics!.actualFlow, 0);
  assert.equal(engine.hydraulics!.returnFlow, 0);
  assert.ok(Math.abs(engine.hydraulicsDisplay!.bottomEcd - 1.5) < 1e-8);
});

test('without barite the mixer still feeds mud that already has the requested density', () => {
  const engine = create();
  engine.equipment.bariteInventoryKg = 0;
  engine.updateControls({ wob: 0, mudDensity: 1.7 });
  engine.update(1350);
  assert.equal(engine.hydraulics!.actualFlow, 0);
  engine.updateControls({ mudDensity: 1.4 });
  engine.update(60);
  assert.equal(engine.hydraulics!.actualFlow, 25);
  assert.equal(engine.equipment.bariteInventoryKg, 0);
});
