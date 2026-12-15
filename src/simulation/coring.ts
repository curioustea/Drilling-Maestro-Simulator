import type { CoreState, CoreRun, CoreProgram, Layer, DrillingControls } from '../types/drilling.ts';

export const createCoreState = (): CoreState => ({ phase:'IDLE',capacity:3,needsAttention:false,notice:'',approachMeters:0,covered:0,recovered:0,runs:[],run:null });
export const newCoreRun = (tvd:number): CoreRun => ({fromTVD:tvd,toTVD:tvd,drilled:0,covered:0,recovered:0,quality:100,jammed:false});

/** Explicit game calibration: long runs amplify damage from unsuitable drilling parameters. */
export function advanceCoreRun(state:CoreState, program:CoreProgram, fromTVD:number, toTVD:number, metres:number, layer:Layer, controls:DrillingControls, effectiveWob:number,inTarget=true) {
  const run=state.run;
  if (!run || state.phase!=='DRILLING' || metres<=0) return;
  const outside=(value:number,range:[number,number])=>value<range[0]?(range[0]-value)/Math.max(1,range[0]):value>range[1]?(value-range[1])/range[1]:0;
  const opt=layer.optimalParams;
  const mismatch=outside(effectiveWob,opt.optimalWob)+outside(controls.rpm,opt.optimalRpm)+outside(controls.flowRate,opt.optimalFlow);
  const wasHealthy=run.quality>=65;
  const damage=metres*(1.2+layer.hardness*.35+mismatch*18)*(1+run.drilled*.18);
  run.drilled+=metres; run.toTVD=toTVD; run.quality=Math.max(0,run.quality-damage);
  const covered=inTarget?Math.max(0,Math.min(toTVD,program.bottomTVD)-Math.max(fromTVD,program.topTVD)):0;
  run.covered+=covered;
  run.recovered+=covered*Math.max(.15,run.quality/100)*Math.max(.4,1-mismatch*.4);
  if (run.quality<=25) { state.phase='JAMMED';run.jammed=true;state.notice='Признаки подклинивания. Завершите рейс и извлеките керн.'; }
  else if (run.drilled>=state.capacity-1e-6 || toTVD>=program.bottomTVD-1e-6) {state.phase='FULL';state.notice='Керноприёмник заполнен или интервал пройден. Извлеките керн.';}
  else state.notice=run.quality<65?'Сохранность керна снижается — скорректируйте режим или завершите рейс.':'';
  state.needsAttention=state.needsAttention || state.phase!=='DRILLING' || (wasHealthy && run.quality<65);
}
