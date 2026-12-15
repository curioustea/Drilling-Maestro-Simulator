import { t, tx, numberLocale } from "../../i18n/index.ts";
import React from 'react';
import type { FluidInterval, WellHydraulics } from '../../simulation/wellHydraulics';
import { annularDeficit, circulationProfile, influxInWell, mudReplaced, tankDensity } from '../../simulation/wellHydraulics';
import type { DrillingConsoleProps } from './drillingProps';
import type { WellControlStatus } from '../../simulation/physicsEngine';

const colors = [
  { density: 1.05, rgb: [144, 224, 217] },
  { density: 1.40, rgb: [248, 222, 161] },
  { density: 1.70, rgb: [40, 100, 199] },
  { density: 2.20, rgb: [69, 27, 86] },
];
const number = (value: number, digits = 1) => value.toLocaleString(numberLocale(),{minimumFractionDigits:digits,maximumFractionDigits:digits,useGrouping:false});
const rgb = (channels: number[]) => 'rgb(' + channels.join(',') + ')';
const showDensity = (density?: number) => density === undefined ? '—' : number(density, 2);
const formatBarite = (value:number) => value.toLocaleString(numberLocale(), { maximumFractionDigits: 0 });
const signed = (value: number, digits: number) => {
  const rounded = Number(value.toFixed(digits));
  return (rounded > 0 ? '+' : '') + number(rounded, digits);
};
const fluidNames = { water: 'Вода', oil: 'Нефть', gas: 'Газ', unknown: 'Приток' };

export function bopIssue(status?: WellControlStatus) {
  const issue = status?.issue;
  if (!issue) return undefined;
  if (issue === 'influx') return t("В затрубном пространстве остался пластовый флюид.");
  const description = {
    underbalance: t("Статическое давление ниже пластового"),
    unfilled: t("Затрубье заполнено не полностью"),
    loss: t("В статике сохраняется риск поглощения"),
    instability: t("В статике недостаточно давления для устойчивости стенок"),
    trappedPressure: t("В затрубье сохраняется избыточное давление"),
  }[issue];
  const interval = status.limitingInterval;
  return interval ? t("{0} на {1} м MD · {2}.", description, number(interval.md, 1), interval.formation) : `${description}.`;
}

export function WellControlReadings({ p }: { p: DrillingConsoleProps }) {
  const status = p.wellControlStatus;
  const reading = p.hydraulicsDisplay;
  if (!status || !reading) return null;
  const margin = status.poreMargin;
  const issue = bopIssue(status);
  return <>
    <dl className="drill-well-control-readings">
      <div><dt>{t("Давление на устье")}</dt><dd>{tx(number(reading.shutInMpa, 2))}{t(" МПа")}</dd></div>
      <div><dt>{t("Эквивалентная циркуляционная плотность на забое")}</dt><dd>{tx(number(reading.bottomEcd, 3))}{t(" г/см³")}</dd></div>
      <div><dt>{t("Эквивалентная статическая плотность на забое без противодавления")}</dt><dd>{tx(number(status.staticEquivalentDensity, 3))}{t(" г/см³")}</dd></div>
      {tx(margin && <div><dt>{t("Минимальный запас давления над пластовым")}</dt><dd title={tx(margin.formation)}>{tx(signed(margin.mpa, 2))}{t(" МПа · ")}{tx(number(margin.md, 1))}{t(" м MD")}</dd></div>)}
    </dl>
    <p>{tx(issue ?? t("По расчёту можно открыть ПВО."))}</p>
  </>;
}

export function ControlledCirculationButton({ p }: { p: DrillingConsoleProps }) {
  const well = p.hydraulics;
  const status = p.wellControlStatus;
  if (!well || !status) return null;
  const label = well.controlledCirculation ? t("Остановить циркуляцию через линию дросселирования") : t("Начать циркуляцию через линию дросселирования");
  return <button disabled={p.telemetry.isCompleted || (p.activeIncident === 'PIPE_BREAK' && !well.controlledCirculation)}
    onClick={() => p.onControlledCirculation?.(!well.controlledCirculation)}>{tx(label)}</button>;
}

export function KillSheet({ p }: { p: DrillingConsoleProps }) {
  const plan = p.killPlan;
  const well = p.hydraulics;
  if (!plan || !well) return null;
  const casingPressure = p.hydraulicsDisplay?.shutInMpa ?? 0;
  const reserve = plan.upper ? plan.upper.mpa - casingPressure : undefined;
  return <section className="drill-kill-sheet" aria-label={t("Лист глушения")}>
    <header><b>{t("Лист глушения")}</b><button onClick={p.onWellControlHelp}>{t("Как глушить")}</button></header>
    <p>{tx(plan.washout ? t("1. Вымыть пластовый флюид из скважины текущим раствором")
      : p.wellControlStatus?.issue ? t("2. Заместить раствор и проверить статику") : t("Проверка статики перед открытием ПВО"))}</p>
    <dl className="drill-well-control-readings">
      <div><dt>{t("Расчётная плотность раствора глушения")}</dt><dd>{tx(plan.killDensity !== undefined ? number(plan.killDensity, 2) + t(" г/см³") : '—')}</dd></div>
      <div><dt>{t("Расчётный расход")}</dt><dd>{tx(number(plan.flow, 0))}{t(" л/с")}</dd></div>
      <div><dt>{t("Давление в трубах · цель / факт")}</dt><dd>{tx(number(plan.targetSpp, 2))} / {tx(number(p.telemetry.spp, 2))}{t(" МПа")}</dd></div>
      <div><dt title={t("Максимально допустимое давление в затрубье на устье (MAASP), расчёт по башмаку без циркуляции")}>{t("MAASP по башмаку")}</dt><dd>{tx(plan.maasp === undefined ? '—' : number(plan.maasp, 2) + t(" МПа"))}</dd></div>
      <div><dt>{t("Мин. противодавление при расходе")}</dt><dd>{tx(number(plan.lower, 2))}{t(" МПа")}</dd></div>
      {tx(plan.upper && <div><dt>{t("Запас давления до начала поглощения · ")}{tx(number(plan.upper.md, 0))}{t(" м MD")}</dt><dd title={tx(plan.upper.formation)}>{tx(signed(reserve!, 2))}{t(" МПа")}</dd></div>)}
    </dl>
    {tx(plan.upper && plan.lower > plan.upper.mpa + .0001 && <p className="drill-kill-warning">{t("При этом расходе нет допустимого окна противодавления · ")}{tx(plan.upper.formation)}.</p>)}
    {tx(plan.upper && plan.lower <= plan.upper.mpa && reserve !== undefined && reserve < 0 && <p className="drill-kill-warning">{t("Превышен предел давления · ")}{tx(plan.upper.formation)}.</p>)}
    {tx(plan.supportDensity !== undefined && plan.supportDensity > (plan.killDensity ?? 0) && <p>{t("Для устойчивости стенок может потребоваться до ")}{tx(number(plan.supportDensity, 2))}{t(" г/см³ в статике. Сверьте запас давления до начала поглощения.")}</p>)}
    <label className="drill-choke"><span>{tx(well.controlledCirculation ? t("Дроссель") : t("Открытие дросселя при подключении"))} <b>{tx(number(plan.chokeOpening * 100, 0))}%</b></span>
      <input type="range" min="0" max="100" step="1" value={Math.round(plan.chokeOpening * 100)} disabled={p.telemetry.isCompleted}
        onChange={event => p.onChokeOpening?.(event.target.valueAsNumber / 100)}/></label>
    <details><summary>{t("Числа для контроля прокачки")}</summary>
      <p>{t("Трубы ")}{tx(number(plan.capacities.pipe, 1))}{t(" м³ · затрубье ")}{tx(number(plan.capacities.annulus, 1))}{t(" м³.")}</p>
      <p>{t("Расчётный объём до выхода нижней границы притока ")}{tx(number(plan.washoutVolume, 1))}{t(" м³. Сверяйте по схеме пачек.")}</p>
      <p>{t("Эквивалентное давление в трубах при остановке ")}{tx(number(plan.staticSpp, 2))}{t(" МПа.")}</p>
    </details>
  </section>;
}

export function FormationBalance({ well }: { well: Pick<WellHydraulics, 'formationVolumes'> }) {
  if (!well.formationVolumes || !Object.keys(well.formationVolumes).length) return null;
  return <details className="drill-fluid-balance"><summary>{t("Куда ушёл пластовый флюид")}</summary>
    <table><thead><tr><th>{t("Флюид")}</th><th>{t("Вошло")}</th><th>{t("В пласт")}</th><th>{t("Открытый возврат")}</th><th>{t("Через дроссель")}</th></tr></thead>
      <tbody>{tx((['water', 'oil', 'gas'] as const).map(fluid => {
        const volumes = well.formationVolumes?.[fluid];
        if (!volumes) return null;
        return <tr key={fluid}><th>{tx(fluidNames[fluid])}</th><td>{tx(number(volumes.entered ?? 0, 2))}</td><td>{tx(number(volumes.formation ?? 0, 2))}</td>
          <td>{tx(number(volumes.openReturn ?? 0, 2))}</td><td>{tx(number(volumes.chokeReturn ?? 0, 2))}</td></tr>;
      }))}</tbody>
    </table><small>{t("Объёмы в м³. Газ приведён к атмосферному давлению.")}</small>
  </details>;
}

function colorAt(density: number) {
  const upper = colors.findIndex(point => point.density >= density);
  if (upper < 0) return rgb(colors.at(-1)!.rgb);
  if (upper === 0) return rgb(colors[0].rgb);
  const a = colors[upper - 1], b = colors[upper];
  const t = (density - a.density) / (b.density - a.density);
  return rgb(a.rgb.map((value, index) => Math.round(value + (b.rgb[index] - value) * t)));
}

export function DensityLegend() {
  const position = (density: number) => (100 * (density - 1.05) / 1.15) + '%';
  const background = 'linear-gradient(to right, ' + colors.map(point =>
    rgb(point.rgb) + ' ' + position(point.density)).join(', ') + ')';
  return <div className="mt-3 text-xs text-slate-300">
    <p>{t("Плотность раствора, г/см³")}</p>
    <div className="h-2 rounded mt-1" style={{ background }}/>
    <div className="relative h-4 mt-1">
      {tx(colors.map((point, index) => <span key={point.density} className="absolute tabular-nums"
        style={{ left: position(point.density), transform: 'translateX(' + (index === 0 ? '0' : index === colors.length - 1 ? '-100%' : '-50%') + ')' }}>
        {tx(number(point.density, 2))}
      </span>))}
    </div>
  </div>;
}

type DepthInterval = Pick<FluidInterval, 'topMd' | 'bottomMd'> & { fluid: keyof typeof fluidNames };

function FluidTrack({ intervals, depth, label, influx = [] }: {
  intervals: FluidInterval[]; depth: number; label: string; influx?: DepthInterval[];
}) {
  return <div className="relative h-full overflow-hidden rounded bg-slate-900 ring-1 ring-inset ring-slate-700"
    role="img" aria-label={tx(label + t(" на шкале глубины по стволу"))}>
    {tx(intervals.map(({ topMd, bottomMd, batch }, index) => {
      const previous = intervals[index - 1]?.batch;
      const sharpChange = previous && !previous.influx && !batch.influx && Math.abs(previous.density - batch.density) >= .02;
      return <div key={index} className="absolute inset-x-0"
        title={tx(number(topMd, 0) + '–' + number(bottomMd, 0) + t(" м MD · ") + number(batch.density, 2) + t(" г/см³"))}
        style={{ top: (100 * topMd / depth) + '%', bottom: (100 * (1 - bottomMd / depth)) + '%',
          boxShadow: sharpChange ? 'inset 0 1px #0f172a' : undefined,
          background: colorAt(batch.density) }}/>;
    }))}
    {tx(influx.map(({ topMd, bottomMd, fluid }, index) =>
      <div key={index} className="drill-flow-influx" data-fluid={fluid}
        title={tx(fluidNames[fluid] + ' · ' + number(topMd, 1) + '–' + number(bottomMd, 1) + t(" м MD"))}
        style={{ top: (50 * (topMd + bottomMd) / depth) + '%', height: (100 * (bottomMd - topMd) / depth) + '%' }}/>))}
  </div>;
}

function CirculationDiagram({ well, bottomMd, profile, influx }: {
  well: WellHydraulics; bottomMd: number; profile: ReturnType<typeof circulationProfile>; influx: DepthInterval[];
}) {
  const { pipe, annulus } = profile;
  const depth = Math.max(1, bottomMd);
  const shoes = well.casing.filter(casing => casing.md <= bottomMd);
  const ticks = [0, .25, .5, .75, 1].map(ratio => depth * ratio)
    .filter(md => md === 0 || md === depth || shoes.every(shoe => Math.abs(shoe.md - md) > .06 * depth));
  return <>
    <div className="drill-flow-columns drill-flow-head">
      <span>{t("MD, м")}</span><span>{t("Трубы ↓")}</span><span>{t("Затрубье ↑")}</span><span>{t("Башмаки")}</span>
    </div>
    <div className="drill-flow-columns drill-flow-depths">
      <div className="relative text-right tabular-nums">
        {tx(ticks.map(md => <span className="absolute right-0 -translate-y-1/2" key={md}
          style={{ top: (100 * md / depth) + '%' }}>{tx(md === depth ? number(bottomMd, 0) : number(md, 0))}</span>))}
      </div>
    <FluidTrack intervals={pipe} depth={depth} label={t("В трубах вниз")}/>
    <FluidTrack intervals={annulus} depth={depth} label={t("В затрубье вверх")} influx={influx}/>
      {tx(ticks.filter(md => md > 0 && md < depth).map(md => <div key={md} className="drill-flow-tick"
        style={{ top: (100 * md / depth) + '%' }}/>))}
      {tx(shoes.map(shoe => <div key={shoe.md} className="drill-flow-shoe"
        style={{ top: (100 * shoe.md / depth) + '%' }}>
        <span aria-hidden="true"/>
        <b>{tx(number(shoe.md, 0))}</b>
      </div>))}
    </div>
  </>;
}

export function DensityControl({ p }: { p: DrillingConsoleProps }) {
  return <div className="drill-density-control">
    <h2><label htmlFor="modern-density">{tx(p.hydraulics ? t("Заданная плотность") : t("Раствор"))}</label>
      <b>{tx(number(p.controls.mudDensity, 2))} <small>{t("г/см³")}</small></b></h2>
    <input id="modern-density" type="range" min="1.05" max="2.20" step="0.01" value={p.controls.mudDensity}
      disabled={p.telemetry.isCompleted} onChange={event => p.onUpdateControls({ mudDensity: Number(event.target.value) })}/>
  </div>;
}

export function CirculationPanel({ p }: { p: DrillingConsoleProps }) {
  const well = p.hydraulics!;
  const reading = p.hydraulicsDisplay!;
  const depth = p.currentPoint.md;
  const profile = circulationProfile(well, depth);
  const remainingInflux = p.wellControlStatus?.remainingInfluxM3 ?? influxInWell(well);
  const controlIssue = bopIssue(p.wellControlStatus);
  const deficit = annularDeficit(well);
  const influx: DepthInterval[] = [];
  for (const { topMd, bottomMd, batch } of profile.annulus) {
    if (batch.influx <= 0) continue;
    const fluid = batch.fluid ?? 'unknown';
    const last = influx.at(-1);
    if (last?.bottomMd === topMd && last.fluid === fluid) last.bottomMd = bottomMd;
    else influx.push({ topMd, bottomMd, fluid });
  }
  const influxFluids = [...new Set(influx.map(interval => interval.fluid))];
  const tailMd = influx.at(-1)?.bottomMd;
  const inlet = well.active.volume > .001 ? tankDensity(well.active) : undefined;
  const atBit = profile.pipe.at(-1)?.batch.density;
  const atGoal = (value: number | undefined) => value !== undefined && Math.abs(value - well.densityGoal) < .005;
  let stage = t("Замещение в трубах");
  if (p.bopClosed && well.kickCleared && !controlIssue) stage = t("Вымыв завершён");
  else if (p.bopClosed && remainingInflux > .005 && !well.controlledCirculation) stage = t("Вымыв не запущен");
  else if (p.bopClosed && well.controlledCirculation) {
    if (p.timeWarp === 0) stage = t("Циркуляция на паузе");
    else if (!p.controls.pumpsRunning || well.actualFlow <= 0) stage = t("Циркуляция остановлена");
    else if (remainingInflux <= .005) stage = controlIssue ? t("Стабилизация давления") : t("В затрубном пространстве нет остаточного пластового флюида");
    else stage = t("Пластовый флюид поднимается по затрубному пространству");
  }
  else if (p.timeWarp === 0) stage = t("Замещение на паузе");
  else if (well.actualFlow <= 0) stage = t("Циркуляция остановлена");
  else if (well.returnFlow <= 0) stage = t("Выхода раствора на устье нет");
  else if (mudReplaced(well)) stage = t("Замещение раствора завершено");
  else if (atGoal(well.returnDensity) && well.returnFlow > 0) stage = t("На выходе из скважины заданная плотность");
  else if (atGoal(atBit)) stage = t("Замещение в затрубье");
  else if (!atGoal(inlet)) stage = t("Подготовка и прокачка раствора");
  return <div className="drill-circulation">
    {tx(p.bopClosed && <div className="drill-operation-alert">
      <b>{t("ПВО закрыто")}</b>
      <WellControlReadings p={p}/>
      <div className="drill-operation-buttons">
        <ControlledCirculationButton p={p}/>
        <button disabled={p.telemetry.isCompleted || !!controlIssue} onClick={p.onOpenBop}>{t("Открыть ПВО")}</button>
      </div>
    </div>)}
    {tx(p.bopClosed ? <KillSheet p={p}/> : <button onClick={p.onWellControlHelp}>{t("Справка по глушению")}</button>)}
    {tx((well.surfaceHydrocarbonLps ?? 0) > 0 && <p className="drill-operation-alert drill-kill-warning">{t("Углеводороды в открытом возврате · ")}{tx(number(well.surfaceHydrocarbonLps!, 1))}{t(" л/с")}</p>)}
    {tx(reading.lossDepth !== undefined && <p className="drill-operation-alert">{t("Расчётная зона потерь · ")}{tx(number(reading.lossDepth, 0))}{t(" м MD · ")}{tx(reading.lossFormation)}</p>)}
    {tx(deficit > .005 && <p className="drill-operation-alert">{t("В затрубье не хватает ")}{tx(number(deficit, 2))}{t(" м³ до заполнения. Пополнение подаёт раствор в наземные ёмкости.")}</p>)}
    {tx(p.controls.pumpsRunning && (!p.bopClosed || well.controlledCirculation) && inlet === undefined &&
      <p className="drill-operation-alert">{t("Активная ёмкость пуста. ")}{tx(p.equipment.bariteInventoryKg <= 0 && tankDensity(well.returns) < well.densityGoal - 1e-8
        ? t("Для приготовления раствора заданной плотности требуется барит.") : t("Проверьте наличие раствора в приёмной ёмкости."))}</p>)}
    {tx(reading.lowFlow && <p className="drill-operation-alert">{t("Расход вне рабочего диапазона КНБК. Проходка остановлена.")}</p>)}
    <DensityControl p={p}/>
    <dl className="drill-flow-readings" aria-label={t("Фактическая плотность раствора, г/см³")}>
      <div><dt>{t("На входе")}</dt><dd>{tx(showDensity(inlet))}</dd></div>
      <div><dt title={t("Внутри труб перед выходом через долото")}>{t("У долота")}</dt><dd>{tx(showDensity(atBit))}</dd></div>
      <div><dt title={t("Последний раствор, вышедший из скважины")}>{t("На выходе из скважины")}</dt><dd>{tx(showDensity(well.returnDensity))} <small>{t("г/см³")}</small></dd></div>
    </dl>
    <div className="drill-flow-status"><b>{tx(stage)}</b><small>{t("Прокачано ")}{tx(number(well.circulatedM3))}{t(" м³")}</small></div>
    <div className="drill-flow-workspace">
      <div className="drill-flow-chart">
        <CirculationDiagram well={well} bottomMd={depth} profile={profile} influx={influx}/>
        <DensityLegend/>
        {tx(tailMd !== undefined && <div className="drill-influx-reading">
          <b>{tx(influxFluids.map(fluid => <span key={fluid}><span className="drill-influx-swatch" data-fluid={fluid} aria-hidden="true"/> {tx(fluidNames[fluid])}</span>))}</b>
          <small>{t("Нижняя граница притока · ")}{tx(number(tailMd, 1))}{t(" м MD")}</small>
          <small>{t("Остаток · ")}{tx(remainingInflux >= .1 ? number(remainingInflux, 2) + t(" м³") :
            remainingInflux >= .001 ? number(remainingInflux * 1000, 0) + t(" л") : t("< 1 л"))}</small>
        </div>)}
      </div>
      <div className="drill-flow-tanks">
        <dl>
          <div><dt>{t("Активная ёмкость")}</dt><dd><b>{tx(number(well.active.volume))}{t(" м³")}</b><small>{tx(inlet === undefined ? '—' : showDensity(inlet) + t(" г/см³"))}</small></dd></div>
          <div><dt>{t("Приёмная ёмкость")}</dt><dd><b>{tx(number(well.returns.volume))}{t(" м³")}</b><small>{tx(well.returns.volume > .01 ? showDensity(tankDensity(well.returns)) + t(" г/см³") : '—')}</small></dd></div>
          <div><dt title={t("Активная ёмкость и приёмная ёмкость. Δ к начальному объёму.")}>{t("Рабочий объём")}</dt><dd><b>{tx(number(well.active.volume + well.returns.volume, 2))}{t(" м³")}</b><small>Δ {tx(signed(p.telemetry.pitVolumeDelta, 2))}{t(" м³")}</small></dd></div>
          <div><dt>{t("Газ на выходе")}</dt><dd><b>{tx(well.returnFlow > 0 ? number(100 * (well.returnGasFraction ?? 0)) + '%' : '—')}</b></dd></div>
          <div><dt>{t("Приток пластового флюида")}</dt><dd><b>{tx(number(well.influxRateM3h ?? 0, 2))}{t(" м³/ч")}</b></dd></div>
          <div><dt>{t("Запас раствора")}</dt><dd><b>{tx(number(well.reserve.volume))}{t(" м³")}</b></dd></div>
          <div><dt>{t("Запас барита")}</dt><dd><b>{formatBarite(p.equipment.bariteInventoryKg)}{t(" кг")}</b></dd></div>
        </dl>
        <button disabled={p.telemetry.isCompleted} onClick={p.onRefillMud}>{t("Пополнить раствор")}</button>
        <p><small>{t("Поглощено ")}{tx(number(well.lostM3, 2))}{t(" м³")}<br/>{t("Пополнено ")}{tx(number(well.madeUpM3, 2))}{t(" м³")}</small></p>
      </div>
    </div>
    <FormationBalance well={well}/>
  </div>;
}
