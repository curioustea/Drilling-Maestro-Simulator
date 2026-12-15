import { t, tx, numberLocale } from "../../i18n/index.ts";
import React, { useMemo, useState } from 'react';
import type { PointerEvent } from 'react';
import { calculateCasingPlan, casingPlanLimits, findCasingPlanRanges } from '../../simulation/casingPlanning';
import type { PressureSample } from '../../simulation/casingPlanning';
import { hydraulicFlowRange } from '../../simulation/wellHydraulics';
import type { DrillingConsoleProps } from './drillingProps';
import '../../styles/casing-planner.css';

const format = (value: number, digits = 0) => value.toLocaleString(numberLocale(), {
  minimumFractionDigits: digits, maximumFractionDigits: digits,
});
const plot = { left: 64, right: 668, top: 16, bottom: 332 };

export function CasingPressurePlanner({ p, depth, onDepth, onClose }: {
  p: DrillingConsoleProps; depth: number; onDepth: (md: number) => void; onClose: () => void;
}) {
  const well = p.hydraulics!;
  const limits = casingPlanLimits(p.scenario, well.casing)!;
  const installedMd = well.casing.at(-1)!.md;
  const [nextDensity, setNextDensity] = useState(p.controls.mudDensity);
  const [nextFlow, setNextFlow] = useState(p.controls.flowRate);
  const [phase, setPhase] = useState<'before' | 'after'>('after');
  const [fullDepth, setFullDepth] = useState(false);
  const [hintLevel, setHintLevel] = useState(0);
  const [depthEntry, setDepthEntry] = useState<string | null>(null);
  const currentDensity = p.controls.mudDensity;
  const currentFlow = p.controls.flowRate;
  const currentMd = p.currentPoint.md;
  const bha = p.equipment.installedBha;
  const oil = p.equipment.mudSystem === 'OIL_BASED';
  const input = useMemo(() => ({ scenario: p.scenario, installed: well.casing, currentMd, bha, oil,
    currentDensity, currentFlow, nextDensity, nextFlow }),
  [p.scenario, well.casing, currentMd, bha, oil, currentDensity, currentFlow, nextDensity, nextFlow]);
  const plan = useMemo(() => calculateCasingPlan(input, depth)!, [input, depth]);
  const ranges = useMemo(() => hintLevel === 2 ? findCasingPlanRanges(input) : [], [hintLevel, input]);
  const stage = plan[phase];
  const [minFlow, maxFlow] = hydraulicFlowRange(bha);
  const topMd = fullDepth ? 0 : Math.max(0, limits.min - 50);
  const xMin = Math.min(1, currentDensity, nextDensity);
  const xMax = Math.max(2.4, ...stage.circulatingCurve.map(point => point.density + .02));
  const densityTicks = Array.from({ length: Math.floor((xMax - 1) * 5 + .001) + 1 },
    (_, index) => 1 + index / 5);
  const x = (density: number) => plot.left + (density - xMin) / (xMax - xMin) * (plot.right - plot.left);
  const y = (md: number) => plot.top + (md - topMd) / (limits.endMd - topMd) * (plot.bottom - plot.top);
  const setDepth = (md: number) => {
    if (Number.isFinite(md)) onDepth(Math.round(Math.max(limits.min, Math.min(limits.max, md))));
  };
  const pointFromPointer = (event: PointerEvent<SVGSVGElement>) => {
    const transform = event.currentTarget.getScreenCTM()?.inverse();
    if (!transform) return;
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(transform);
  };
  const selectPoint = (position: number) => setDepth(topMd + (position - plot.top) /
    (plot.bottom - plot.top) * (limits.endMd - topMd));
  const line = (curve: PressureSample[]) => curve.map(({ md, density }, index) => {
    const start = index === 0 ? `M ${x(density)} ${y(0)} L ` : 'L ';
    return start + `${x(density)} ${y(md)}`;
  }).join(' ');
  const depthTicks = Array.from({ length: Math.floor((limits.endMd - topMd) / (fullDepth ? 250 : 50)) + 1 },
    (_, index) => topMd + index * (fullDepth ? 250 : 50));
  const width = plot.right - plot.left;
  const diagnostic = stage.issues.find(issue => issue.kind !== 'flow');
  const beforeIssue = plan.before.issues[0];
  const afterIssue = plan.after.issues[0];
  const adjustment = beforeIssue ? (beforeIssue.kind === 'flow' ? t("Проверь расход для текущей КНБК.") :
    t("Сравни более ранний спуск или другой режим для текущей секции.")) :
    afterIssue?.kind === 'loss' ? t("Сравни башмак ниже отмеченного интервала или меньший рабочий расход.") :
      afterIssue?.kind === 'influx' || afterIssue?.kind === 'instability' ?
        t("Сравни более тяжёлый раствор и проверь запас при циркуляции.") :
        afterIssue?.kind === 'flow' ? t("Выбери рабочий расход для следующего интервала бурения.") : '';
  const describeIssue = (issues: typeof stage.issues) => {
    const issue = issues[0];
    if (!issue) return t("Расчётных конфликтов нет");
    if (issue.kind === 'flow') return t("Рабочий расход КНБК {0}–{1} л/с", minFlow, maxFlow);
    const reason = { loss: t("Риск потерь"), influx: t("Риск притока"), instability: t("Риск осыпей") }[issue.kind];
    return t("{0} · {1} · {2} м · {3}", reason, issue.formation, format(issue.md), issue.mode === 'static' ? t("насосы остановлены") : t("циркуляция"));
  };

  return <section className="casing-planner" aria-label={t("Совмещённый график давлений")}>
    <header className="casing-planner-header">
      <div><h2>{t("Совмещённый график давлений")}</h2><small>{t("Учебная скважина · до ")}{tx(format(limits.endMd))}{t(" м MD")}</small></div>
      <button onClick={onClose}>{t("К разрезу")}</button>
    </header>
    <div className="casing-planner-controls">
      <label>{t("Башмак, м MD")}<input type="number" min={limits.min} max={limits.max} step="1" value={depthEntry ?? plan.shoeMd}
          onChange={event => { setDepthEntry(event.target.value); if (event.target.value !== '') setDepth(event.target.valueAsNumber); }}
          onBlur={() => setDepthEntry(null)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}/>
      </label>
      <label>{t("Плотность после спуска, г/см³")}<input type="range" min="1.05" max="2.2" step=".01" value={nextDensity} onChange={event => setNextDensity(event.target.valueAsNumber)}/>
        <b>{tx(format(nextDensity, 2))}</b>
      </label>
      <label>{t("Расход после спуска, л/с")}<input type="range" min="0" max="55" step="1" value={nextFlow} onChange={event => setNextFlow(event.target.valueAsNumber)}/>
        <b>{tx(nextFlow)}</b>
      </label>
    </div>
    <div className="casing-planner-toolbar" role="group" aria-label={t("Вид графика")}>
      <button aria-pressed={phase === 'before'} onClick={() => setPhase('before')}>{t("До спуска")}</button>
      <button aria-pressed={phase === 'after'} onClick={() => setPhase('after')}>{t("После спуска")}</button>
      <button aria-pressed={fullDepth} onClick={() => setFullDepth(!fullDepth)}>{tx(fullDepth ? t("Зона выбора") : t("Вся скважина"))}</button>
      <small>{t("Глубина по стволу и по вертикали совпадают")}</small>
    </div>
    <svg className="casing-pressure-chart" viewBox="0 0 686 365" role="img" aria-label={t("Прогноз давления по глубине. Линию башмака можно перетаскивать")}
      onPointerDown={event => {
        const point = pointFromPointer(event);
        if (!event.isPrimary || event.button !== 0 || !point || point.x < plot.left || point.x > plot.right ||
          point.y < plot.top || point.y > plot.bottom) return;
        setDepthEntry(null);
        event.currentTarget.setPointerCapture(event.pointerId);
        selectPoint(point.y);
      }}
      onPointerMove={event => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const point = pointFromPointer(event);
        if (point) selectPoint(point.y);
      }}>
      <defs><clipPath id="casing-plot"><rect x={plot.left} y={plot.top} width={width} height={plot.bottom - plot.top}/></clipPath></defs>
      <rect x={plot.left} y={plot.top} width={width} height={plot.bottom - plot.top} className="pressure-open"/>
      <g clipPath="url(#casing-plot)">
        <rect x={plot.left} y={y(0)} width={width} height={y(installedMd) - y(0)} className="pressure-cased"/>
        <rect x={plot.left} y={y(installedMd)} width={width} height={y(plan.shoeMd) - y(installedMd)} className="pressure-isolated"/>
        {tx(densityTicks.map(tick => <path key={tick} d={`M ${x(tick)} ${plot.top} V ${plot.bottom}`} className="pressure-grid"/>))}
        {tx(depthTicks.map(tick => <path key={tick} d={`M ${plot.left} ${y(tick)} H ${plot.right}`} className="pressure-grid"/>))}
        {tx(p.scenario.layers.map(layer => {
          const forecast = layer.pressurePrognosis;
          if (!forecast) return null;
          const top = Math.max(topMd, layer.topDepth);
          const bottom = Math.min(limits.endMd, layer.bottomDepth);
          if (top >= bottom) return null;
          const cutoff = phase === 'after' ? plan.shoeMd : installedMd;
          const sections = [[top, Math.min(bottom, cutoff), true], [Math.max(top, cutoff), bottom, false]] as const;
          return sections.map(([start, end, cased]) => {
            if (start >= end) return null;
            const pore = x(forecast.porePressureGrad), frac = x(forecast.fracGrad);
            return <g key={layer.id + String(cased)} opacity={cased ? .29 : 1}>
              <title>{tx(layer.name)}</title>
              <path d={`M ${pore} ${y(start)} V ${y(end)}`} className="pressure-pore"/>
              <path d={`M ${frac} ${y(start)} V ${y(end)}`} className="pressure-frac"/>
            </g>;
          });
        }))}
        <path d={line(stage.staticCurve)} className="pressure-static"/>
        <path d={line(stage.circulatingCurve)} className="pressure-circulating"/>
        {tx(ranges.map(range => <rect key={range.min} x={plot.left} y={y(range.min)} width="6"
          height={Math.max(2, y(range.max) - y(range.min))} className="pressure-hint-range"/>))}
        {tx(diagnostic && <path d={`M ${plot.right - 14} ${y(diagnostic.md)} H ${plot.right}`} className="pressure-risk"/>)}
        <path d={`M ${plot.left} ${y(p.currentPoint.md)} H ${plot.right}`} className="pressure-bit"/>
        <path d={`M ${plot.left} ${y(plan.shoeMd)} H ${plot.right}`} className="pressure-shoe"/>
        <circle cx={plot.right - 12} cy={y(plan.shoeMd)} r="6" className="pressure-shoe-handle"/>
        <text x={plot.right - 22} y={Math.max(plot.top + 14, y(plan.shoeMd) - 7)}
          textAnchor="end" className="pressure-shoe-label">{t("Башмак ")}{tx(format(plan.shoeMd))}{t(" м")}</text>
      </g>
      {tx(depthTicks.map(tick => <text key={tick} x={plot.left - 8} y={y(tick) + 4} textAnchor="end">{tx(format(tick))}</text>))}
      {tx(densityTicks.map(tick => <text key={tick} x={x(tick)} y={350} textAnchor="middle">{tx(format(tick, 1))}</text>))}
      <text x={11} y={13}>{t("м MD")}</text>
      <text x={plot.right} y={363} textAnchor="end">{t("г/см³")}</text>
    </svg>
    <div className="casing-pressure-legend">
      <span data-key="pore">{t("Эквивалент пластового давления")}</span><span data-key="frac">{t("Эквивалент давления гидроразрыва")}</span>
      <span data-key="static">{t("Без циркуляции")}</span><span data-key="circulating">{t("ЭЦП")}</span>
      <span data-key="shoe">{t("Башмак ")}{tx(format(plan.shoeMd))}{t(" м MD / TVD")}</span>
      <span data-key="bit">{t("Забой ")}{tx(format(p.currentPoint.md, 1))}{t(" м")}</span>
      <span data-key="isolated">{t("Будет изолировано")}</span>
      <span data-key="open">{t("Останется открытым")}</span>
    </div>
    <div className="casing-plan-notes">
      <small>{t("Будет изолировано ")}{tx(format(installedMd))}–{tx(format(plan.shoeMd))}{t(" м · останется открытым ")}{tx(format(plan.shoeMd))}–{tx(format(limits.endMd))}{t(" м.")}</small>
      <small>{t("До спуска используются уставки пульта · ")}{tx(format(currentDensity, 2))}{t(" г/см³, ")}{tx(currentFlow)}{t(" л/с. Прогноз для полностью замещённого раствора.")}</small>
    </div>
    <div className="casing-plan-footer">
      <p className={stage.issues.length ? 'is-warning' : ''}>{tx(describeIssue(stage.issues))}</p>
      <div className="casing-planner-toolbar">
        <button onClick={() => setHintLevel(hintLevel === 2 ? 0 : hintLevel + 1)}>
          {tx(hintLevel === 0 ? t("Что ограничивает эту глубину?") : hintLevel === 1 ? t("Показать диапазон") : t("Скрыть подсказку"))}
        </button>
        <button className="drill-primary-action" disabled={plan.passed || p.plannedCasingMd === plan.shoeMd || p.telemetry.isCompleted || !p.onPlanCasing}
          onClick={() => p.onPlanCasing?.(plan.shoeMd)}>
          {tx(p.plannedCasingMd === plan.shoeMd ? t("План сохранён") : t("Сохранить глубину спуска"))}
        </button>
      </div>
      {tx(plan.passed && <small>{t("Выбранный башмак позади забоя.")}</small>)}
      {tx(hintLevel > 0 && <div className="casing-hint" aria-live="polite">
        <p><b>{t("До спуска.")}</b> {tx(describeIssue(plan.before.issues))}.</p>
        <p><b>{t("После спуска.")}</b> {tx(describeIssue(plan.after.issues))}.</p>
        {tx((beforeIssue?.kind === 'loss' || afterIssue?.kind === 'loss') && <p>{t("Поглощение может начаться ниже проектной линии гидроразрыва.")}</p>)}
        {tx(adjustment && <p>{tx(adjustment)}</p>)}
        {tx(hintLevel === 2 && <p>{tx(ranges.length ? t("Глубины для сравнения при заданных режимах · ") +
          ranges.map(range => range.min === range.max ? format(range.min) : `${format(range.min)}–${format(range.max)}`).join(', ') + t(" м MD.") :
          t("При этих режимах подходящей глубины от текущего забоя нет. Сравни другие плотности и расходы."))}</p>)}
      </div>)}
    </div>
  </section>;
}
