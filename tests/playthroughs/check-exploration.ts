import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DrillingPhysicsEngine} from '../../src/simulation/physicsEngine.ts';
import {DRILLING_SCENARIOS} from '../../src/simulation/locations.ts';

const results=[];
for(const scenario of DRILLING_SCENARIOS){
  let e=new DrillingPhysicsEngine(scenario,42,{purpose:'EXPLORATION',profile:'S_SHAPE'});
  const route=e.targetSpec.route!,program=e.targetSpec.coreProgram!;
  let phase='vertical',holdStart=0,steps=0,restored=false;
  const rss=e.equipment.installedBha==='RSS';
  e.updateControls({steeringMode:rss?'RSS':'ROTARY',rssTargetInc:0,deflectorDirection:'RIGHT_EAST',wob:14});
  while(!e.telemetry.isCompleted && steps++<500000){
    const p=e.currentPoint,layer=e.getOperationalLayer(p.tvd,p.east),opt=layer.optimalParams;
    const stages=scenario.id==='taymyr'?[[1100,1.22],[2500,1.36],[3080,1.55],[3150,1.72],[3200,1.90],[3250,2.00]]:
      scenario.id==='yamalCoast'?[[600,1.22],[1750,1.35],[1950,1.65],[2200,1.91]]:
      scenario.id==='eastSiberia'?[[1070,1.24],[1290,1.74]]:scenario.id==='yamal'?[[1110,1.22]]:scenario.id==='tatarstan'?[[900,1.18]]:[];
    for(const [depth,density] of stages)if(p.tvd>depth && e.controls.mudDensity<density-.001)
      assert.equal(e.addBarite(Math.round((density-e.controls.mudDensity)/.04*1000)),true);
    e.updateControls({wob:Math.min(24,Math.max(10,e.controls.wob+((opt.optimalWob[0]+opt.optimalWob[1])/2-e.telemetry.effectiveDownholeWob)*.1)),rpm:(opt.optimalRpm[0]+opt.optimalRpm[1])/2,flowRate:Math.max(38,opt.optimalFlow[0])});
    if(phase==='vertical' && p.tvd>=route.kickoffTVD){phase='build';e.updateControls({steeringMode:rss?'RSS':'SLIDE',rssTargetInc:110,toolfaceAngle:0});}
    if(phase==='build' && e.signedInclination>=45){phase='hold';holdStart=p.md;e.updateControls({steeringMode:rss?'RSS':'ROTARY',rssTargetInc:45});}
    if(phase==='hold' && p.md-holdStart>=route.holdMD){phase='drop';e.updateControls({steeringMode:rss?'RSS':'SLIDE',rssTargetInc:0,toolfaceAngle:180});}
    if(phase==='drop' && e.signedInclination<=.2){phase='terminal';e.updateControls({steeringMode:'ROTARY'});}
    if(e.stickingRisk>30 && !e.core.run)assert.equal(e.workString(),true);
    if(e.telemetry.bitWear>85 && !e.core.run){assert.notEqual(e.tripPipe({bha:e.equipment.installedBha,bentSubAngle:e.controls.bentSubAngle,replaceBit:true}),false);e.updateControls({wob:14});}
    if(p.tvd>=program.topTVD-.0001){
      if(!e.equipment.coreBarrel){assert.notEqual(e.tripPipe({bha:e.equipment.installedBha,bentSubAngle:e.controls.bentSubAngle,replaceBit:e.telemetry.bitWear>65,coreBarrel:true}),false);e.updateControls({wob:14});}
      if(!e.core.run)assert.equal(e.startCoreRun(3),true,JSON.stringify({field:scenario.id,phase,point:p,core:e.core}));
      if(e.core.phase==='FULL' || e.core.phase==='JAMMED'){
        assert.equal(e.retrieveCoreRun(),true);e.updateControls({wob:14});continue;
      }
      if(e.core.needsAttention)e.core.needsAttention=false;
      if(!restored && e.core.run!.drilled>.5){const state=e.exportState();
        if(scenario.id==='yugra'){fs.mkdirSync('.cache/playthroughs',{recursive:true});fs.writeFileSync('.cache/playthroughs/core-checkpoint.json',JSON.stringify(state));}
        e=DrillingPhysicsEngine.restoreState(state);assert.deepEqual(e.exportState(),state);restored=true;}
    }
    e.update(20);
    assert.equal(e.activeIncident,'NONE',JSON.stringify({field:scenario.id,phase,point:e.currentPoint,incident:e.activeIncident}));
  }
  const kpi=e.getKpiProgress();
  assert.equal(e.telemetry.isCompleted,true,scenario.id);assert.ok(e.core.covered>=program.bottomTVD-program.topTVD-.02);
  assert.ok(kpi.targetHit,JSON.stringify({field:scenario.id,entry:e.firstEntryRecord,target:e.targetSpec}));
  assert.ok(kpi.landingAngleHit,JSON.stringify({field:scenario.id,entry:e.firstEntryRecord,approach:e.core.approachMeters}));
  assert.ok(e.financials.totalCost<scenario.budget,scenario.id);assert.equal(restored,true);
  results.push({scenario:scenario.id,seed:e.wellSeed,target:e.targetSpec,entry:e.firstEntryRecord,core:e.core,kpi,cost:e.financials.totalCost,hours:e.financials.rigTimeHours,restored,steps});
  console.log(JSON.stringify({field:scenario.id,score:kpi.totalScore,core:e.core.covered,recovered:e.core.recovered,runs:e.core.runs.length,cost:e.financials.totalCost}));
}
fs.mkdirSync('.cache/playthroughs',{recursive:true});fs.writeFileSync('.cache/playthroughs/exploration-check.json',JSON.stringify(results,null,2));
