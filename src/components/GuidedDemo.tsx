import { t, tx, numberLocale } from "../i18n/index.ts";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Pause, Play, RotateCcw, X } from 'lucide-react';
import { GuidedRun } from '../simulation/guidedDemo';
import type { DrillingPhysicsEngine } from '../simulation/physicsEngine';
import { MenuDialog } from './MainMenu';
import { TourOverlay } from './TourOverlay';
import { DrillingCanvas2D } from './DrillingCanvas2D';
import ModernDrillingLayout from './drilling/ModernDrillingLayout';
import type { ConsoleTutorial } from './drilling/ModernDrillingLayout';
import type { DrillingConsoleProps, DrillingHeaderProps } from './drilling/drillingProps';
import { WellSummaryModal } from './WellSummaryModal';
import type { GraphicsQuality } from './drilling/drillingAnimation';
import type { DrillingControls, TimeWarp, ViewMode } from '../types/drilling';
import '../styles/guided-demo.css';

interface Props {
  onExit:()=>void; onFree:()=>void; onNew:()=>void;
  quality:GraphicsQuality; onChangeQuality:(quality:GraphicsQuality)=>void;
}
type Step='welcome'|'scene'|'metrics'|'rock'|'regulators'|'steering'|'time'|'nav'|'preparing-info'|'preparing'|
  'wob'|'speed-boundary'|'drilling-boundary'|'boundary-done'|'transit-info'|'transit'|'direction'|'angle'|
  'speed-turn'|'drilling-turn'|'turn-done'|'landing-info'|'landing'|'kick'|'loss'|'pay-angle'|'speed-finish'|
  'drilling-finish'|'score'|'error';
const fmt=(value:number,digits=1)=>value.toLocaleString(numberLocale(),{minimumFractionDigits:digits,maximumFractionDigits:digits});
const noop=()=>{};
const introSteps=['scene','metrics','rock','regulators','steering','time','nav'] as const;
const nextIntro: Record<typeof introSteps[number],Step>={scene:'metrics',metrics:'rock',rock:'regulators',regulators:'steering',steering:'time',time:'nav',nav:'preparing-info'};
// The 5k selection is played at 40% of its usual presentation speed. Longer
// automatic intervals have their own bounded clock, rather than a CPU-speed loop.
const manualRate=5000/2.5;
const movingSteps: Partial<Record<Step,{next:Step;auto:boolean;rate:number}>>={
  preparing:{next:'wob',auto:true,rate:5000},'drilling-boundary':{next:'boundary-done',auto:false,rate:manualRate/3},
  transit:{next:'direction',auto:true,rate:10000},'drilling-turn':{next:'turn-done',auto:false,rate:manualRate},
  landing:{next:'kick',auto:true,rate:10000},'drilling-finish':{next:'score',auto:false,rate:manualRate}
};
type Instruction={chapter:number;focus:string;title:string;body:string;allow?:ConsoleTutorial['allow'];valid?:boolean};

export function GuidedDemo(props:Props) {
  const [attempt,setAttempt]=useState(0);
  return <Tour key={attempt} {...props} replay={()=>setAttempt(v=>v+1)}/>;
}

function Tour({onExit,onFree,onNew,quality,replay}:Props&{replay:()=>void}){
  const [run]=useState(()=>new GuidedRun());
  const [step,setStep]=useState<Step>('welcome');
  const [view,setView]=useState<ViewMode>('OVERVIEW');
  const [preview,setPreview]=useState<DrillingPhysicsEngine>();
  const [report,setReport]=useState<ReturnType<DrillingPhysicsEngine['captureReport']>>();
  const [fast,setFast]=useState(false);
  const [paused,setPaused]=useState(false);
  const host=useRef<HTMLDivElement>(null);
  const [,refresh]=React.useReducer((v:number)=>v+1,0);
  const moving=movingSteps[step];
  const e=preview??run.well;
  const c=e.controls;
  const enter=useCallback((next:Step)=>{
    try{
      setPaused(false);setFast(false);setPreview(undefined);
      if(next==='drilling-boundary')run.begin('boundary');
      if(next==='transit')run.begin('toTurn');
      if(next==='drilling-turn')run.begin('turn');
      if(next==='landing')run.begin('hold');
      if(next==='kick'||next==='loss'){
        setPreview(run.incidentPreview(next==='kick'?'KICK':'MUD_LOSS'));
        setView('GEOSTEERING');
      }
      if(next==='pay-angle')setView('GEOSTEERING');
      if(next==='drilling-finish')run.begin('finish');
      if(next==='score')setReport(run.well.captureReport());
      setStep(next);
    }catch(err){console.error('Demo checkpoint failed',err);setStep('error');}
  },[run]);

  useEffect(()=>{
    if(!moving||paused)return;
    let id=0,last=performance.now(),lastPaint=0,credit=0;
    function frame(now:number){
      if(document.hidden){last=now;id=requestAnimationFrame(frame);return;}
      credit+=Math.min(150,now-last)*moving!.rate/1000;last=now;
      const until=performance.now()+8;
      try{
        while(run.phase&&(fast||credit>=run.stepSeconds)&&performance.now()<until){
          credit-=run.stepSeconds;run.tick();
        }
        if(!run.phase){enter(moving!.next);refresh();return;}
        if(now-lastPaint>95){lastPaint=now;refresh();}
        id=requestAnimationFrame(frame);
      }catch(err){console.error('Demo simulation failed',err);setStep('error');}
    }
    id=requestAnimationFrame(frame);
    return()=>cancelAnimationFrame(id);
  },[moving,fast,paused,run,enter]);
  useEffect(()=>{
    const hide=()=>{if(document.hidden&&moving)setPaused(true);};
    document.addEventListener('visibilitychange',hide);return()=>document.removeEventListener('visibilitychange',hide);
  },[moving]);

  const readScene=useCallback(()=>({
    installedBha:e.equipment.installedBha,activeIncident:e.activeIncident,bopClosed:e.bopClosed,
    scenario:e.displayScenario,trajectory:e.trajectory,currentPoint:e.currentPoint,controls:e.controls,
    telemetry:e.telemetry,targetSpec:e.targetSpec,guided:true,
    getReservoirBounds:(east:number,tvd?:number)=>e.getReservoirBounds(east,tvd),
  }),[e]);
  // Inert regions suppress pointer and keyboard navigation. These guards additionally
  // restrict changes at the engine boundary even if an event is dispatched directly.
  const update=(changes:Partial<DrillingControls>)=>{
    if(step==='wob'&&typeof changes.wob==='number'&&Number.isFinite(changes.wob))
      e.updateControls({wob:Math.max(0,Math.min(30,changes.wob))});
    else if(step==='direction'&&(changes.deflectorDirection==='LEFT_WEST'||changes.deflectorDirection==='RIGHT_EAST')){
      e.updateControls({deflectorDirection:changes.deflectorDirection});
      if(changes.deflectorDirection==='RIGHT_EAST')enter('angle');
    }
    else if((step==='angle'||step==='pay-angle'||step==='speed-finish'||step==='drilling-finish')&&typeof changes.rssTargetInc==='number'&&Number.isFinite(changes.rssTargetInc))
      e.updateControls({rssTargetInc:Math.max(0,Math.min(110,changes.rssTargetInc))});
    refresh();
  };
  const warp=(value:TimeWarp)=>{
    if(value!==5000)return;
    if(step==='speed-boundary')enter('drilling-boundary');
    if(step==='speed-turn')enter('drilling-turn');
    if(step==='speed-finish')enter('drilling-finish');
  };
  const proceed=(automatic=false)=>{
    if(moving){setPaused(false);setFast(true);return;}
    if(step in nextIntro){enter(nextIntro[step as typeof introSteps[number]]);return;}
    switch(step){
      case 'preparing-info':enter('preparing');break;
      case 'wob':if(automatic)e.updateControls({wob:12});enter('speed-boundary');break;
      case 'speed-boundary':enter('drilling-boundary');break;
      case 'boundary-done':enter('transit-info');break;
      case 'transit-info':enter('transit');break;
      case 'direction':if(automatic)e.updateControls({deflectorDirection:'RIGHT_EAST'});enter('angle');break;
      case 'angle':if(automatic)e.updateControls({rssTargetInc:60});enter('speed-turn');break;
      case 'speed-turn':enter('drilling-turn');break;
      case 'turn-done':enter('landing-info');break;
      case 'landing-info':enter('landing');break;
      case 'kick':enter('loss');break;
      case 'loss':enter('pay-angle');break;
      case 'pay-angle':if(automatic)e.updateControls({rssTargetInc:90});enter('speed-finish');break;
      case 'speed-finish':enter('drilling-finish');break;
      case 'score':setReport(run.well.captureReport());break;
    }
  };

  const instructions:Record<Step,Instruction>={
    welcome:{chapter:1,focus:'',title:t("Знакомство с игрой"),body:''},
    scene:{chapter:1,focus:'scene',title:t("Геологический разрез"),body:t("Здесь видны пласты, положение долота и путь скважины. Жёлтая цель показывает место входа в газовый пласт. Справа глубина, снизу смещение от устья.")},
    metrics:{chapter:1,focus:'metrics',title:t("Показатели бурения"),body:t("Здесь показаны скорость проходки, осевая нагрузка на долото, давление и крутящий момент. По этим показаниям оценивайте, как скважина реагирует на ваши команды.")},
    rock:{chapter:1,focus:'rock',title:t("Режим для породы"),body:t("В этом блоке указаны порода на забое и рекомендуемые диапазоны осевой нагрузки на долото (WOB), частоты вращения бурильной колонны (RPM) и расхода раствора. Они меняются по мере углубления.")},
    regulators:{chapter:1,focus:'regulators',title:t("Управление бурением"),body:t("Здесь задаются осевая нагрузка на долото (WOB), частота вращения бурильной колонны (RPM) и расход бурового раствора. Эти параметры влияют на скорость и стоимость строительства.")},
    steering:{chapter:1,focus:'steering',title:t("Управление траекторией"),body:t("Здесь можно выбрать режим, сторону поворота и целевой угол. Угол 0° — вертикаль, 90° — горизонталь.")},
    time:{chapter:1,focus:'time',title:t("Темп игры"),body:t("Время можно остановить и ускорить. Скорость 5k× позволяет быстро проходить большие интервалы.")},
    nav:{chapter:1,focus:'nav',title:t("Задание, справка и отчёт"),body:t("В задании — данные скважины и геологии, в справке — объяснения и тренажёр управления скважиной. В отчёте — проходка, расходы и оценка.")},
    'preparing-info':{chapter:2,focus:'scene',title:t("Начнём с вертикального участка"),body:t("Сейчас игра автоматически пробурит от текущей глубины до 280 м. Следите за движением долота: там мы остановимся, чтобы вы выбрали нагрузку.")},
    preparing:{chapter:2,focus:'tvd',title:t("Бурение до 280 м"),body:t("Игра проходит вертикальный участок. Следите за глубиной.")},
    wob:{chapter:2,focus:'wob',title:t("Задайте осевую нагрузку на долото"),body:t("Задайте осевую нагрузку на долото от 5 до 15 т. Для этой породы рекомендуется 10–15 т. Подтвердите выбранное значение."),allow:'wob',valid:c.wob>=5&&c.wob<=15},
    'speed-boundary':{chapter:2,focus:'speed',title:t("Запустите бурение"),body:t("Нажмите 5k× в блоке «Темп игры». Пройдём от 280 до 320 м через границу двух пород."),allow:'speed'},
    'drilling-boundary':{chapter:2,focus:'rop',title:t("Следите за скоростью проходки"),body:e.currentPoint.tvd<300?t("МСП (ROP) сейчас ")+fmt(e.telemetry.rop)+t(" м/ч. Сравните показания после перехода глубины 300 м."):t("До смены породы: {0} м/ч. Сейчас: {1} м/ч при неизменной заданной нагрузке.", fmt(run.beforeSpeed), fmt(e.telemetry.rop))},
    'boundary-done':{chapter:2,focus:'rop',title:t("Порода изменилась"),body:t("Скорость при выбранной нагрузке снизилась с {0} до {1} м/ч. Скорость зависит от свойств породы.", fmt(run.beforeSpeed), fmt(run.afterSpeed))},
    'transit-info':{chapter:3,focus:'scene',title:t("Подойдём к точке начала набора зенитного угла"),body:t("Далее игра автоматически подберёт нагрузку и пройдёт вертикальный участок до точки начала набора зенитного угла. Затем вы зададите направление поворота.")},
    transit:{chapter:3,focus:'tvd',title:t("Подход к точке начала набора зенитного угла"),body:t("Игра проходит оставшийся вертикальный участок. Следите за глубиной и долотом.")},
    direction:{chapter:3,focus:'direction',title:t("Выберите направление"),body:t("Цель находится в {0} м к востоку от устья. Выберите «Восток →».", fmt(e.targetSpec.targetEast,0)),allow:'direction',valid:c.deflectorDirection==='RIGHT_EAST'},
    angle:{chapter:3,focus:'angle',title:t("Задайте целевой угол"),body:t("Установлена компоновка с роторной управляемой системой (РУС). Она автоматически набирает и удерживает заданный угол. В самостоятельной игре можно использовать более дешёвый, но сложный в управлении винтовой забойный двигатель (ВЗД). Задайте 60°."),allow:'angle',valid:c.rssTargetInc===60},
    'speed-turn':{chapter:3,focus:'speed',title:t("Начните поворот"),body:t("Нажмите 5k×. Игра остановится при достижении угла около 52°."),allow:'speed'},
    'drilling-turn':{chapter:3,focus:'inclination',title:t("Набор угла"),body:t("Следите за текущим зенитным углом, искривлением ствола и пунктиром прогноза траектории.")},
    'turn-done':{chapter:3,focus:'scene',title:t("Поворот выполнен"),body:t("Ствол отклонился к цели. Теперь глубина вдоль ствола (MD) больше вертикальной глубины (TVD).")},
    'landing-info':{chapter:4,focus:'scene',title:t("Войдём в газовый пласт"),body:t("Сейчас игра продолжит поворот, утяжелит раствор и проведёт большую часть горизонтального участка. Следите за приближением к цели и входом в пласт.")},
    landing:{chapter:4,focus:e.firstEntryRecord.isRecorded?'pay-progress':'inclination',title:t("Автоматический вход в пласт"),body:t("Игра продолжает поворот, подбирает плотность и проходит вдоль газонасыщенного пласта.")},
    kick:{chapter:4,focus:'diagnostics',title:t("Пример осложнения — приток пластового флюида"),body:t("На копии скважины плотность снижена до {0} г/см³. Из пласта поступил газ, расход на выходе вырос до {1}%. Прочитайте информацию об осложнении справа.", fmt(c.mudDensity,2), fmt(e.telemetry.flowOutPercent,0))},
    loss:{chapter:4,focus:'diagnostics',title:t("Пример осложнения — поглощение"),body:t("На копии плотность повышена до {0} г/см³. Часть раствора уходит в породу: расход на выходе {1}%. Дальше возвращаемся к исходной плотности {2} г/см³.", fmt(c.mudDensity,2), fmt(e.telemetry.flowOutPercent,0), fmt(run.well.controls.mudDensity,2))},
    'pay-angle':{chapter:5,focus:'angle',title:t("Удержите скважину в газовом пласте"),body:t("Осталось пробурить {0} м. Выберите любой целевой угол РУС. 90° — горизонтально. Угол можно изменять и во время проходки. Следите за прогнозом траектории.", fmt(e.targetSpec.targetHorizontalMD-run.startLength,0)),allow:'angle'},
    'speed-finish':{chapter:5,focus:'speed',title:t("Завершите проходку"),body:t("Нажмите 5k×. Угол останется доступен. Итоговая оценка зависит от того, сколько метров ствола останется в пласте."),allow:'speed-angle'},
    'drilling-finish':{chapter:5,focus:'angle',title:t("Последний участок"),body:t("Осталось пробурить {0} м. Меняйте целевой угол.", fmt(Math.max(0,e.targetSpec.targetHorizontalMD-e.totalDrilledAfterFirstEntry),0)),allow:'angle'},
    score:{chapter:6,focus:'nav',title:t("Результат · {0} / 100 баллов", e.getKpiProgress().overallScore),body:t("Проходка в газонасыщенной части пласта: {0} из {1} м. В отчёте есть профиль, расходы и причины оценки.", fmt(e.effectivePayLength), e.targetSpec.targetHorizontalMD)},
    error:{chapter:0,focus:'',title:t("Не удалось завершить расчёт"),body:t("Попробуйте перезапустить демонстрацию. Основное сохранение не изменено.")}
  };
  const info=instructions[step];
  const incidentStep=step==='kick'||step==='loss';
  const sceneCard=!!moving||incidentStep||step==='pay-angle'||step==='speed-finish'||step==='boundary-done';
  const extraFocus=incidentStep?'live':step==='drilling-finish'?'pay-progress':step==='speed-finish'?'angle':undefined;
  const timeWarp:TimeWarp=moving&&!paused?5000:0;
  const banner=<>
    <div className="tour-banner-copy" aria-live="polite"><small>{tx(moving?t("ДЕМО"):t("ДЕМОНСТРАЦИЯ"))} · {tx(info.chapter||'—')} / 6 {tx(moving?t("· Замедлено"):t("· Без сохранения"))}</small>
      <h2>{tx(info.title)}</h2><p>{tx(info.body)}</p></div>
    <div className="tour-banner-actions">
      {tx(moving?<>{tx(!moving.auto&&step!=='drilling-finish'&&<progress aria-label={t("Прохождение участка")} value={Math.max(0,Math.min(1,run.progress))} max={1}/>)}
        <button onClick={()=>setPaused(v=>!v)}>{tx(paused?<Play size={14}/>:<Pause size={14}/>)} {tx(paused?t("Продолжить"):t("Пауза"))}</button>
        <button className="tour-skip" onClick={()=>proceed(true)} disabled={fast}>{t("Пропустить ожидание")}</button></>:
        step==='error'?<button className="tour-primary" onClick={replay}>{t("Начать заново")}</button>:
        step==='welcome'?null:<>{tx(info.allow!=='speed'&&info.allow!=='speed-angle'&&info.allow!=='direction'&&<button className="tour-primary" disabled={info.valid===false} onClick={()=>proceed()}>{tx(step==='score'?t("Открыть отчёт"):t("Продолжить"))} <ArrowRight size={15}/></button>)}
          {tx(info.allow&&<button className="tour-skip" onClick={()=>proceed(true)}>{t("Выполнить автоматически")}</button>)}{tx(step==='score'&&<button onClick={replay}><RotateCcw size={14}/>{t(" Повторить")}</button>)}</>)}
    </div>
    <div className="tour-secondary-actions"><button className="tour-free" onClick={onFree}>{t("Свободная проба")}</button><button className="tour-exit" onClick={onExit} aria-label={t("Главное меню")}><X size={14}/> {tx(moving?t("В меню"):t("Главное меню"))}</button></div>
  </>;
  const p:DrillingConsoleProps={
    scenario:e.displayScenario,controls:c,onUpdateControls:update,telemetry:e.telemetry,equipment:e.equipment,financials:e.financials,
    hydraulics:e.hydraulics,hydraulicsDisplay:e.hydraulicsDisplay,wellControlStatus:e.getWellControlStatus(),
    fluidIncidents:e.getFluidIncidents(),trajectory:e.trajectory,currentPoint:e.currentPoint,timeWarp,onSetTimeWarp:warp,
    activeIncident:e.activeIncident,incidentSeverity:e.incidentSeverity,bopClosed:e.bopClosed,stickingRisk:e.stickingRisk,
    stickingWarningOpen:false,onDismissStickingWarning:noop,currentLayer:e.getOperationalLayer(e.currentPoint.tvd,e.currentPoint.east),
    kpiProgress:e.getKpiProgress(),targetSpec:e.targetSpec,onCloseBop:noop,onOpenBop:noop,onAddBarite:noop,onWorkString:noop,
    onSpotOilPill:noop,onTripPipe:noop,onOpenStore:noop,
  };
  const header:DrillingHeaderProps={
    onOpenMainMenu:onExit,isDemo:true,busy:false,location:e.projectScenario,onOpenLocationModal:onNew,onOpenStoreModal:noop,
    onOpenHelpModal:noop,onOpenBriefingModal:noop,onOpenSummaryModal:noop,isMuted:true,onToggleMute:noop,viewMode:view,
    onCycleViewMode:noop,tvd:e.currentPoint.tvd,md:e.currentPoint.md,inclination:e.currentPoint.inclination,sector:e.currentPoint.sector,
    budgetRemaining:e.financials.budget-e.financials.totalCost,inPayZone:e.currentPoint.inPayZone,saveStatus:t("Демонстрация · без сохранения")
  };
  return <main className="tour" data-step={step} data-running={!!moving&&!paused}>
    <div ref={host} className="tour-console-host" inert={step==='welcome'||!!report}>
      <ModernDrillingLayout console={p} header={header} tutorial={{focus:info.focus,allow:info.allow??'none',diagnostic:step==='kick'||step==='loss',automatic:!!moving?.auto}}>
        {options=><DrillingCanvas2D {...options} readScene={readScene} paused={!moving||paused} viewMode={view} onChangeViewMode={noop} quality={quality} onChangeQuality={noop}/>}
      </ModernDrillingLayout>
      {tx(step!=='welcome'&&!report&&<TourOverlay host={host} focus={info.focus} extraFocus={extraFocus} scenePlacement={sceneCard?(view==='GEOSTEERING'?'geosteering':'overview'):undefined} step={step} dim={!moving}>{tx(banner)}</TourOverlay>)}
    </div>
    {tx(step==='welcome'&&<MenuDialog title={t("Быстрая демонстрация")} onClose={onExit}>
      <div className="dm-menu-dialog-body tour-welcome">
        <p>{t("В этом сценарии вы познакомитесь с основными элементами управления и при помощи подсказок поучаствуете в процессе бурения.")}</p>
        <p>{t("Ваша цель — построить скважину и провести её вдоль газового пласта. Вы будете управлять ключевыми участками, а остальную проходку игра выполнит автоматически.")}</p>
        <p>{t("Активный элемент останется светлым и будет выделен зелёным контуром. При проходке пульт снова станет полностью видимым. Демонстрацию можно прервать в любой момент, основная игра не изменится.")}</p>
      </div><footer className="dm-modal-footer"><button className="dm-secondary" onClick={onFree}>{t("Свободная проба")}</button><button className="dm-primary" onClick={()=>enter('scene')}>{t("Продолжить")}</button></footer>
    </MenuDialog>)}
    {tx(report&&<WellSummaryModal isOpen report={report} guided onClose={()=>setReport(undefined)} onEndEarly={noop} onRestart={replay} onNextLocation={onNew} onMainMenu={onExit}/>)}
  </main>;
}
