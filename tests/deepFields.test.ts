import assert from 'node:assert/strict';
import { test } from 'node:test';
import { YAMAL_COAST_SCENARIO as kh } from '../src/simulation/scenarios/yamalCoast.ts';
import { TAYMYR_SCENARIO as pa } from '../src/simulation/scenarios/taymyr.ts';
import { samplePressureProfile } from '../src/simulation/pressureProfile.ts';
import { realizeGeology } from '../src/simulation/pressureModel.ts';
import { DrillingPhysicsEngine } from '../src/simulation/physicsEngine.ts';
import { DRILLING_SCENARIOS } from '../src/simulation/locations.ts';

test('all six regional fields have named targets, model notes and ordered difficulty', () => {
  assert.deepEqual(DRILLING_SCENARIOS.map(s=>s.id),['yugra','tatarstan','yamal','eastSiberia','yamalCoast','taymyr']);
  assert.deepEqual(DRILLING_SCENARIOS.map(s=>s.difficulty!.level),[1,2,3,4,5,5]);
  for (const scenario of DRILLING_SCENARIOS) {
    assert.ok(scenario.geologyNote?.length); assert.equal(scenario.geologySources, undefined);
    assert.ok(['Нефтенасыщенный пласт','Газонасыщенный пласт','Газоконденсатный пласт'].includes(scenario.targetHorizon));
    assert.ok(scenario.layers.find(l=>l.isReservoir)?.name.startsWith('Целевой '));
  }
});

test('YamalCoast separates a local gas-condensate target from transit gas and historical structural elevations', () => {
  const target=kh.layers.find(l=>l.isReservoir)!;
  assert.equal(target.topDepth,2350);
  assert.equal(target.bottomDepth-target.topDepth,10);
  assert.ok(Math.abs(samplePressureProfile(kh.pressureProfile!,2350).porePressureGrad*.00981*2350-41.6)<1e-9);
  assert.equal(kh.layers.filter(l=>l.isReservoir).length,1);
  assert.equal(kh.layers.filter(l=>l.fluidType==='gas'&&!l.isReservoir).length,3);
  assert.ok(!kh.reservoirBaseLabel!.includes('ГВК'));
});

test('Taymyr retains a 1.2 anomaly plateau and a continuous 3100–3300 m pressure ramp', () => {
  for (const depth of [2700,2800,3000,3100]) assert.ok(Math.abs(samplePressureProfile(pa.pressureProfile!,depth).porePressureGrad-1.2)<1e-10);
  for (const depth of [3120,3150,3200,3250,3290]) {
    const p=samplePressureProfile(pa.pressureProfile!,depth).porePressureGrad*.00981*depth;
    assert.ok(Math.abs(p-(36.4932+(60.795-36.4932)*(depth-3100)/200))<1e-9);
  }
  assert.equal(pa.targetDepthTVD,3300);
  assert.ok(Math.abs(samplePressureProfile(pa.pressureProfile!,3300).porePressureGrad*.00981*3300-60.795)<1e-9);
});

test('continuous realized pressure stays monotonic and within published bands across 200 wells', () => {
  for (const project of [kh,pa]) {
    const original=structuredClone(project);
    for (let seed=0;seed<200;seed++) {
      const actual=realizeGeology(project,seed);
      assert.deepEqual(actual,realizeGeology(project,seed));
      let previousPressure=0;
      for (let d=1;d<=project.pressureProfile!.points.at(-1)!.depthTVD;d+=10) {
        const p=samplePressureProfile(project.pressureProfile!,d), a=samplePressureProfile(actual.pressureProfile!,d);
        const pressure=a.porePressureGrad*.00981*d;
        assert.ok(Number.isFinite(pressure)&&pressure>=previousPressure);
        previousPressure=pressure;
        assert.ok(Math.abs(a.porePressureGrad-p.porePressureGrad)<=p.poreUncertainty+1e-9);
        assert.ok(Math.abs(a.fracGrad-p.fracGrad)<=p.fracUncertainty+1e-9);
        assert.ok(Math.max(a.porePressureGrad+.02,a.collapseGrad)<a.lossOnsetGrad);
        assert.ok(a.lossOnsetGrad<a.fracGrad);
      }
      for (const node of actual.pressureProfile!.points.slice(1)) {
        const left=samplePressureProfile(actual.pressureProfile!,node.depthTVD-1e-5);
        const right=samplePressureProfile(actual.pressureProfile!,node.depthTVD+1e-5);
        assert.ok(Math.abs(left.porePressureGrad-right.porePressureGrad)<1e-6);
        assert.ok(Math.abs(left.fracGrad-right.fracGrad)<1e-6);
      }
    }
    assert.deepEqual(project,original);
  }
});

test('runtime pressure follows TVD inside beds while operational guidance retains the project', () => {
  for (const project of [kh,pa]) {
    const engine=new DrillingPhysicsEngine(project,42);
    for (const depth of [1000,1900,2250,3125,3275].filter(d=>d<project.pressureProfile!.points.at(-1)!.depthTVD)) {
      const layer=engine.getLayerAtDepth(depth,0);
      const p=samplePressureProfile(project.pressureProfile!,depth);
      const a=samplePressureProfile(engine.scenario.pressureProfile!,depth);
      assert.equal(layer.porePressureGrad,a.porePressureGrad);
      assert.equal(layer.pressurePrognosis!.porePressureGrad,p.porePressureGrad);
      assert.notEqual(layer.porePressureGrad,p.porePressureGrad);
    }
    for (const east of [-100,0,400,700]) {
      const b=engine.getReservoirBounds(east);
      assert.ok(!engine.getLayerAtDepth(b.top-.01,east).isReservoir);
      assert.ok(engine.getLayerAtDepth((b.top+b.bottom)/2,east).isReservoir);
      assert.ok(!engine.getLayerAtDepth(b.bottom+.01,east).isReservoir);
    }
    assert.ok(engine.displayScenario.pressureProfile===project.pressureProfile);
  }
});
