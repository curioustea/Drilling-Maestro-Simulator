import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DrillingPhysicsEngine} from '../src/simulation/physicsEngine.ts';
import {DRILLING_SCENARIOS} from '../src/simulation/locations.ts';
import {createCoreState,newCoreRun,advanceCoreRun} from '../src/simulation/coring.ts';

test('all six fields generate compatible project geometry for J, turn-back and S profiles across seeds',()=>{
  let west=false;
  for(const scenario of DRILLING_SCENARIOS)for(let seed=0;seed<60;seed++)for(const profile of ['J_SHAPE','TURN_BACK','S_SHAPE'] as const){
    const e=new DrillingPhysicsEngine(scenario,Math.imul(seed,2654435761)>>>0,{purpose:profile==='S_SHAPE'?'EXPLORATION':'DEVELOPMENT',profile});
    const t=e.targetSpec;assert.equal(t.profileType,profile);assert.ok(t.kopDepthTVD>100 && t.kopDepthTVD<t.targetTVD);
    if(profile==='S_SHAPE'){
      assert.ok(t.route!.kickoffTVD>=t.kopDepthTVD);assert.ok(t.route!.holdMD>=0);assert.ok(t.coreProgram!.bottomTVD>t.coreProgram!.topTVD);
      assert.ok(t.route!.dropTVD<t.coreProgram!.topTVD-30);
    }else if(profile==='J_SHAPE')assert.ok(t.targetEast>=240);
    if(t.targetEast<0){west=true;assert.equal(profile,'TURN_BACK');}
  }
  assert.equal(west,true);
});
test('core recovery and damage respond to actual drilling settings and longer runs',()=>{
  const e=new DrillingPhysicsEngine(DRILLING_SCENARIOS[0],42,{purpose:'EXPLORATION',profile:'S_SHAPE'});
  const p=e.targetSpec.coreProgram!,layer=e.scenario.layers.find(l=>l.isReservoir)!,opt=layer.optimalParams;
  const controls={...e.controls,rpm:(opt.optimalRpm[0]+opt.optimalRpm[1])/2,flowRate:opt.optimalFlow[1]};
  const states=[createCoreState(),createCoreState()];
  states.forEach(s=>{s.phase='DRILLING';s.capacity=6;s.run=newCoreRun(p.topTVD);});
  for(let i=0;i<60;i++){
    advanceCoreRun(states[0],p,p.topTVD+i*.1,p.topTVD+(i+1)*.1,.1,layer,controls,(opt.optimalWob[0]+opt.optimalWob[1])/2);
    advanceCoreRun(states[1],p,p.topTVD+i*.1,p.topTVD+(i+1)*.1,.1,layer,{...controls,rpm:160,flowRate:6},30);
  }
  assert.ok(states[0].run!.recovered>states[1].run!.recovered);assert.ok(states[0].run!.quality>states[1].run!.quality);
  assert.equal(states[1].phase,'JAMMED');assert.equal(states[1].needsAttention,true);
});
test('an exploration well never completes by accumulating horizontal footage',()=>{
  const e=new DrillingPhysicsEngine(DRILLING_SCENARIOS[0],42,{purpose:'EXPLORATION',profile:'S_SHAPE'});
  e.totalDrilledAfterFirstEntry=1000;e.effectivePayLength=1000;e.update(1);
  assert.equal(e.telemetry.isCompleted,false);assert.equal(e.getKpiProgress().payZoneScore,0);
  assert.equal(e.startCoreRun(3),false);assert.equal(e.equipment.coreBarrel,undefined);
});

test('the initial vertical shaft does not earn credit for the terminal vertical approach of an S-profile',()=>{
  const e=new DrillingPhysicsEngine(DRILLING_SCENARIOS[0],42,{purpose:'EXPLORATION',profile:'S_SHAPE'});
  e.update(100);assert.equal(e.core.approachMeters,0);assert.ok(e.runStatistics.maxInclination<15);
});

test('drilling rock outside the requested productive bed does not earn core coverage or recovery',()=>{
  const e=new DrillingPhysicsEngine(DRILLING_SCENARIOS[0],42,{purpose:'EXPLORATION',profile:'S_SHAPE'});
  const p=e.targetSpec.coreProgram!,c=createCoreState();c.phase='DRILLING';c.run=newCoreRun(p.topTVD);
  advanceCoreRun(c,p,p.topTVD,p.topTVD+1,1,e.scenario.layers[0],e.controls,12,false);
  assert.equal(c.run.covered,0);assert.equal(c.run.recovered,0);assert.equal(c.run.drilled,1);
});
