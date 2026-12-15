import { DrillingPhysicsEngine } from './physicsEngine.ts';
import type { ViewMode } from '../types/drilling.ts';
import type { StickingWarningState } from '../components/drilling/warningPolicy.ts';
import { validateData } from './saveValidation.ts';
import { DRILLING_SCENARIOS } from './locations.ts';
import type { LocationScenario } from '../types/drilling.ts';

export interface SessionUi {
  viewMode:ViewMode; briefingOpen:boolean; approached:boolean; zoomed:boolean; warning:StickingWarningState;
  casingPlan?: { md: number; reminded: boolean };
}
export interface WellSession { format:1; savedAt:string; engine:ReturnType<DrillingPhysicsEngine['exportState']>; ui:SessionUi }
const KEY='maestro.well-session.v1';
let preserveBackup=false;

export function encodeSession(engine:DrillingPhysicsEngine,ui:SessionUi):string {
  return JSON.stringify({format:1,savedAt:new Date().toISOString(),engine:engine.exportState(),ui} satisfies WellSession);
}
// Saved scenarios contain full model snapshots. Match regional models by stable
// upper-layer identity and target depth. Layer order and rock/fluid types identify
// the same model structure, without retaining its former names or identifiers.
function normalizeSavedRegion(state:Record<string,unknown>) {
  const layerIds=new Map<string,string>();
  const layerNames=new Map<string,string>();
  const updateLayer=(saved:LocationScenario['layers'][number], current:LocationScenario['layers'][number])=>{
    layerIds.set(saved.id,current.id);
    layerNames.set(saved.name,current.name);
    saved.id=current.id;
    saved.name=current.name;
    saved.description=current.description;
    if (saved.optimalParams && current.optimalParams)
      saved.optimalParams.specialRiskText=current.optimalParams.specialRiskText;
  };
  for (const key of ['projectScenario', 'scenario', 'displayScenario']) {
    const saved=state[key] as LocationScenario | undefined;
    if (!saved || typeof saved !== 'object' || !Array.isArray(saved.layers)
        || typeof saved.id !== 'string' || typeof saved.name !== 'string') continue;
    const current=DRILLING_SCENARIOS.find(item => item.layers[0]?.id===saved.layers[0]?.id
      && item.targetDepthTVD===saved.targetDepthTVD
      && item.layers.length===saved.layers.length
      && item.layers.every((layer,i)=>saved.layers[i]?.pattern===layer.pattern
        && saved.layers[i]?.fluidType===layer.fluidType
        && Boolean(saved.layers[i]?.isReservoir)===Boolean(layer.isReservoir)
        && typeof saved.layers[i]?.id==='string' && typeof saved.layers[i]?.name==='string'));
    if (!current) continue;
    saved.id=current.id;
    saved.name=current.name;
    saved.basin=current.basin;
    saved.description=current.description;
    saved.targetHorizon=current.targetHorizon;
    saved.geologyNote=current.geologyNote;
    if (saved.difficulty && current.difficulty) saved.difficulty.reason=current.difficulty.reason;
    delete saved.geologySources;
    for (let i=0;i<saved.layers.length;i++) updateLayer(saved.layers[i],current.layers[i]);
    if (saved.reef && current.reef && saved.reef.interReefLayer && Array.isArray(saved.reef.memberLayerIds)) {
      updateLayer(saved.reef.interReefLayer,current.reef.interReefLayer);
      saved.reef.memberLayerIds=saved.reef.memberLayerIds.map(id=>layerIds.get(id)??id);
    }
  }
  // Keep contact exposure associated with the same geological layer after migration.
  if (typeof state.stickingContactLayerId==='string')
    state.stickingContactLayerId=layerIds.get(state.stickingContactLayerId)??state.stickingContactLayerId;
  const telemetry=state.telemetry as {lithology?:string}|undefined;
  if (typeof telemetry?.lithology==='string')
    telemetry.lithology=layerNames.get(telemetry.lithology)??telemetry.lithology;
}

export function decodeSession(text:string) {
  if (text.length>20000000) throw new Error('Сохранение слишком большое');
  const session=JSON.parse(text) as WellSession;validateData(session);
  if (session.format!==1 || !session.ui || !['OVERVIEW','APPROACH_ZOOM','GEOSTEERING'].includes(session.ui.viewMode)
    || typeof session.ui.briefingOpen!=='boolean' || typeof session.ui.approached!=='boolean' || typeof session.ui.zoomed!=='boolean'
    || typeof session.ui.warning?.issued!=='boolean' || typeof session.ui.warning?.open!=='boolean'
    || (session.ui.casingPlan !== undefined && (!Number.isInteger(session.ui.casingPlan?.md)
      || session.ui.casingPlan.md < 0 || typeof session.ui.casingPlan.reminded !== 'boolean'))) throw new Error('Повреждены настройки сохранения');
  if (session.engine?.state) normalizeSavedRegion(session.engine.state);
  return {engine:DrillingPhysicsEngine.restoreState(session.engine),ui:session.ui,savedAt:session.savedAt};
}
export async function loadSession() {
  const records=window.desktopAPI?.loadSession ? await window.desktopAPI.loadSession()
    : {primary:localStorage.getItem(KEY),backup:localStorage.getItem(KEY+'.backup')};
  let error='';
  for (const [index,text] of [records.primary,records.backup].entries()) {
    if (!text) continue;
    try { const decoded=decodeSession(text);preserveBackup=index===1;return {...decoded,backup:index===1,error:''}; }
    catch {error='Сохранение повреждено или относится к неподдерживаемой версии. Исходные данные сохранены до начала новой скважины.';}
  }
  preserveBackup=false;
  return {engine:null,ui:null,backup:false,error};
}
export async function saveSession(text:string) {
  // Never acknowledge or replace a good save with a snapshot the same build
  // cannot restore. This also applies to desktop IPC and autosaves.
  decodeSession(text);
  if (window.desktopAPI?.saveSession) {
    const result=await window.desktopAPI.saveSession(text,preserveBackup);
    if (!result?.saved) throw new Error('Сохранение не подтверждено');
    preserveBackup=false;
    return;
  }
  const previous=localStorage.getItem(KEY);
  if (previous && !preserveBackup && previous!==text) {try {decodeSession(previous);localStorage.setItem(KEY+'.backup',previous);} catch {/* Keep the primary save atomic if backup storage is unavailable. */}}
  localStorage.setItem(KEY,text);
  if (localStorage.getItem(KEY)!==text) throw new Error('Сохранение не подтверждено');
  preserveBackup=false;
}
