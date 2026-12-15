import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GuidedRun } from '../src/simulation/guidedDemo.ts';
import { axisTicks, sectionDepthMarks } from '../src/components/drilling/sectionAxes.ts';
import { YAMAL_SCENARIO } from '../src/simulation/scenarios/yamal.ts';
import { placeSceneTourCard, placeTourCard } from '../src/components/drilling/tourPosition.ts';

function complete(run:GuidedRun){
  let seconds=0;
  while(run.phase){seconds+=run.stepSeconds;run.tick();}
  return seconds;
}

test('demo shows both real diagnostic outcomes without changing the scored well',()=>{
  const run=new GuidedRun();
  complete(run);
  run.well.updateControls({wob:12});
  for(const phase of ['boundary','toTurn','turn','hold'] as const){run.begin(phase);complete(run);}
  const before=run.well.exportState();
  const kick=run.incidentPreview('KICK'),loss=run.incidentPreview('MUD_LOSS');
  assert.equal(kick.getFluidIncidents().kick,true);
  assert.ok(kick.telemetry.flowOutPercent>100);
  assert.equal(loss.getFluidIncidents().loss,true);
  assert.ok(loss.telemetry.flowOutPercent<100);
  assert.deepEqual(run.well.exportState(),before);
});

test('section scale uses signed distances and actual contact depths',()=>{
  assert.deepEqual(axisTicks(-220,330,.5,50),[-200,-100,0,100,200,300]);
  const marks=sectionDepthMarks(YAMAL_SCENARIO,{top:1241.5,bottom:1257.5,isWithin:true});
  assert.ok(marks.some(m=>m.depth===300&&!m.target));
  assert.ok(marks.some(m=>m.depth===1241.5&&m.target));
  assert.ok(marks.some(m=>m.depth===1257.5&&m.target));
});

test('contextual cards fit beside instrument groups without covering the spotlight',()=>{
  for(const viewport of [{width:1366,height:768},{width:1920,height:1080}]){
    const {width:w,height:h}=viewport;
    for(const target of [
      {x:0,y:54,width:w*.66,height:h-250},
      {x:w*.68,y:180,width:w*.30,height:132},
      {x:12,y:h-140,width:w/3-20,height:82},
      {x:0,y:h-200,width:w,height:44},
      {x:w-400,y:8,width:390,height:40},
      {x:440,y:h-194,width:46,height:32},
    ]){
      for(const align of ['center','end'] as const){
        const p=placeTourCard(target,{width:350,height:200},viewport,align);
        assert.equal(p.overlaps,false);
        assert.ok(p.x>=0&&p.y>=0&&p.x+p.width<=w&&p.y+p.height<=h);
      }
    }
  }
});

test('scene card stays inside the vacant upper section and away from the geosteering tablet',()=>{
  for(const viewport of [{width:1366,height:768},{width:1920,height:1080}]){
    const scene={x:0,y:54,width:viewport.width*.66,height:viewport.height-250};
    const plot=scene.width-70;
    for(const view of ['overview','geosteering'] as const){
      const p=placeSceneTourCard(scene,{width:310,height:185},viewport,view);
      assert.ok(p);
      assert.ok(p.y>=scene.y&&p.y+p.height<=scene.y+scene.height);
      assert.ok(p.x>=scene.x&&p.x+p.width<=scene.x+plot-(view==='geosteering'?280:0));
    }
  }
});
for(const [wob,angle] of [[5,78],[12,90],[15,102],[12,0],[12,110]]){
  test('guided path reaches scored report at '+wob+' t and '+angle+' degrees',()=>{
    const run=new GuidedRun(),e=run.well;
    complete(run);assert.ok(e.currentPoint.tvd>=280&&e.currentPoint.tvd<281);
    e.updateControls({wob});
    run.begin('boundary');complete(run);
    assert.ok(run.beforeSpeed>run.afterSpeed&&run.afterSpeed>0);
    run.begin('toTurn');complete(run);
    assert.ok(e.currentPoint.tvd>=e.targetSpec.kopDepthTVD);
    run.begin('turn');complete(run);
    assert.ok(e.currentPoint.east>50&&e.currentPoint.inclination>=52);
    run.begin('hold');complete(run);
    assert.ok(e.firstEntryRecord.targetHit&&e.firstEntryRecord.landingAngleHit);
    assert.ok(e.currentPoint.inPayZone&&run.startLength>=260&&run.startLength<261);
    e.updateControls({rssTargetInc:angle});
    run.begin('finish');complete(run);
    const report=e.captureReport();
    assert.ok(report.completed&&!report.endedEarly);
    assert.equal(report.kpi.overallScore,e.getKpiProgress().overallScore);
    assert.equal(report.incidents.kick,0);
    if(angle===90)assert.ok(e.effectivePayLength>=349.9);
    else assert.ok(e.effectivePayLength<340&&report.kpi.overallScore<100);
  });
}

test('the last demo interval accepts changes across the installed RSS range while drilling',()=>{
  const run=new GuidedRun(),e=run.well;
  complete(run);e.updateControls({wob:12});
  for(const phase of ['boundary','toTurn','turn','hold'] as const){run.begin(phase);complete(run);}
  run.begin('finish');
  for(const angle of [0,45,110]){
    const start=e.currentPoint.md,startAngle=e.currentPoint.inclination;
    e.updateControls({rssTargetInc:angle});
    for(let n=0;n<60&&run.phase;n++)run.tick();
    assert.equal(e.controls.rssTargetInc,angle);
    assert.ok(e.currentPoint.md>start);
    assert.ok(angle<startAngle?e.currentPoint.inclination<startAngle:e.currentPoint.inclination>startAngle);
  }
  complete(run);
  assert.ok(e.telemetry.isCompleted);
  assert.ok(e.totalDrilledAfterFirstEntry>=e.targetSpec.targetHorizontalMD);
});
