import { t as tr, tx, numberLocale } from "../../i18n/index.ts";
import {CorePanel} from './CorePanel';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { DrillingConsoleProps } from './drillingProps';
import type { DrillingHeaderProps } from './drillingProps';
import type { TimeWarp } from '../../types/drilling';
import { UI_SETTINGS, MODERN_UI_VARIABLES } from '../../config/ui';
import { STRING_DATA } from '../../simulation/drillString';
import { CONTROLLED_CIRCULATION_FLOW_LIMIT } from '../../simulation/wellHydraulics';
import { getPayProgress, getMudWindow, getSteeringEquipment } from './uiModel';
import '../../styles/bha-indicator.css';
import { getDiagnosticStatus, ModernDiagnostics } from './ModernDiagnostics';
import { RockInfoButton } from './RockInfoModal';
import { bopIssue, CirculationPanel, DensityControl } from './CirculationPanel';
import { CasingPanel } from './CasingPanel';
import { CasingPressurePlanner } from './CasingPressurePlanner';
import { casingPlanLimits } from '../../simulation/casingPlanning';
import type { DrillingCanvas2DProps } from '../DrillingCanvas2D';
import { getRockInformation } from '../../simulation/rockInformation';
import { PRESSURE_CONFIDENCE_LABELS } from '../../simulation/pressureModel';
import '../../styles/pressure-prognosis.css';
import '../../styles/modern-ui.css';
import '../../styles/console-polish.css';
import { BrandMark } from '../MainMenu';

export interface ConsoleTutorial {
  focus: string;
  allow: "none"|"wob"|"speed"|"direction"|"angle"|"speed-angle";
  diagnostic?: boolean;
  automatic?: boolean;
}
interface Props {
  tutorial?: ConsoleTutorial;
  console: DrillingConsoleProps;
  header: DrillingHeaderProps;
  children: (options: Pick<DrillingCanvas2DProps, 'expanded' | 'onToggleExpand' | 'showOpenHole' | 'plannedShoeMd'>) => ReactNode;
}
const panelLabels = { indicators: 'Показатели', circulation: 'Циркуляция', casing: 'Крепление' };
const format = (n: number, digits = 1) => n.toLocaleString(numberLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

function ModernHeader({ p, locked }: { p: DrillingHeaderProps; locked?: boolean }) {
  return <header className="drill-header" inert={locked}>
    <button className="drill-brand" onClick={p.onOpenMainMenu} disabled={p.busy} title={tr("Вернуться в главное меню")} aria-label={tr("Главное меню")}><BrandMark className="drill-brand-mark"/><div><b>{tx(p.isDemo?tr("Пробная сессия"):tr("Маэстро бурения"))}</b><small>{tx(p.location.name)}</small></div><span className="drill-brand-arrow" aria-hidden="true">⌄</span></button>
    <div className="drill-depths" data-tour-target="depths"><span title={tr("Глубина по стволу")}>MD <b>{tx(format(p.md))}{tr(" м")}</b></span><span data-tour-target="tvd" title={tr("Глубина по вертикали")}>TVD <b>{tx(format(p.tvd))}{tr(" м")}</b></span><span data-tour-target="inclination" title={tr("Зенитный угол и направление")}>{tr("Зенитный угол ")}<b>{tx(format(p.inclination))}° {tx(p.sector === 'WEST' ? tr("З") : p.sector === 'VERTICAL' ? '' : tr("В"))}</b></span></div>
    <div className={`drill-budget ${p.budgetRemaining < 0 ? 'is-negative' : ''}`}><span>{tr("Бюджет")}</span><b>${tx(Math.round(p.budgetRemaining).toLocaleString('en-US'))}</b></div>
    <nav aria-label={tr("Меню игры")} data-tour-target="nav"><button onClick={p.onOpenBriefingModal} data-tooltip={tr("План-программа скважины")}>{tr("Задание")}</button><button onClick={p.onOpenSummaryModal} data-tooltip={tr("Текущий отчёт и оценка")}>{tr("Отчёт")}</button><button disabled={!p.onSave||p.busy} onClick={p.onSave} data-tooltip={tx(p.saveStatus || tr("Сохранить текущую скважину"))}>{tx(p.isDemo?tr("Не сохраняется"):tr("Сохранить"))}</button><button onClick={p.onOpenHelpModal} data-tooltip={tr("Инженерный справочник")}>{tr("Справка")}</button><button onClick={p.onOpenStoreModal} aria-label={tr("Оборудование для покупки")} data-tooltip={tr("Магазин оборудования")}>{tr("Оборудование")}</button><details className="drill-extra-menu"><summary aria-label={tr("Дополнительные действия")} title={tr("Дополнительные действия")}>⋯</summary><div><button onClick={p.onOpenMainMenu}>{tr("Главное меню")}</button><button onClick={p.onOpenLocationModal}>{tr("Новая скважина")}</button><button disabled={!p.onSave||p.busy} onClick={p.onSave}>{tr("Сохранить скважину")}</button><small role="status">{tx(p.saveStatus)}</small></div></details></nav>
  </header>;
}

export default function ModernDrillingLayout({ console: p, header, children, tutorial }: Props) {
  const { controls: c, telemetry: t, equipment: e } = p;
  const layer = p.currentLayer ?? p.scenario.layers[0];
  const progress = getPayProgress(p.kpiProgress, p.targetSpec, p.scenario.targetHorizontalMD);
  const mudWindow = getMudWindow(layer);
  const rock = getRockInformation(layer);
  const status = getDiagnosticStatus(p);
  const exploration=p.targetSpec?.purpose==='EXPLORATION';
  const verticalTarget = p.scenario.hydraulics?.verticalTarget;
  const well = p.hydraulics;
  const [selectedPanel, setPanel] = useState<keyof typeof panelLabels>('indicators');
  const [expanded, setExpanded] = useState(false);
  const [preparedMd, setPreparedMd] = useState<number | null>(null);
  const [draftShoeMd, setDraftShoeMd] = useState<number>();
  const panel = well ? selectedPanel : 'indicators';
  const planLimits = well && casingPlanLimits(p.scenario, well.casing);
  const showPlanner = panel === 'casing' && !!planLimits && draftShoeMd !== undefined;
  const fullOverview = !showPlanner && expanded && header.viewMode === 'OVERVIEW';
  const operation = panel === 'casing' ? p.getCasingOperation?.() : undefined;
  const prepared = !!operation && p.timeWarp === 0 && preparedMd === p.currentPoint.md;
  const drillWarning = ['weight', 'buckling', 'spp', 'sticking-risk', 'flow'].includes(status.kind);
  useEffect(() => { setPanel('indicators'); setExpanded(false); setPreparedMd(null); setDraftShoeMd(undefined); }, [p.targetSpec]);
  useEffect(() => { if (preparedMd !== null && (p.timeWarp !== 0 || preparedMd !== p.currentPoint.md)) setPreparedMd(null); },
    [p.timeWarp, p.currentPoint.md, preparedMd]);
  const [coreOpen,setCoreOpen]=useState(false);
  useEffect(()=>setCoreOpen(!!p.core?.needsAttention),[p.targetSpec]);
  useEffect(()=>{if(p.core?.needsAttention)setCoreOpen(true);},[p.core?.needsAttention,p.core?.phase]);
  const [userDiagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const diagnosticsOpen=tutorial?!!tutorial.diagnostic:userDiagnosticsOpen;
  const locked=!!tutorial;
  const allow=tutorial?.allow;
  const allowSpeed=allow==="speed"||allow==="speed-angle";
  const allowAngle=allow==="angle"||allow==="speed-angle";
  const layoutRef=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if(!tutorial)return;
    const el=layoutRef.current?.querySelector<HTMLElement>(`[data-tour-target="${tutorial.focus}"]`);
    if(el?.closest(".drill-sidebar-body"))el.scrollIntoView({block:"nearest",inline:"nearest"});
  },[tutorial?.focus,diagnosticsOpen]);
  const sidebarBody = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (sidebarBody.current) sidebarBody.current.scrollTop = 0;
  }, [panel, diagnosticsOpen]);
  const closeDiagnostics = useCallback(() => {
    setDiagnosticsOpen(false);
    p.onDismissStickingWarning();
  }, [p.onDismissStickingWarning]);
  const openDiagnostics = useCallback(() => { setExpanded(false); setDiagnosticsOpen(true); }, []);
  useEffect(() => { if (!tutorial && status.critical) openDiagnostics(); }, [status.kind, status.critical, openDiagnostics]);
  useEffect(() => { if (!tutorial && p.stickingWarningOpen) openDiagnostics(); }, [p.stickingWarningOpen, openDiagnostics]);
  useEffect(() => {
    if (!diagnosticsOpen || tutorial) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') closeDiagnostics(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [diagnosticsOpen, closeDiagnostics]);
  const off = t.isCompleted;
  const slide = c.steeringMode === 'SLIDE';
  const limit = slide ? STRING_DATA.motorMaxTorque : t.maxTorqueLimit;
  const mode = (value: 'ROTARY' | 'SLIDE' | 'RSS') => {
    if (verticalTarget !== undefined && value !== 'ROTARY') return;
    if (e.coreBarrel && value!=='ROTARY') { p.onTripPipe();return; }
    if (value === 'SLIDE' && e.installedBha !== 'MOTOR') p.onTripPipe('MOTOR');
    else if (value === 'RSS' && !e.rss) p.onOpenStore();
    else if (value === 'RSS' && e.installedBha !== 'RSS') p.onTripPipe('RSS');
    else p.onUpdateControls({ steeringMode: value });
  };
  return <div ref={layoutRef} className="drill-ui-modern" data-interface="modern" data-tutorial={locked||undefined} data-tour-focus={tutorial?.focus} style={MODERN_UI_VARIABLES as CSSProperties}>
    <ModernHeader p={header} locked={locked}/>
    <main className={`drill-stage ${fullOverview ? 'is-expanded' : ''} ${showPlanner ? 'is-casing-planning' : ''}`}>
      <div className="drill-scene" data-tour-target="scene" inert={locked}>{tx(showPlanner ? <CasingPressurePlanner p={p} depth={draftShoeMd}
        onDepth={setDraftShoeMd} onClose={() => setDraftShoeMd(undefined)}/> : children({
        expanded: fullOverview,
        onToggleExpand: () => setExpanded(!fullOverview),
        showOpenHole: !!well && panel === 'casing',
        plannedShoeMd: prepared && !operation?.reason ? p.currentPoint.md : undefined,
      }))}
        {tx(fullOverview && status.critical && <button className="drill-overview-alert" onClick={openDiagnostics}>
          <span role="alert">{tx(status.title)}</span>
        </button>)}
      </div>
      <aside className="drill-sidebar" aria-label={tr("Пульт бурения")} hidden={fullOverview} inert={locked}>
        <div className="drill-live" data-tour-target="live">
          {tx(p.hydraulicsDisplay && <div className="drill-live-reading"><span>{tr("ЭЦП у забоя")}</span>
            <b>{tx(format(p.hydraulicsDisplay.bottomEcd, 3))} <small>{tr("г/см³")}</small></b></div>)}
          <div className="drill-live-reading"><span>{tx(well ? tr("Фактический расход на входе / выходе") : tr("Расход на выходе"))}</span>
            {tx(well ? <b>{tx(format(well.actualFlow))} / {tx(format(well.returnFlow))} <small>{tr("л/с")}</small></b> :
              <b className={t.flowOutPercent > 105 || t.flowOutPercent < 90 ? 'is-warning' : ''}>{tx(format(t.flowOutPercent, 0))}%</b>)}
          </div>
          <button className={`drill-live-status ${status.critical ? 'is-danger' : drillWarning ? 'is-warning' : ''}`}
            data-state={status.critical ? 'critical' : drillWarning ? 'warning' : p.timeWarp === 0 ? 'paused' : 'normal'}
            title={tr("Открыть диагностику и причины состояния")} onClick={() => diagnosticsOpen ? closeDiagnostics() : openDiagnostics()} aria-expanded={diagnosticsOpen}>
            <span className="drill-state-dot" aria-hidden="true"/><span role={status.critical ? 'alert' : 'status'}>{tx(status.title)}</span><span aria-hidden="true">{tx(diagnosticsOpen ? '⌃' : '›')}</span>
          </button>
        </div>
        {tx(well && <div className="drill-workspace-nav" role="group" aria-label={tr("Разделы пульта")}>
          {tx((['indicators', 'circulation', 'casing'] as const).map(id => <button key={id}
            aria-pressed={panel === id} onClick={() => { setPanel(id); if (id !== 'casing') setPreparedMd(null); }}>
            {tx(panelLabels[id])}
          </button>))}
        </div>)}
        <div className="drill-sidebar-body" ref={sidebarBody} aria-label={tx(panelLabels[panel])}>
          {tx(diagnosticsOpen && <ModernDiagnostics p={p} onClose={closeDiagnostics}/>)}
          {tx(panel === 'indicators' && <div className="drill-indicator-board">
        {tx(verticalTarget !== undefined ? <section className="drill-progress"><h2>{tr("Учебная скважина")}</h2><div className="drill-progress-total"><b>{tx(format(p.currentPoint.tvd))} / {tx(verticalTarget)}{tr(" м")}</b></div><small>{tr("Башмак ")}{tx(format(p.hydraulics!.casing.at(-1)!.tvd, 0))}{tr(" м TVD")}</small></section> : exploration && p.core && p.targetSpec?.coreProgram ? <section className="drill-progress"><h2>{tr("Разведочная · отбор керна")}</h2><div className="drill-progress-total"><b>{tx(format(p.core.covered))} / {tx(format(p.targetSpec.coreProgram.bottomTVD-p.targetSpec.coreProgram.topTVD))}{tr(" м")}</b></div><small>{tr("Длина извлечённого керна: ")}{tx(format(p.core.recovered))}{tr(" м · рейсов ")}{tx(p.core.runs.length)}</small><div>{tr("Угол ≤5° · вертикаль ")}{tx(format(Math.min(30,p.core.approachMeters),0))}{tr(" / 30 м")}</div></section>:<>        <section className="drill-progress" data-tour-target="pay-progress" aria-label={tr("Проходка в пласте")}>
          <h2>{tr("Проходка в пласте")}</h2><div className="drill-progress-total"><b>{tx(format(progress.total))} <small>/ {tx(format(progress.planned, 0))}{tr(" м")}</small></b><span title={tr("Суммарная проходка с момента первого входа в пласт, включая выходы из него")}>{tr("Всего в продуктивном интервале")}</span></div>
          <div className="drill-progress-label"><span>{tx(p.scenario.layers.find(l => l.isReservoir)?.fluidType === 'gas' ? tr("В газонасыщенной части пласта") : p.scenario.layers.find(l => l.isReservoir)?.fluidType === 'oil' ? tr("В нефтенасыщенной части пласта") : tr("В насыщенной части пласта"))}</span><b>{tx(format(progress.saturated))} / {tx(format(progress.planned, 0))}{tr(" м")}</b></div>
          <div className="drill-progress-track" role="progressbar" aria-label={tr("Проходка по насыщенной части относительно проекта")} aria-valuemin={0} aria-valuemax={progress.planned} aria-valuenow={Math.min(progress.saturated, progress.planned)}><span style={{ width: `${progress.percent}%` }}/></div>
        </section>
</>)}
        <section className="drill-metrics" data-tour-target="metrics">
          <h2>{tr("Показатели ")}<span className={`drill-vibration ${t.vibration === 'CRITICAL' ? 'is-danger' : t.vibration === 'ELEVATED' ? 'is-warning' : ''}`}>{tr("Вибрации: ")}{tx(t.vibration === 'CRITICAL' ? tr("критические") : t.vibration === 'ELEVATED' ? tr("повышены") : tr("норма"))}</span></h2>
          <div className="drill-instruments"><div data-tour-target="rop"><span>{tr("МСП / ROP")}</span><b>{tx(format(t.rop))} <small>{tr("м/ч")}</small></b></div><div><span title={tr("Фактическая нагрузка на долото (WOB)")}>{tr("WOB на долоте")}</span><b className={t.wallFrictionDrag > 5 ? 'is-warning' : ''}>{tx(format(t.effectiveDownholeWob))} <small>{tr("т")}</small></b></div><div><span title={tx(tr("{0} МПа — информационный ориентир давления нагнетания (SPP); автоматическое ограничение насоса не моделируется", UI_SETTINGS.sppReferenceMpa))}>{tr("SPP / ориентир")}</span><b className={t.spp > UI_SETTINGS.sppReferenceMpa ? 'is-warning' : ''}>{tx(format(t.spp))} / {tx(UI_SETTINGS.sppReferenceMpa)} <small>{tr("МПа")}</small></b></div><div><span title={tx(slide ? tr("Крутящий момент ВЗД / предел") : tr("Крутящий момент / предел"))}>{tx(slide ? tr("Момент ВЗД") : tr("Крутящий момент"))}{tr(" / предел")}</span><b className={t.torqueOverload || t.motorStalled ? 'is-danger' : ''}>{tx(format(t.torque))} / {tx(format(limit))} <small>{tr("кН·м")}</small></b></div></div>
          <div className="drill-aux-metrics"><div><span>{tr("Нагрузка на крюке")}</span><b>{tx(format(t.hookLoad))} <small>{tr("т")}</small></b></div><div><span title={tx(well ? tr("Изменение объёма раствора в активной и приёмной ёмкостях к началу работ") : tr("Изменение объёма раствора в ёмкостях"))}>{tr("Объём раствора ΔV")}</span><b className={Math.abs(t.pitVolumeDelta) > .3 ? 'is-danger' : ''}>{tx(format(t.pitVolumeDelta, 2))} <small>{tr("м³")}</small></b></div><div><span>{tx(well ? tr("Газ на выходе") : tr("Газ"))}</span><b className={t.gasUnits > 3 ? 'is-danger' : ''}>{tx(format(t.gasUnits))}%</b></div></div>
        </section>
        <section className="drill-mud" data-tour-target="mud"><DensityControl p={p}/>
          {tx(layer.pressurePrognosis && <div className="drill-prognosis-title">{tr("Проект · ")}{tx(PRESSURE_CONFIDENCE_LABELS[layer.pressurePrognosis.confidence].toLowerCase())}{tr(" достоверность")}</div>)}
          <div className="drill-density-window"><span>{tx(format(mudWindow.lower, 2))}</span><span>&lt;</span><b className={c.mudDensity < mudWindow.lower || c.mudDensity > mudWindow.upper ? (layer.pressurePrognosis ? 'is-warning' : 'is-danger') : ''}>{tx(format(c.mudDensity, 2))}</b><span>&lt;</span><span>{tx(format(mudWindow.upper, 2))} <small>{tr("г/см³")}</small></span></div>
          {tx(layer.pressurePrognosis ? <>
            <div className="drill-window-captions"><span>{tr("Эквивалент пластового давления")}<br/>±{tx(format(layer.pressurePrognosis.poreUncertainty, 3))}</span><span>{tr("Эквивалент давления гидроразрыва")}<br/>±{tx(format(layer.pressurePrognosis.fracUncertainty, 3))}</span></div>
            <div className="drill-prognosis-note" title={tr("Проектный диапазон по давлениям. Точные пределы устойчивости и начала поглощений заранее неизвестны.")}>{tr("Устойчивость и потери — по показаниям")}</div>
          </> : <div className="drill-window-captions"><span title={tx(tr("Обрушение: {0}; пластовое давление: {1}. Используется большее значение.", layer.collapseGrad.toFixed(2), layer.porePressureGrad.toFixed(2)))}>{tr("Градиент обрушения /")}<br/>{tr("пластового давления")}</span><span>{tr("Градиент давления")}<br/>{tr("гидроразрыва")}</span></div>)}
        </section>
          </div>)}
          {tx(p.completionIssue && <div className="drill-operation-alert">
            <p>{tr("Проектная глубина достигнута. ")}{tx(p.completionIssue)}</p>
            <button onClick={header.onOpenSummaryModal}>{tr("Открыть отчёт")}</button>
          </div>)}
          {tx(panel === 'circulation' && well && p.hydraulicsDisplay && <CirculationPanel p={p}/>)}
          {tx(panel === 'casing' && well && <CasingPanel p={p} operation={operation} prepared={prepared} onOpenReport={header.onOpenSummaryModal}
            previewMd={showPlanner ? draftShoeMd : undefined}
            onOpenPlanner={planLimits ? () => {
              setPreparedMd(null);
              p.onSetTimeWarp(0);
              const depth = p.plannedCasingMd ?? Math.round(p.currentPoint.md);
              setDraftShoeMd(showPlanner ? undefined : Math.max(planLimits.min, Math.min(planLimits.max, depth)));
            } : undefined}
            onPrepare={() => {
            p.onSetTimeWarp(0);
            setDraftShoeMd(undefined);
            setPreparedMd(p.currentPoint.md);
          }} onCancel={() => setPreparedMd(null)} onConfirm={() => {
            if (preparedMd !== null && p.onRunCasing?.(preparedMd)) setPreparedMd(null);
          }}/>)}
        </div>
        {tx(panel === 'indicators' && <div className="drill-quick-dock">
          <section className="drill-recommended" data-tour-target="rock"><h2 title={tx(layer.name)}>{tr("Режим для породы")}<RockInfoButton layer={layer} onOpen={() => p.onSetTimeWarp(0)}/></h2><p className="drill-rock-brief" title={tx(layer.name)}><span>{tx(rock.shortName)}</span><small>{tr("Крепость породы ")}{tx(layer.hardness.toFixed(1))}{tr("/5 баллов")}</small></p><div><span>WOB <b>{tx(layer.optimalParams.optimalWob.join('–'))}{tr(" т")}</b></span><span>RPM <b>{tx(layer.optimalParams.optimalRpm.join('–'))}</b></span><span>Q <b>{tx(layer.optimalParams.optimalFlow.join('–'))}{tr(" л/с")}</b></span></div></section>
          <section className="drill-operations drill-operation-dock" data-tour-target="operations"><h2>{tr("Операции")}</h2><div className={`drill-operation-buttons ${exploration ? 'has-core' : ''}`}><button className="drill-bop" title={tx(bopIssue(p.wellControlStatus) || tr("Управление противовыбросовым оборудованием"))} disabled={off || !!p.wellControlStatus?.issue} onClick={p.bopClosed ? p.onOpenBop : p.onCloseBop}>{tx(p.bopClosed ? tr("Открыть ПВО") : tr("Закрыть ПВО"))}</button><button title={tr("Спускоподъёмные операции и замена компоновки")} disabled={off || !!p.core?.run || p.activeIncident !== 'NONE' || p.bopClosed} onClick={() => p.onTripPipe()}>{tr("СПО / КНБК")}</button>{tx(exploration && <button onClick={()=>{p.onSetTimeWarp(0);setCoreOpen(true);}}>{tr("Отбор керна / рейсы")}</button>)}</div><div className="drill-operation-note"><span>{tx(p.bopClosed ? tr("ПВО закрыто") : tr("ПВО открыто"))}</span><span>{tr("Износ: ")}<b className={t.bitWear >= 80 ? 'is-warning' : ''}>{tx(format(t.bitWear, 0))}%</b></span></div></section>
        </div>)}
      </aside>
      {tx(coreOpen && exploration && <CorePanel p={p} onClose={()=>setCoreOpen(false)}/>)}
    </main>
    <section className="drill-timebar" data-tour-target="time" inert={locked&&!allowSpeed} aria-label={tr("Ускорение времени")}><b>{tr("Темп игры")}</b><div>{tx(([0, 1, 10, 100, 500, 1000, 5000] as TimeWarp[]).map(value => <button key={value} data-tour-target={value===5000?"speed":undefined} disabled={locked&&value!==5000} aria-pressed={!tutorial?.automatic&&p.timeWarp === value} onClick={() => { if (value !== 0) setPreparedMd(null); p.onSetTimeWarp(value); }}>{tx(value === 0 ? tr("Пауза") : value >= 1000 ? `${value / 1000}k×` : `${value}×`)}</button>))}</div><button inert={locked} className={`drill-risk-indicator ${p.stickingRisk >= 40 ? "is-warning" : ""}`} onClick={openDiagnostics} aria-label={tx(tr("Риск прихвата: {0}%", format(p.stickingRisk, 0)))} title={tr("Открыть действия при риске прихвата")}>{tr("Риск прихвата ")}<b>{tx(format(p.stickingRisk, 0))}%</b></button><span className="drill-time-status">{tx(p.timeWarp === 0 ? tr("Пауза") : tutorial?.automatic ? tr("Автоматическая проходка") : t.rop > 0 ? tr("Бурение") : tr("Проходка остановлена"))} · {tx(slide ? tr("слайд") : c.steeringMode === 'RSS' ? tr("РУС") : tr("ротор"))}</span></section>
    <section className="drill-console" aria-label={tr("Управление бурением")}>
      <div className="drill-regulators" data-tour-target="regulators"><label data-tour-target="wob" inert={locked&&allow!=="wob"}><span>{tr("Заданная нагрузка WOB ")}<b>{tx(format(c.wob))}{tr(" т")}</b></span><input aria-label={tr("Заданная нагрузка WOB")} type="range" min="0" max="30" step="0.5" value={c.wob} disabled={off||(locked&&allow!=="wob")} onChange={ev => p.onUpdateControls({ wob: Number(ev.target.value) })}/><small>{tr("0–30 т ")}<span>{tr("На долоте: ")}{tx(format(t.effectiveDownholeWob))}{tr(" т")}</span></small></label><label inert={locked} className={slide ? "is-muted" : ""}><span title={tr("Частота вращения бурильной колонны (RPM)")}>{tr("Частота вращения (RPM) ")}<b>{tx(format(c.rpm, 0))}{tr(" об/мин")}</b></span><input aria-label={tr("Частота вращения бурильной колонны (RPM)")} type="range" min="0" max="160" step="1" value={c.rpm} disabled={off || slide} onChange={ev => p.onUpdateControls({ rpm: Number(ev.target.value) })}/><small>{tx(slide ? tr("Ротор выключен") : tr("0–160 об/мин"))}<span>{tx(slide ? tr("Долото ВЗД: {0} об/мин", c.pumpsRunning && c.flowRate > 5 ? 65 : 0) : c.rotaryRunning ? tr("Ротор включён") : tr("Ротор выключен"))}</span></small></label>
        <div inert={locked}>
          <label>
            <span>{tr("Заданный расход Q ")}<b>{tx(format(c.flowRate, 0))}{tr(" л/с")}</b></span>
            <input aria-label={tr("Заданный расход насоса Q")} type="range" min="0" max="55" step="1" value={c.flowRate}
              disabled={off} onChange={ev => p.onUpdateControls({ flowRate: Number(ev.target.value) })}/>
          </label>
          <small>
            <span>{tx(p.bopClosed && well?.controlledCirculation ? tr("Лимит вымыва {0} л/с", CONTROLLED_CIRCULATION_FLOW_LIMIT) : tr("0–55 л/с"))}</span>
            <button className="drill-pump" aria-pressed={c.pumpsRunning} disabled={off}
              onClick={() => p.onUpdateControls({ pumpsRunning: !c.pumpsRunning })}>
              {tx(c.pumpsRunning ? tr("Насос включён") : tr("Насос выключен"))}
            </button>
          </small>
        </div>
      </div>
      <div className="drill-steering" data-tour-target="steering" inert={locked&&allow!=="direction"&&!allowAngle}><div className="drill-modes" inert={locked}><h2>{tr("Режим · КНБК: ")}<b>{tx(e.coreBarrel?tr("Керноотборная"):e.installedBha === 'MOTOR' ? tr("ВЗД") : tr("РУС"))}</b></h2><div>{tx((['ROTARY', 'SLIDE', 'RSS'] as const).map(value => {
        const hint = getSteeringEquipment(value, e.installedBha);
        const title = e.coreBarrel && value!=='ROTARY'?tr("{0} — сначала снимите керноотборную компоновку через СПО", value==='SLIDE'?tr("Слайд"):tr("РУС")):value === 'RSS' && !e.rss ? tr("РУС — требуется покупка") : hint.title;
        return <button key={value} disabled={off || verticalTarget !== undefined && value !== 'ROTARY'} aria-pressed={c.steeringMode === value} data-bha-installed={hint.installed && !e.coreBarrel} aria-label={tx(title)} title={tx(title)} onClick={() => mode(value)}>{tx(hint.label)}</button>;
      }))}</div></div>
        <div className="drill-steering-context">
          <div className="drill-slide-controls" hidden={!slide}><div><h2><span className="drill-step">1</span>{tr(" Направление отклонителя")}</h2><div><button className="drill-west" disabled={off} aria-pressed={c.deflectorDirection === 'LEFT_WEST'} onClick={() => p.onUpdateControls({ deflectorDirection: 'LEFT_WEST' })}>{tr("← Запад")}</button><button className="drill-east" disabled={off} aria-pressed={c.deflectorDirection === 'RIGHT_EAST'} onClick={() => p.onUpdateControls({ deflectorDirection: 'RIGHT_EAST' })}>{tr("Восток →")}</button></div></div><div><h2><span className="drill-step">2</span>{tr(" Изменение зенитного угла")}</h2><div><button className="drill-build" disabled={off || c.deflectorDirection === 'NONE'} aria-pressed={c.deflectorDirection !== 'NONE' && c.toolfaceAngle === 0} onClick={() => p.onUpdateControls({ toolfaceAngle: 0 })}>{tr("↑ Набор угла")}</button><button className="drill-drop" disabled={off || c.deflectorDirection === 'NONE'} aria-pressed={c.deflectorDirection !== 'NONE' && c.toolfaceAngle === 180} onClick={() => p.onUpdateControls({ toolfaceAngle: 180 })}>{tr("↓ Снижение зенитного угла")}</button></div></div></div>
          <div className="drill-rss-controls" hidden={c.steeringMode !== 'RSS'}>
            <div className="drill-rss-sector" data-tour-target="direction" inert={locked&&allow!=="direction"} role="group" aria-label={tr("Направление РУС")}><button className="drill-west" disabled={off} aria-pressed={c.deflectorDirection === 'LEFT_WEST'} onClick={() => p.onUpdateControls({ deflectorDirection: 'LEFT_WEST' })}>{tr("← Запад")}</button><button className="drill-east" disabled={off} aria-pressed={c.deflectorDirection === 'RIGHT_EAST'} onClick={() => p.onUpdateControls({ deflectorDirection: 'RIGHT_EAST' })}>{tr("Восток →")}</button></div>
            <label data-tour-target="angle" inert={locked&&!allowAngle}><span>{tr("Целевой угол РУС ")}<b>{tx(format(c.rssTargetInc))}°</b></span><input aria-label={tr("Целевой угол РУС")} type="range" min="0" max="110" step="0.5" value={c.rssTargetInc} disabled={off || c.deflectorDirection === 'NONE'} onChange={ev => p.onUpdateControls({ rssTargetInc: Number(ev.target.value) })}/></label>
          </div>
          <div className="drill-rotary-context" hidden={c.steeringMode !== 'ROTARY'}>{tr("Колонна вращается · удержание траектории")}</div>
        </div>
        <div className="drill-bend"><span>{tx(e.installedBha === 'RSS' ? tr("Установлена РУС") : tr("Угол перекоса ВЗД"))}</span><b>{tx(e.installedBha === 'RSS' ? tr("171,5 мм") : `${format(c.bentSubAngle)}°`)}</b><small>{tx((slide || c.steeringMode === 'RSS') && c.deflectorDirection === 'NONE' ? tr("Выберите направление") : tr("Изменение через СПО"))}</small></div>
      </div>
    </section>
  </div>;
}
