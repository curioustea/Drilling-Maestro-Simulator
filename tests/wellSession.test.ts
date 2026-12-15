import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DrillingPhysicsEngine} from '../src/simulation/physicsEngine.ts';
import {DRILLING_SCENARIOS} from '../src/simulation/locations.ts';
import {encodeSession,decodeSession} from '../src/simulation/sessionStore.ts';

test('one seed reproduces the whole project, geology and telemetry without patching global randomness',()=>{
  const a=new DrillingPhysicsEngine(DRILLING_SCENARIOS[0],123),b=new DrillingPhysicsEngine(DRILLING_SCENARIOS[0],123);
  assert.deepEqual(a.targetSpec,b.targetSpec);assert.deepEqual(a.scenario,b.scenario);
  for(let i=0;i<100;i++){a.update(3);Math.random();b.update(3);}
  assert.deepEqual(a.exportState(),b.exportState());
});
test('save/restore preserves physical survey, cache, finances, wear, risk and exact next simulation steps',()=>{
  const a=new DrillingPhysicsEngine(DRILLING_SCENARIOS[0],42);
  a.updateControls({steeringMode:'SLIDE',deflectorDirection:'RIGHT_EAST'});
  for(let i=0;i<300;i++)a.update(4);
  const b=DrillingPhysicsEngine.restoreState(JSON.parse(JSON.stringify(a.exportState())));
  assert.deepEqual(b.exportState(),a.exportState());
  for(let i=0;i<80;i++){a.update(5);b.update(5);}
  assert.deepEqual(b.exportState(),a.exportState());
});
test('UI warning acknowledgement and camera are restored with the well',()=>{
  const a=new DrillingPhysicsEngine(DRILLING_SCENARIOS[3],7);
  const ui={viewMode:'GEOSTEERING' as const,briefingOpen:false,approached:true,zoomed:true,warning:{issued:true,open:false}};
  const restored=decodeSession(encodeSession(a,ui));
  assert.deepEqual(restored.ui,ui);assert.deepEqual(restored.engine.exportState(),a.exportState());
});
test('the optional casing plan and reminder survive session restoration',()=>{
  const engine = new DrillingPhysicsEngine(DRILLING_SCENARIOS[0],42);
  const ui = { viewMode: 'OVERVIEW' as const, briefingOpen: false, approached: false, zoomed: false,
    warning: { issued: false, open: false }, casingPlan: { md: 1150, reminded: true } };
  assert.deepEqual(decodeSession(encodeSession(engine, ui)).ui.casingPlan, ui.casingPlan);
});
test('corrupted, missing, nonfinite and unsupported save data is rejected before a live engine is changed',()=>{
  const e=new DrillingPhysicsEngine(DRILLING_SCENARIOS[0],42),before=e.exportState();
  for(const damage of [(s:any)=>s.format=99,(s:any)=>delete s.state.controls,(s:any)=>s.state.currentPoint.md=NaN,
    (s:any)=>s.state.controls.steeringMode='BROKEN',(s:any)=>s.state.core.phase='BROKEN',(s:any)=>s.path.tip.md=999]){
    const data=structuredClone(before);damage(data);assert.throws(()=>DrillingPhysicsEngine.restoreState(data));
  }
  assert.throws(()=>decodeSession('{truncated'));assert.deepEqual(e.exportState(),before);
});
test('active complications survive save/load and remain subject to their actual recovery rules',()=>{
  const a=new DrillingPhysicsEngine(DRILLING_SCENARIOS[0],42);a.activeIncident='STICKING';a.incidentSeverity=100;a.stickingRisk=89;
  const b=DrillingPhysicsEngine.restoreState(a.exportState());
  assert.equal(b.activeIncident,'STICKING');assert.equal(b.tripPipe(),false);
  assert.equal(b.workString(),false);assert.ok(b.incidentSeverity>0);assert.ok(b.incidentSeverity<100);
});
