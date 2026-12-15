import { t, tx, numberLocale } from "./i18n/index.ts";
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { encodeSession, loadSession, saveSession } from './simulation/sessionStore';
import type { SessionUi } from './simulation/sessionStore';
import { createSessionWriteQueue } from './simulation/sessionWriteQueue';
import { DEFAULT_PREFERENCES, loadPreferences, savePreferences } from './config/preferences';
import {setLanguage as setUiLanguage, type Language} from './i18n/index.ts';
import type { GraphicsQuality } from './components/drilling/drillingAnimation';
import { MainMenu, SettingsDialog, AboutDialog, ReplaceWellDialog } from './components/MainMenu';
import { GuidedDemo } from './components/GuidedDemo';
import type { ProjectOptions } from './types/drilling';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { DrillingPhysicsEngine } from './simulation/physicsEngine';
import { casingPlanLimits } from './simulation/casingPlanning';
import { DRILLING_SCENARIOS } from './simulation/locations';
import { LocationScenario, TimeWarp, DrillingControls, IncidentType, ViewMode, BhaType, TripOptions } from './types/drilling';
import { TripPipeModal } from './components/TripPipeModal';
import { DrillingCanvas2D } from './components/DrillingCanvas2D';
import { EquipmentStoreModal } from './components/EquipmentStoreModal';
import { LocationSelectModal } from './components/LocationSelectModal';
import { HelpManualModal } from './components/HelpManualModal';
import { WellSummaryModal } from './components/WellSummaryModal';
import { GeologicalBriefingModal } from './components/GeologicalBriefingModal';
import { drillingAudio } from './utils/audio';
import ModernDrillingLayout from './components/drilling/ModernDrillingLayout';
import type { DrillingConsoleProps } from './components/drilling/drillingProps';
import type { DrillingHeaderProps } from './components/drilling/drillingProps';
import type { DrillingScene } from './components/drilling/drillingScene';
import type { WellReport } from './simulation/reporting';
import { advanceDrillingWarnings, createStickingWarning, dismissStickingWarning } from './components/drilling/warningPolicy';

export default function App() {
  // Current active scenario
  const [scenario, setScenario] = useState<LocationScenario>(DRILLING_SCENARIOS[0]);

  // Physics engine instance
  const engineRef = useRef<DrillingPhysicsEngine | null>(null);

  // Reactive state synced from engine
  const [, setTick] = useState<number>(0);
  const [timeWarp, setTimeWarp] = useState<TimeWarp>(0);
  const [viewMode, setViewMode] = useState<ViewMode>('OVERVIEW');
  const [isMuted, setIsMuted] = useState<boolean>(true); // Audio disabled by default per user request
  const hasAutoApproachedRef = useRef<boolean>(false);
  const hasAutoZoomedRef = useRef<boolean>(false);
  const stickingWarningRef = useRef(createStickingWarning());

  // Modals state
  const [isStoreOpen, setIsStoreOpen] = useState<boolean>(false);
  const [isHelpOpen, setIsHelpOpen] = useState<boolean>(false);
  const [wellControlHelp, setWellControlHelp] = useState(false);
  const [isSummaryOpen, setIsSummaryOpen] = useState<boolean>(false);
  const [reportSnapshot, setReportSnapshot] = useState<WellReport>();
  const [isBriefingOpen, setIsBriefingOpen] = useState<boolean>(true); // Briefing on well start
  const [isTripOpen, setIsTripOpen] = useState(false);
  const [requestedBha, setRequestedBha] = useState<BhaType>('MOTOR');

  const [isProjectOpen,setIsProjectOpen]=useState(false);
  const [screen,setScreen]=useState<'menu'|'game'>('menu');
  const [isDemo,setIsDemo]=useState(false);
  const [guided,setGuided]=useState(false);
  const [menuDialog,setMenuDialog]=useState<'settings'|'about'|null>(null);
  const [confirmRestart,setConfirmRestart]=useState(false);
  const [busy,setBusy]=useState(false);
  const transitionRef=useRef(false);
  const transitionDoneRef=useRef<Promise<boolean>|null>(null);
  const transitionResolveRef=useRef<((ok:boolean)=>void)|null>(null);
  const parkedWellRef=useRef<{engine:DrillingPhysicsEngine|null;ui:SessionUi;status:string;backup:boolean}|null>(null);
  const writeQueue=useRef(createSessionWriteQueue(saveSession));
  const [preferences,setPreferences]=useState(()=>{let next={...DEFAULT_PREFERENCES};try{next=loadPreferences(localStorage);}catch{/* Keep defaults. */}setUiLanguage(next.language);return next;});
  const [initialized,setInitialized]=useState(false);
  const [hasActiveWell,setHasActiveWell]=useState(false);
  const [unreadableSave,setUnreadableSave]=useState(false);
  const [saveStatus,setSaveStatus]=useState('');
  const [notification,setNotification]=useState('');
  useEffect(()=>{if(!notification)return;const timer=setTimeout(()=>setNotification(''),6000);return()=>clearTimeout(timer);},[notification]);
  const enabledRef=useRef(false);
  const recoveredBackupRef=useRef(false);
  const casingPlanRef=useRef<SessionUi['casingPlan']>(undefined);
  const uiRef=useRef<SessionUi>({viewMode:'OVERVIEW',briefingOpen:true,approached:false,zoomed:false,warning:createStickingWarning()});
  uiRef.current={viewMode,briefingOpen:isBriefingOpen,approached:hasAutoApproachedRef.current,zoomed:hasAutoZoomedRef.current,
    warning:stickingWarningRef.current,casingPlan:casingPlanRef.current};
  enabledRef.current=initialized && hasActiveWell && screen==='game' && !isDemo;
  const setGraphics=useCallback((graphics:GraphicsQuality)=>{
    const next={...preferences,graphics};setPreferences(next);
    let saved=false;try{saved=savePreferences(localStorage,next);}catch{/* Storage can be blocked by the host. */}
    if(!saved)setNotification('Не удалось сохранить настройки графики. Изменение действует до выхода из игры.');
  },[preferences]);
  const changeLanguage=useCallback((language:Language)=>{
    const next={...preferences,language};setUiLanguage(language);setPreferences(next);
    let saved=false;try{saved=savePreferences(localStorage,next);}catch{/* Storage may be blocked. */}
    if(!saved)setNotification('Не удалось сохранить язык. Изменение действует до выхода из игры.');
  },[preferences]);
  const beginTransition=useCallback(()=>{
    if(transitionRef.current)return false;
    transitionRef.current=true;setBusy(true);setTimeWarp(0);
    transitionDoneRef.current=new Promise(resolve=>{transitionResolveRef.current=resolve;});
    return true;
  },[]);
  const finishTransition=useCallback((ok:boolean)=>{
    transitionResolveRef.current?.(ok);transitionResolveRef.current=null;transitionDoneRef.current=null;
    transitionRef.current=false;setBusy(false);
  },[]);
  const saveNow=useCallback(async(manual=false)=>{
    if (!enabledRef.current || !engineRef.current) return writeQueue.current.settled();
    try {
      const depth=engineRef.current.currentPoint.md.toLocaleString(numberLocale(),{minimumFractionDigits:1,maximumFractionDigits:1});
      await writeQueue.current.enqueue(encodeSession(engineRef.current,uiRef.current));
      if(manual) recoveredBackupRef.current=false;
      const message=`Скважина сохранена · ${depth} м MD`;
      setSaveStatus(recoveredBackupRef.current?`${message} · ранее восстановлена резервная копия`:message);
      if(manual)setNotification(message);
    }
    catch {setNotification('Не удалось сохранить скважину. Проверьте доступное место и повторите.');setSaveStatus('Не удалось сохранить. Проверьте доступное место и повторите.');throw new Error('Не удалось сохранить скважину');}
  },[]);

  useEffect(()=>{
    let cancelled=false;
    (async()=>{
      try {
        const restored=await loadSession();if(cancelled)return;
        if(restored.engine && restored.ui){
          engineRef.current=restored.engine;setScenario(restored.engine.projectScenario);
          setViewMode(restored.ui.viewMode);setIsBriefingOpen(restored.ui.briefingOpen);
          hasAutoApproachedRef.current=restored.ui.approached;hasAutoZoomedRef.current=restored.ui.zoomed;
          stickingWarningRef.current=restored.ui.warning;setHasActiveWell(true);
          casingPlanRef.current=restored.ui.casingPlan;
          recoveredBackupRef.current=restored.backup;
          const restoredDepth=restored.engine.currentPoint.md.toLocaleString(numberLocale(),{minimumFractionDigits:1,maximumFractionDigits:1});
          setSaveStatus(restored.backup?`Восстановлена резервная копия (${restoredDepth} м MD); последние изменения могли быть потеряны.`:'');
        }else{
          engineRef.current=null;setIsBriefingOpen(false);
          if(restored.error){setUnreadableSave(true);setSaveStatus(restored.error);}
        }
      }catch{engineRef.current=null;setIsBriefingOpen(false);setUnreadableSave(true);setSaveStatus('Не удалось прочитать сохранение. Можно начать новую скважину.');}
      setTimeWarp(0);setInitialized(true);setTick(t=>t+1);
    })();
    return()=>{cancelled=true;};
  },[]);

  useEffect(()=>{
    if(!initialized || !hasActiveWell || screen!=='game' || isDemo)return;
    const save=()=>{if(!transitionRef.current)void saveNow().catch(()=>{});};
    save();const timer=window.setInterval(save,5000);
    const hidden=()=>{if(document.hidden)save();};
    window.addEventListener('pagehide',save);document.addEventListener('visibilitychange',hidden);
    return()=>{clearInterval(timer);window.removeEventListener('pagehide',save);document.removeEventListener('visibilitychange',hidden);};
  },[initialized,hasActiveWell,screen,isDemo,saveNow]);
  useEffect(()=>window.desktopAPI?.onSessionFlush(()=>{
    const flush=transitionDoneRef.current??saveNow().then(()=>true,()=>false);
    void flush.then(ok=>window.desktopAPI?.sessionFlushed(ok),()=>window.desktopAPI?.sessionFlushed(false));
  }),[saveNow]);

  const resetOverlays=useCallback(()=>{
    setIsStoreOpen(false);setIsHelpOpen(false);setWellControlHelp(false);
    setIsTripOpen(false);setIsSummaryOpen(false);setReportSnapshot(undefined);setConfirmRestart(false);
  },[]);
  const installProject=useCallback((next:DrillingPhysicsEngine)=>{
    engineRef.current=next;setScenario(next.projectScenario);resetOverlays();
    casingPlanRef.current=undefined;
    stickingWarningRef.current=createStickingWarning();hasAutoApproachedRef.current=false;hasAutoZoomedRef.current=false;
    uiRef.current={viewMode:'OVERVIEW',briefingOpen:true,approached:false,zoomed:false,warning:stickingWarningRef.current};
    setViewMode('OVERVIEW');setIsBriefingOpen(true);
    setTimeWarp(0);setIsProjectOpen(false);setMenuDialog(null);setScreen('game');setTick(t=>t+1);
  },[resetOverlays]);

  const startProject=useCallback(async(selected:LocationScenario,options:ProjectOptions,seed?:number)=>{
    if(!beginTransition())return;
    setConfirmRestart(false);let succeeded=false;
    try {
      const next=new DrillingPhysicsEngine(selected,seed,options);
      if(isDemo){installProject(next);succeeded=true;return;}
      // Do not replace the active engine or close the selector until the new save succeeds.
      await saveNow();
      await writeQueue.current.enqueue(encodeSession(next,{viewMode:'OVERVIEW',briefingOpen:true,approached:false,zoomed:false,warning:createStickingWarning()}));
      recoveredBackupRef.current=false;setHasActiveWell(true);setUnreadableSave(false);setSaveStatus('Новая скважина сохранена');
      setNotification('');installProject(next);succeeded=true;
    }catch{
      const message='Не удалось сохранить новую скважину. Предыдущая скважина не заменена.';
      setSaveStatus(message);setNotification(message);
    }finally{finishTransition(succeeded);}
  },[installProject,isDemo,saveNow,beginTransition,finishTransition]);

  const startDemo=useCallback(()=>{
    if(!initialized||transitionRef.current||screen!=='menu')return;
    parkedWellRef.current={engine:engineRef.current,ui:{...uiRef.current},status:saveStatus,backup:recoveredBackupRef.current};
    const demo=new DrillingPhysicsEngine(DRILLING_SCENARIOS[0],918079215,{purpose:'DEVELOPMENT',profile:'J_SHAPE'});
    enabledRef.current=false;setIsDemo(true);setNotification('Пробная сессия. Основное сохранение не изменяется.');installProject(demo);
  },[initialized,screen,saveStatus,installProject]);

  const continueWell=useCallback(()=>{
    const e=engineRef.current;if(!hasActiveWell||!e||transitionRef.current)return;
    setTimeWarp(0);setScreen('game');setIsProjectOpen(false);setMenuDialog(null);
    if(e.telemetry.isCompleted){setReportSnapshot(e.captureReport());setIsSummaryOpen(true);setIsBriefingOpen(false);}
    setNotification(recoveredBackupRef.current?'Восстановлена резервная копия. Игра на паузе.':'Скважина восстановлена. Игра на паузе.');
  },[hasActiveWell]);

  const returnToMenu=useCallback(async(newProject=false)=>{
    if(!beginTransition())return;
    let succeeded=false;
    try{
      if(isDemo){
        const stored=parkedWellRef.current;
        if(stored){
          engineRef.current=stored.engine;
          if(stored.engine)setScenario(stored.engine.projectScenario);
          setViewMode(stored.ui.viewMode);setIsBriefingOpen(stored.ui.briefingOpen);
          hasAutoApproachedRef.current=stored.ui.approached;hasAutoZoomedRef.current=stored.ui.zoomed;
          stickingWarningRef.current=stored.ui.warning;casingPlanRef.current=stored.ui.casingPlan;
          uiRef.current=stored.ui;
          setSaveStatus(stored.status);recoveredBackupRef.current=stored.backup;
        }
        parkedWellRef.current=null;setIsDemo(false);
        if(!stored?.engine)setIsBriefingOpen(false);
      }else await saveNow();
      enabledRef.current=false;resetOverlays();setNotification('');setScreen('menu');setIsProjectOpen(newProject);succeeded=true;
    }catch{/* Save error remains visible; stay in the paused well and let the player retry. */}
    finally{finishTransition(succeeded);}
  },[isDemo,saveNow,resetOverlays,beginTransition,finishTransition]);
  const openProject=useCallback(()=>{void returnToMenu(true);},[returnToMenu]);
  const openMenu=useCallback(()=>{void returnToMenu();},[returnToMenu]);
  const openStore=useCallback(()=>{setTimeWarp(0);setIsStoreOpen(true);},[]);
  const hasBlockingModal=busy || confirmRestart || isProjectOpen || isBriefingOpen || isStoreOpen || isHelpOpen || isTripOpen || isSummaryOpen;

  // Main simulation loop
  useEffect(() => {
    if(screen!=='game')return;
    let lastTime = performance.now();
    let animId: number;
    let lastInstrumentUpdate = 0;

    const loop = (now: number) => {
      const deltaSec = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const engine = engineRef.current;
      if (engine && timeWarp > 0 && !hasBlockingModal) {
        // Multiplied by time acceleration warp (1x, 2x, 5x, 10x)
        const simStep = deltaSec * timeWarp;
        const startMd = engine.currentPoint.md;
        const startTvd = engine.currentPoint.tvd;
        const washoutWarning = engine.update(simStep, timeWarp > 10);
        const casingPlan = casingPlanRef.current;
        if (casingPlan && !casingPlan.reminded && engine.currentPoint.md > startMd && engine.currentPoint.md >= casingPlan.md - 5) {
          casingPlan.reminded = true;
          setNotification(engine.currentPoint.md > casingPlan.md + 1e-7
            ? `Забой уже прошёл плановую глубину спуска ${casingPlan.md} м MD.`
            : `Плановая глубина башмака ${casingPlan.md} м MD. Проверь забой во вкладке «Крепление».`);
        }
        const controlledWashout = engine.bopClosed && engine.hydraulics?.controlledCirculation;

        // Sound modulation
        const hasKick = engine.getFluidIncidents().kick;
        drillingAudio.updateDrillingAudio(
          engine.controls.rotaryRunning ? engine.controls.rpm : (engine.controls.steeringMode === 'SLIDE' ? 60 : 0),
          engine.hydraulics?.actualFlow ?? (engine.controls.pumpsRunning ? engine.controls.flowRate : 0),
          engine.telemetry.rop,
          engine.controls.wob,
          hasKick
        );

        const warning = advanceDrillingWarnings(stickingWarningRef.current, {
          risk: engine.stickingRisk, incident: engine.activeIncident, resistance: engine.telemetry.resistanceState,
          completed: engine.telemetry.isCompleted, timeWarp, controlledWashout,
        });
        stickingWarningRef.current = warning.state;
        if (warning.timeWarp !== timeWarp) setTimeWarp(warning.timeWarp);
        else if (washoutWarning) {
          setTimeWarp(10);
          setNotification('Вымыв близок к завершению. Темп снижен до 10×. Можно снова ускорить игру.');
        }

        // Auto-switch to Approach Zoom when approaching target horizon (< 100m distance)
        const dx = engine.currentPoint.east - engine.targetSpec.targetEast;
        const dy = engine.currentPoint.tvd - engine.targetSpec.targetTVD;
        const distToTgt = Math.sqrt(dx * dx + dy * dy);

        if (!controlledWashout && distToTgt < 110 && !hasAutoApproachedRef.current && !engine.firstEntryRecord.isRecorded) {
          setViewMode('APPROACH_ZOOM');
          hasAutoApproachedRef.current = true;
          if (timeWarp > 100) {
            setTimeWarp(10);
          }
        }

        // Auto-switch to Reservoir Geosteering view upon entering target reservoir
        if (!controlledWashout && (engine.currentPoint.inPayZone || engine.firstEntryRecord.isRecorded) && !hasAutoZoomedRef.current) {
          setViewMode('GEOSTEERING');
          hasAutoZoomedRef.current = true;
          drillingAudio.playChime(true);
          if (timeWarp > 10) {
            setTimeWarp(10);
          }
        }

        if (engine.core.needsAttention && timeWarp>0) setTimeWarp(0);
        const targetTvd = engine.scenario.hydraulics?.verticalTarget;
        if (targetTvd !== undefined && startTvd < targetTvd - 1e-7 && engine.currentPoint.tvd >= targetTvd - 1e-7) {
          const issue = engine.hydraulicCompletionIssue();
          if (issue) {
            setTimeWarp(0);
            setNotification(`Проектная глубина достигнута. ${issue}`);
          }
        }

        // Trigger well completion when target horizontal length is achieved or isCompleted flag set
        if (
          (engine.telemetry.isCompleted ||
            (engine.scenario.hydraulics?.verticalTarget === undefined && engine.targetSpec.purpose!=='EXPLORATION'
              && engine.financials.payZoneLength >= engine.targetSpec.targetHorizontalMD)) &&
          !isSummaryOpen
        ) {
          drillingAudio.playChime(true);
          setTimeWarp(0); // Pause time warp cleanly
          setReportSnapshot(engine.captureReport());
          setIsSummaryOpen(true); // Open well completion summary scorecard
        }
      }

      // Instruments need 10 Hz; the canvas independently reads live physics at its own frame rate.
      if (engine && timeWarp > 0 && !hasBlockingModal && now - lastInstrumentUpdate >= 100) {
        setTick((t) => (t + 1) % 100000);
        lastInstrumentUpdate = now;
      }
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      drillingAudio.silenceAll();
    };
  }, [timeWarp, scenario, isSummaryOpen, hasBlockingModal,screen]);

  // Controls update handler
  const handleUpdateControls = useCallback((newControls: Partial<DrillingControls>) => {
    if (!engineRef.current) return;
    engineRef.current.updateControls(newControls);
    setTick((t) => t + 1);
  }, []);

  // Complication mitigation actions
  const handleDismissStickingWarning = useCallback(() => {
    stickingWarningRef.current = dismissStickingWarning(stickingWarningRef.current);
    setTick(t => t + 1);
  }, []);

  const handleCloseBop = useCallback(() => {
    if (!engineRef.current) return;
    engineRef.current.closeBop();
    setTick((t) => t + 1);
  }, []);

  const handleOpenBop = useCallback(() => {
    if (!engineRef.current) return;
    if (!engineRef.current.openBop()) setNotification(engineRef.current.hydraulics
      ? 'ПВО остаётся закрытым. Причина показана во вкладке «Циркуляция».'
      : 'ПВО остаётся закрытым до стабилизации скважины.');
    setTick((t) => t + 1);
  }, []);

  const handleAddBarite = useCallback((kg: number) => {
    if (!engineRef.current) return;
    engineRef.current.addBarite(kg);
    setTick((t) => t + 1);
  }, []);

  const handleWorkString = useCallback(() => {
    if (!engineRef.current) return;
    const ok = engineRef.current.workString();
    if (ok) {
      stickingWarningRef.current = dismissStickingWarning(stickingWarningRef.current);
      drillingAudio.playChime(true);
    }
    setTick((t) => t + 1);
  }, []);

  const handleSpotOilPill = useCallback(() => {
    if (!engineRef.current) return;
    if (engineRef.current.spotOilPill()) drillingAudio.playChime(true);
    setTick((t) => t + 1);
  }, []);

  const handleTripPipe = useCallback((bha?: BhaType) => {
    if (!engineRef.current) return;
    setTimeWarp(0);
    setRequestedBha(bha ?? engineRef.current.equipment.installedBha);
    setIsTripOpen(true);
  }, []);

  const handleExecuteTrip = useCallback((options: TripOptions) => {
    const engine = engineRef.current;
    if (!engine) return;
    const pressureIssue = engine.hydraulicTripIssue();
    if (pressureIssue) { setNotification(pressureIssue); return; }
    if (engine.tripPipe(options) === false) return;
    setIsTripOpen(false);
    drillingAudio.playChime(true);
    setTick(t => t + 1);
  }, []);

  const handleEndWellEarly = useCallback(() => {
    if (!engineRef.current) return;
    engineRef.current.endWellEarly();
    setReportSnapshot(engineRef.current.captureReport());
    setTimeWarp(0);
    setIsSummaryOpen(true);
    setTick(t => t + 1);
  }, []);

  const handlePerformFishingJob = useCallback(() => {
    if (!engineRef.current) return;
    const ok = engineRef.current.performFishingJob();
    if (ok) drillingAudio.playChime(true);
    setTick((t) => t + 1);
  }, []);

  // Equipment store purchase
  const handlePurchase = useCallback((itemId: string, cost: number) => {
    const engine = engineRef.current;
    if (!engine || engine.telemetry.isCompleted) return;

    if (engine.financials.budget - engine.financials.totalCost < cost) return;

    if (!engine.recordPurchase(itemId, cost)) return;

    if (itemId === 'topDrive') {
      engine.equipment.topDrive = true;
    } else if (itemId === 'lwd') {
      engine.equipment.lwd = true;
    } else if (itemId === 'rss') {
      engine.equipment.rss = true;
    } else if (itemId === 'bitPremium') {
      engine.equipment.bitType = 'PDC_PREMIUM';
      engine.telemetry.bitWear = 0;
    } else if (itemId === 'oilBasedMud') {
      engine.equipment.mudSystem = 'OIL_BASED';
    } else if (itemId === 'barite5t') {
      engine.equipment.bariteInventoryKg += 5000;
    }

    drillingAudio.playChime(true);
    setTick((t) => t + 1);
  }, []);

  const restartWell=useCallback(()=>{
    const e=engineRef.current;if(e)void startProject(e.projectScenario,e.projectOptions,e.wellSeed);
  },[startProject]);
  const handleRestartWell=useCallback(()=>{
    if(isDemo)restartWell();else setConfirmRestart(true);
  },[isDemo,restartWell]);
  const handleNextLocation=openProject;

  // Audio mute toggle
  const handleToggleMute = useCallback(() => {
    drillingAudio.init();
    const muted = drillingAudio.toggleMute();
    setIsMuted(muted);
  }, []);

  const readScene = useCallback((): DrillingScene | null => {
    const e = engineRef.current;
    return e ? {
      installedBha: e.equipment.installedBha, coreBarrel:e.equipment.coreBarrel,activeIncident: e.activeIncident, bopClosed: e.bopClosed,
      casing: e.hydraulics?.casing, actualFlow: e.hydraulics?.actualFlow,
      scenario: e.displayScenario, trajectory: e.trajectory, currentPoint: e.currentPoint,
      controls: e.controls, telemetry: e.telemetry, targetSpec: e.targetSpec,
      getReservoirBounds: (east, tvd) => e.getReservoirBounds(east, tvd),
    } : null;
  }, []);

  const engine = engineRef.current;
  const toast=notification&&<div role="status" className="dm-toast" data-tone={notification.startsWith('Не удалось')?'error':notification.startsWith('Основное сохранение')?'warning':notification.startsWith('Скважина сохранена')?'success':'info'}><span>{tx(notification)}</span><button onClick={()=>setNotification('')} aria-label={t("Закрыть уведомление")}>×</button></div>;
  if(screen==='menu'&&guided)return <GuidedDemo quality={preferences.graphics} onChangeQuality={setGraphics}
    onExit={()=>setGuided(false)} onNew={()=>{setGuided(false);setIsProjectOpen(true);}}
    onFree={()=>{setGuided(false);startDemo();}}/>;
  if(screen==='menu')return <div className="w-screen h-screen overflow-hidden flex flex-col bg-slate-950 text-slate-100">
    <div className="flex-1 min-h-0" inert={isProjectOpen||isHelpOpen||!!menuDialog}>
      <MainMenu initialized={initialized} busy={busy} language={preferences.language} onLanguage={changeLanguage} status={saveStatus} save={hasActiveWell&&engine?{name:engine.projectScenario.name,wellNumber:engine.targetSpec.wellNumber,md:engine.currentPoint.md,completed:engine.telemetry.isCompleted,recovered:recoveredBackupRef.current}:undefined}
        onDemo={()=>setGuided(true)} onNew={()=>setIsProjectOpen(true)} onContinue={continueWell} onHelp={()=>{setWellControlHelp(false);setIsHelpOpen(true);}}
        onSettings={()=>setMenuDialog('settings')} onAbout={()=>setMenuDialog('about')}/>
    </div>
    {tx(toast)}
    {tx(isProjectOpen&&<LocationSelectModal isOpen canClose notice={saveStatus} busy={busy} unreadableSave={unreadableSave} existingWell={hasActiveWell&&engine?`${engine.projectScenario.name} · ${engine.targetSpec.wellNumber}`:undefined}
      currentLocationId={scenario.id} onClose={()=>{if(!busy)setIsProjectOpen(false);}} onSelectLocation={(selected,options)=>void startProject(selected,options)}/>)}
    {tx(isHelpOpen&&<HelpManualModal isOpen onClose={()=>setIsHelpOpen(false)} />)}
    {tx(menuDialog==='settings'&&<SettingsDialog preferences={preferences} onGraphics={setGraphics} onLanguage={changeLanguage} onClose={()=>setMenuDialog(null)}/>)}
    {tx(menuDialog==='about'&&<AboutDialog onClose={()=>setMenuDialog(null)}/>)}
  </div>;
  if (!engine) return null;

  const kpi = engine.getKpiProgress();
  const headerProps: DrillingHeaderProps = {
    location: scenario,
    onOpenMainMenu:openMenu,isDemo,busy,
    onOpenLocationModal: openProject,
    onSave:isDemo?undefined:()=>{void saveNow(true).catch(()=>{});},saveStatus:isDemo?'Пробная сессия · не сохраняется':saveStatus,
    onOpenStoreModal: openStore,
    onOpenHelpModal: () => { setTimeWarp(0); setWellControlHelp(false); setIsHelpOpen(true); },
    onOpenBriefingModal: () => { setTimeWarp(0); setIsBriefingOpen(true); },
    onOpenSummaryModal: () => { setTimeWarp(0); setReportSnapshot(engine.captureReport()); setIsSummaryOpen(true); },
    isMuted, onToggleMute: handleToggleMute, viewMode,
    onCycleViewMode: () => setViewMode(m => m === 'OVERVIEW' ? 'APPROACH_ZOOM' : m === 'APPROACH_ZOOM' ? 'GEOSTEERING' : 'OVERVIEW'),
    tvd: engine.currentPoint.tvd, md: engine.currentPoint.md,
    inclination: engine.currentPoint.inclination, sector: engine.currentPoint.sector,
    budgetRemaining: engine.financials.budget - engine.financials.totalCost, inPayZone: engine.currentPoint.inPayZone,
  };
  const consoleProps: DrillingConsoleProps = {
    scenario: engine.displayScenario, controls: engine.controls, onUpdateControls: handleUpdateControls,
    telemetry: engine.telemetry, equipment: engine.equipment, financials: engine.financials,
    hydraulics: engine.hydraulics, hydraulicsDisplay: engine.hydraulicsDisplay, wellControlStatus: engine.getWellControlStatus(),
    killPlan: engine.getKillPlan(),
    onChokeOpening: opening => { if (engine.setChokeOpening(opening)) setTick(t => t + 1); },
    onWellControlHelp: () => { setTimeWarp(0); setWellControlHelp(true); setIsHelpOpen(true); },
    fluidIncidents: engine.getFluidIncidents(), completionIssue: engine.hydraulicCompletionIssue(),
    onRefillMud: () => { if (engine.replenishDrillingMud()) setTick(t => t + 1); else setNotification('Рабочие ёмкости заполнены.'); },
    onControlledCirculation: enabled => { if (engine.setControlledCirculation(enabled)) { if (enabled && timeWarp === 0) setTimeWarp(10); setTick(t => t + 1); } },
    getCasingOperation: () => engine.getCasingOperation(),
    plannedCasingMd: casingPlanRef.current?.md,
    onPlanCasing: md => {
      const limits = engine.hydraulics && casingPlanLimits(engine.displayScenario, engine.hydraulics.casing);
      if (!limits || !Number.isInteger(md) || md < Math.max(limits.min, Math.ceil(engine.currentPoint.md - 1e-7)) ||
        md > limits.max || engine.telemetry.isCompleted) return;
      casingPlanRef.current = { md, reminded: false };
      uiRef.current.casingPlan = casingPlanRef.current;
      setTick(t => t + 1);
      void saveNow().catch(() => {});
    },
    onRunCasing: expectedMd => {
      if (timeWarp !== 0 || engine.currentPoint.md !== expectedMd || !engine.runCasing()) return false;
      casingPlanRef.current = undefined;
      uiRef.current.casingPlan = undefined;
      setTick(t => t + 1);
      setNotification('Колонна зацементирована. Установлено долото следующей секции.');
      return true;
    },
    trajectory: engine.trajectory, currentPoint: engine.currentPoint, timeWarp, onSetTimeWarp: setTimeWarp,
    activeIncident: engine.activeIncident as IncidentType, incidentSeverity: engine.incidentSeverity,
    bopClosed: engine.bopClosed, stickingRisk: engine.stickingRisk,
    stickingWarningOpen: stickingWarningRef.current.open, onDismissStickingWarning: handleDismissStickingWarning,
    currentLayer: engine.getOperationalLayer(engine.currentPoint.tvd, engine.currentPoint.east),
    kpiProgress: kpi, targetSpec: engine.targetSpec, core:engine.core,
    onStartCoreRun:capacity=>{if(engine.startCoreRun(capacity)){setTimeWarp(10);setTick(t=>t+1);}},
    onRetrieveCore:()=>{if(engine.retrieveCoreRun()){setTimeWarp(0);if(engine.telemetry.isCompleted){setReportSnapshot(engine.captureReport());setIsSummaryOpen(true);}setTick(t=>t+1);}},
    onAcknowledgeCore:()=>{engine.core.needsAttention=false;setTick(t=>t+1);},
    onCloseBop: handleCloseBop, onOpenBop: handleOpenBop, onAddBarite: handleAddBarite,
    onWorkString: handleWorkString, onSpotOilPill: handleSpotOilPill, onTripPipe: handleTripPipe,
    onPerformFishingJob: handlePerformFishingJob, onOpenStore: openStore,
  };
  return (
    <div
      onClick={() => drillingAudio.init()}
      className="w-screen h-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden font-sans select-none"
    >
      <div className="contents" inert={hasBlockingModal}>
        <ModernDrillingLayout console={consoleProps} header={headerProps}>
          {options => <DrillingCanvas2D {...options}
            readScene={readScene} paused={timeWarp === 0 || hasBlockingModal || engine.telemetry.isCompleted}
            viewMode={viewMode} onChangeViewMode={setViewMode} quality={preferences.graphics} onChangeQuality={setGraphics}/>}
        </ModernDrillingLayout>
      </div>

      {tx(toast)}
      {/* 3. Interactive Modals */}
      {tx(isTripOpen && <TripPipeModal
        installedBha={engine.equipment.installedBha}
        requestedBha={requestedBha}
        bentSubAngle={engine.controls.bentSubAngle}
        rssOwned={engine.equipment.rss}
        exploration={engine.targetSpec.purpose==='EXPLORATION'} coreInstalled={!!engine.equipment.coreBarrel}
        canTrip={!engine.core.run && !engine.telemetry.isCompleted && engine.activeIncident === 'NONE' && !engine.bopClosed}
        estimate={options => engine.getTripEstimate(options)}
        onSubmit={handleExecuteTrip}
        onClose={() => setIsTripOpen(false)}
      />)}
      <GeologicalBriefingModal
        isOpen={isBriefingOpen}
        onClose={() => setIsBriefingOpen(false)}
        scenario={engine.displayScenario}
        targetSpec={engine.targetSpec}
      />

      <EquipmentStoreModal
        isOpen={isStoreOpen}
        onClose={() => setIsStoreOpen(false)}
        equipment={engine.equipment}
        financials={engine.financials}
        onPurchase={handlePurchase}
      />

      <HelpManualModal
        isOpen={isHelpOpen}
        wellControl={wellControlHelp}
        hydraulicTraining={!!engine.hydraulics}
        onClose={() => setIsHelpOpen(false)}
      />

      <WellSummaryModal
        isOpen={isSummaryOpen}
        onClose={() => setIsSummaryOpen(false)}
        report={reportSnapshot}
        onEndEarly={handleEndWellEarly}
        onRestart={handleRestartWell}
        onNextLocation={handleNextLocation}
        onMainMenu={openMenu}
        busy={busy}
      />

      {tx(confirmRestart&&<ReplaceWellDialog title={t("Повторить задание?")} wellName={`${engine.projectScenario.name} · ${engine.targetSpec.wellNumber}`} onClose={()=>setConfirmRestart(false)} onConfirm={restartWell} busy={busy}/>)}
    </div>
  );
}
