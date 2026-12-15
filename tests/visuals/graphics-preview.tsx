// Static render fixtures, not calculated well completions. Run through the Vite development server.
import React, {useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {DrillingCanvas2D} from '../../src/components/DrillingCanvas2D';
import {DrillingPhysicsEngine} from '../../src/simulation/physicsEngine';
import {DRILLING_SCENARIOS} from '../../src/simulation/locations';
import type {DrillingScene} from '../../src/components/drilling/drillingScene';
import type {ViewMode,TrajectoryPoint} from '../../src/types/drilling';
function Preview(){
 const [quality,setQuality]=useState<'DETAILED'|'ECONOMY'>('DETAILED');
 const [field,setField]=useState('yugra'),[paused,setPaused]=useState(true),[view,setView]=useState<ViewMode>('GEOSTEERING'),[sector,setSector]=useState(90),[mode,setMode]=useState('RSS'),[curve,setCurve]=useState('BUILD'),[advance,setAdvance]=useState(0);
 const scene=useMemo(()=>{
  const original=Math.random; let e: DrillingPhysicsEngine; try {Math.random=()=>.75;e=new DrillingPhysicsEngine(DRILLING_SCENARIOS.find(s=>s.id===field)!,42);}finally{Math.random=original;}
  const baseEast=e.targetSpec.targetEast+80, bounds=e.getReservoirBounds(baseEast);
  const x=baseEast+advance*Math.sin(sector*Math.PI/180),tvd=(bounds.top+bounds.bottom)/2+advance*Math.cos(sector*Math.PI/180);
  // Trace a curved surveyed path backwards from the bit, with a matching terminal tangent.
  let east=x,depth=tvd;
  const backward:TrajectoryPoint[]=[];
  for(let i=0;i<=240;i++){
   const md=2000-i*2,turn=curve==='BUILD'?-i*.65:curve==='DROP'?i*.65:curve==='S'?18*Math.sin(i/18):0;
   const inclination=Math.max(-110,Math.min(110,sector+turn*(sector<0?-1:1)));
   backward.push({md,tvd:depth,east,inclination:Math.abs(inclination),signedInclination:inclination,sector:inclination<0?'WEST':'EAST',azimuth:inclination<0?270:90,dogleg:0,gamma:40,lithology:'',inPayZone:e.getReservoirBounds(east,depth).isWithin});
   east-=2*Math.sin(inclination*Math.PI/180);depth-=2*Math.cos(inclination*Math.PI/180);
  }
  e.trajectory=backward.reverse();
  const p=e.trajectory[e.trajectory.length-1];
  e.currentPoint=p; e.controls.steeringMode=mode==='SLIDE'?'SLIDE':'RSS'; e.controls.rotaryRunning=mode!=='SLIDE';e.controls.deflectorDirection=sector<0?'LEFT_WEST':'RIGHT_EAST'; e.controls.rssTargetInc=Math.abs(sector);
  e.telemetry.rop=mode==='STALL'?0:15;e.telemetry.motorStalled=mode==='STALL'; e.telemetry.torqueOverload=mode==='STALL';
  return {scenario:e.displayScenario,installedBha:mode==='SLIDE'?'MOTOR':'RSS',activeIncident:'NONE',bopClosed:false,currentPoint:p,trajectory:e.trajectory,controls:e.controls,telemetry:e.telemetry,targetSpec:e.targetSpec,getReservoirBounds:(east:number,tvd?:number)=>e.getReservoirBounds(east,tvd)} satisfies DrillingScene;
 },[field,sector,mode,curve,advance]);
 return <div style={{height:'100vh',display:'flex',flexDirection:'column'}}><div style={{padding:8,display:'flex',gap:12,font:'12px monospace'}}>
 <label>Месторождение <select aria-label="Месторождение" value={field} onChange={e=>setField(e.target.value)}>{DRILLING_SCENARIOS.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label>Направление <select aria-label="Направление" value={sector} onChange={e=>setSector(+e.target.value)}><option value={0}>Вертикаль</option><option value={45}>Наклонный восток</option><option value={-45}>Наклонный запад</option><option value={90}>Восток</option><option value={-90}>Запад</option><option value={105}>Восстающий восток</option><option value={-105}>Восстающий запад</option></select></label>
 <label>Механизмы <select aria-label="Механизмы" value={mode} onChange={e=>setMode(e.target.value)}><option value="RSS">РУС</option><option value="SLIDE">Слайд</option><option value="STALL">Остановка</option></select></label>
 <label>Кривизна <select aria-label="Кривизна" value={curve} onChange={e=>setCurve(e.target.value)}><option value="BUILD">Набор угла</option><option value="DROP">Падение угла</option><option value="S">S-перегиб</option><option value="STRAIGHT">Прямой участок</option></select></label>
 <button onClick={()=>setPaused(!paused)}>{paused?'Запустить анимацию':'Пауза'}</button><label>Проходка <input aria-label="Проходка тестовой сцены" type="range" min="0" max="20" step="1" value={advance} onChange={e=>setAdvance(+e.target.value)}/>{advance} м</label></div>
 <div style={{flex:1,minHeight:0}}><DrillingCanvas2D readScene={()=>scene} paused={paused} viewMode={view} onChangeViewMode={setView} quality={quality} onChangeQuality={setQuality}/></div></div>;
}
createRoot(document.getElementById('root')!).render(<Preview/>);
