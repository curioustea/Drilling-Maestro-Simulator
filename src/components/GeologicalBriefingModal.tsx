import { t, tx } from "../i18n/index.ts";
import {ExplorationBriefing} from './ExplorationBriefing';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { LocationScenario, WellTargetSpec } from '../types/drilling';
import { PressurePrognosisPanel } from './PressurePrognosisPanel';
import { DensityLegend } from './drilling/CirculationPanel';
import { plannedMudVolume } from '../simulation/wellHydraulics';
import { Target, Compass, Layers, ShieldAlert, Award, Sliders, CheckCircle, X, AlertTriangle } from 'lucide-react';

interface GeologicalBriefingModalProps {
  isOpen: boolean;
  onClose: () => void;
  scenario: LocationScenario;
  targetSpec: WellTargetSpec;
}

export const GeologicalBriefingModal: React.FC<GeologicalBriefingModalProps> = ({
  isOpen,
  onClose,
  scenario,
  targetSpec,
}) => {
  if (!isOpen) return null;
  const hydraulicProgram = scenario.hydraulics;
  if (hydraulicProgram?.verticalTarget !== undefined) {
    const verticalTarget = hydraulicProgram.verticalTarget;
    const startingVolume = plannedMudVolume(hydraulicProgram, hydraulicProgram.startingDepth);
    const assumedShoe = (hydraulicProgram.startingDepth + verticalTarget) / 2;
    const finalVolume = plannedMudVolume(hydraulicProgram, verticalTarget, assumedShoe);
    return <div className="dm-modal-backdrop fixed inset-0 z-50 flex items-center justify-center">
      <section role="dialog" aria-modal="true" aria-label={t("Задание учебной скважины")}
        className="dm-modal dm-wide w-full flex flex-col overflow-hidden">
        <header className="dm-modal-header"><h2 className="font-bold text-slate-100">{t("Учебная скважина · крепление")}</h2></header>
        <div className="dm-modal-body p-5 space-y-4 text-sm text-slate-200">
          <p>{t("Начинаете на ")}{tx(hydraulicProgram.startingDepth)}{t(" м TVD. Добурите вертикальную скважину до ")}{tx(verticalTarget)}{t(" м. В вашем распоряжении одна промежуточная колонна.")}</p>
          <p>{t("Начальное долото ")}{tx((hydraulicProgram.surfaceCasing.nextBitM * 1000).toFixed(1))}{t(" мм. После крепления колонной ")}{tx((hydraulicProgram.casing[0].outsideM * 1000).toFixed(1))}{t(" мм — долото ")}{tx((hydraulicProgram.casing[0].nextBitM * 1000).toFixed(1))}{t(" мм. Выбор глубины башмака за вами.")}</p>
          <p>{t("Рабочий объём по контуру на старте около ")}{tx(Math.round(startingVolume))}{t(" м³. Для конечной секции порядок ")}{tx(Math.round(finalVolume / 10) * 10)}{t(" м³, в зависимости от глубины спуска обсадной колонны. Резерв ")}{tx(hydraulicProgram.reserveM3)}{t(" м³ отдельно.")}</p>
          <PressurePrognosisPanel scenario={scenario}/>
          <details><summary className="cursor-pointer text-cyan-300">{t("Как пользоваться схемой циркуляции")}</summary>
            <p className="mt-2">{t("Задайте плотность и следите за показаниями входа и возврата. Новый раствор идёт вниз внутри труб и возвращается по затрубью. Для замещения без углубления снимите нагрузку и оставьте циркуляцию.")}</p>
            <p className="mt-2">{t("Во вкладке «Крепление» откройте «График давлений», чтобы сравнить глубины башмака. Спуск подтверждается на текущем забое.")}</p>
            <DensityLegend/>
          </details>
        </div>
        <footer className="dm-modal-footer text-right"><button onClick={onClose} className="px-4 py-2 rounded bg-amber-400 font-semibold text-slate-950">{t("Принять задание")}</button></footer>
      </section>
    </div>;
  }
  if (targetSpec.purpose==='EXPLORATION') return <ExplorationBriefing scenario={scenario} target={targetSpec} onClose={onClose}/>;

  const targetX=targetSpec.targetEast<0?70:96;
  return (
    <div className="dm-modal-backdrop fixed inset-0 z-50 flex items-center justify-center">
      <div role="dialog" aria-modal="true" aria-label={t("План-программа на бурение")} className="dm-modal dm-wide w-full overflow-hidden flex flex-col">
        {/* Header */}
        <div className="dm-modal-header">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold uppercase tracking-wider">{t("ПЛАН-ПРОГРАММА НА БУРЕНИЕ")}</span>
                <span className="text-xs text-slate-500 font-mono">{t("Скважина ")}{tx(targetSpec.wellNumber)}{t(" · задание ")}{tx(targetSpec.seed)}</span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-slate-100 font-mono tracking-tight mt-0.5">
                {tx(scenario.name)} · {tx(scenario.targetHorizon)}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label={t("Закрыть задание")} className="dm-close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content body with custom scroll */}
        <div className="dm-modal-body p-5 sm:p-6 space-y-6 text-xs text-slate-300">
          {/* Section 1: Strict Target Well Requirements */}
          <div>
            <h3 className="text-xs font-mono font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2 mb-3">
              <Compass className="w-4 h-4" />{t("1. ЖЕСТКИЕ ТРЕБОВАНИЯ К ПРОФИЛЮ СКВАЖИНЫ (ГЕОЛОГИЧЕСКИЙ ЗАКАЗ)")}</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 font-mono">
              <div className="p-3 rounded-xl bg-slate-850 border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase">{t("Точка набора (KOP)")}</div>
                <div className="text-sm font-bold text-slate-100 mt-1">{t("не выше ")}{tx(targetSpec.kopDepthTVD)}{t(" м")}</div>
                <div className="text-[10px] text-emerald-400 mt-1">{t("Запрет раннего набора угла")}</div>
              </div>

              <div className="p-3 rounded-xl bg-slate-850 border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase">{t("Цель на кровле пласта")}</div>
                <div className="text-sm font-bold text-amber-400 mt-1">{t("Ширина ")}{tx(targetSpec.targetDiameter)}{t(" м (±")}{tx((targetSpec.targetDiameter / 2).toFixed(0))}{t(" м)")}</div>
                <div className="text-[10px] text-slate-400 mt-1">{t("Кровля: H=")}{tx(targetSpec.targetTVD.toFixed(0))}{t("м, E=")}{tx(targetSpec.targetEast.toFixed(0))}{t("м")}</div>
              </div>

              <div className="p-3 rounded-xl bg-slate-850 border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase">{t("Зенитный угол входа в пласт")}</div>
                <div className="text-sm font-bold text-sky-400 mt-1">{t("не менее ")}{tx(targetSpec.minLandingInclination)}°
                </div>
                <div className="text-[10px] text-slate-400 mt-1">{t("Фиксируется строго в точке 1-го входа")}</div>
              </div>

              <div className="p-3 rounded-xl bg-slate-850 border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase">{t("Продуктивный интервал")}</div>
                <div className="text-sm font-bold text-emerald-400 mt-1">
                  {tx(targetSpec.targetHorizontalMD)}{t(" м")}</div>
                <div className="text-[10px] text-slate-400 mt-1">{t("Отсчет от 1-го входа; в продукт. части")}</div>
              </div>
            </div>

            {/* Visual Schematic Diagram of Target Profile */}
            <div className="mt-3.5 p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col md:flex-row items-center gap-4 font-mono">
              {/* SVG Profile Preview */}
              <div className="w-full md:w-60 h-36 bg-slate-900/90 rounded-lg border border-slate-800 p-2 flex items-center justify-center relative shrink-0">
                <svg viewBox="0 0 200 130" className="w-full h-full">
                  {/* Grid lines */}
                  <line x1="15" y1="15" x2="190" y2="15" stroke="#334155" strokeDasharray="2,2" strokeWidth="0.8" />
                  <line x1="15" y1="108" x2="190" y2="108" stroke="#f59e0b" strokeWidth="1.5" />
                  <rect x="15" y="108" width="175" height="16" fill="#f59e0b" fillOpacity="0.12" />

                  {/* Surface Rig mark */}
                  <rect x="86" y="8" width="8" height="7" fill="#64748b" />
                  <text x="90" y="7" textAnchor="middle" fill="#94a3b8" fontSize="7" fontFamily="monospace">{t("Устье")}</text>

                  {/* Compass directions */}
                  <text x="18" y="24" fill="#38bdf8" fontSize="7" fontFamily="monospace">{t("← Запад")}</text>
                  <text x="175" y="24" fill="#f59e0b" fontSize="7" fontFamily="monospace">{t("Восток →")}</text>
                  <text x="18" y="104" fill="#f59e0b" fontSize="7" fontFamily="monospace">{t("Кровля пласта")}</text>

                  {tx(targetSpec.profileType === 'TURN_BACK' ? (
                    <>
                      {/* S-turn curve kicking off to West, then deep turn right to East */}
                      <path
                        d={targetSpec.targetEast<0?"M90,15 L90,32 Q90,48 40,62 Q20,88 35,96 Q48,108 70,108 L155,108":"M 90,15 L 90,32 Q 90,48 58,62 Q 44,74 54,88 Q 66,102 96,108 L 155,108"}
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                      {/* West kickoff annotation */}
                      <circle cx="50" cy="72" r="3" fill="#38bdf8" />
                      <text x="50" y="82" textAnchor="middle" fill="#38bdf8" fontSize="6.5" fontFamily="monospace">
                        -{tx(targetSpec.recommendedWestOffset ?? 90)}{t("м")}</text>

                      {/* Landing window target */}
                      <circle cx={targetX} cy="108" r="4" fill="#10b981" />
                      <line x1={targetX} y1="100" x2={targetX} y2="116" stroke="#ffffff" strokeWidth="1.5" />
                      <text x={targetX+4} y="102" fill="#10b981" fontSize="7" fontWeight="bold" fontFamily="monospace">{t("Цель")}</text>
                    </>
                  ) : (
                    <>
                      {/* Classic J-profile curving right to East */}
                      <path
                        d="M 90,15 L 90,52 Q 90,85 130,105 Q 145,108 180,108"
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                      {/* Landing window target */}
                      <circle cx="150" cy="108" r="4" fill="#10b981" />
                      <line x1="150" y1="100" x2="150" y2="116" stroke="#ffffff" strokeWidth="1.5" />
                      <text x="154" y="102" fill="#10b981" fontSize="7" fontWeight="bold" fontFamily="monospace">{t("Цель")}</text>
                    </>
                  ))}
                </svg>
              </div>

              {/* Text Description of Profile */}
              <div className="flex-1 flex flex-col gap-1.5 font-mono">
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${
                    targetSpec.profileType === 'TURN_BACK'
                      ? 'bg-sky-950/80 text-sky-300 border-sky-500/40'
                      : 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                  }`}>
                    {tx(targetSpec.profileType === 'TURN_BACK' ? t("ПРОФИЛЬ: С ОБРАТНЫМ ОТХОДОМ") : t("ПРОФИЛЬ: СТАНДАРТНЫЙ НАКЛОННО-НАПРАВЛЕННЫЙ (J-ОБРАЗНЫЙ)"))}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {tx(targetSpec.profileType === 'TURN_BACK' ? (
                    <>{t("Цель расположена вблизи устья или западнее него (")}<b className="text-amber-300">{tx(targetSpec.targetEast)}{t(" м")}</b>{t("). Для выполнения требования входа в пласт под углом ")}<b className="text-sky-300">≥ {tx(targetSpec.minLandingInclination)}°</b>{t(" предусмотрен ")}<b className="text-sky-400">{t("обратный отход на запад")}</b>{t(" (ориентир ~")}{tx(targetSpec.recommendedWestOffset ?? 90)}{t(" м, обязательного минимума нет), затем разворот через вертикаль на восток для пологого захода в коллектор. Восточное направление при первом входе обязательно, в том числе при отрицательной координате цели. Точка KOP установлена выше (")}<b className="text-slate-100">{tx(targetSpec.kopDepthTVD)}{t(" м")}</b>{t(") для обеспечения достаточного вертикального запаса маневра.")}</>
                  ) : (
                    <>{t("Цель имеет достаточный естественный отход на восток (")}<b className="text-amber-300">{tx(targetSpec.targetEast)}{t(" м")}</b>{t("). Скважина сооружается классическим набором угла вправо (на восток) после прохождения допустимой точки набора кривизны KOP (")}<b className="text-slate-100">{tx(targetSpec.kopDepthTVD)}{t(" м")}</b>).
                    </>
                  ))}
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Geological Stratigraphy & Gradient Windows */}
          <div>
            <h3 className="text-xs font-mono font-bold text-sky-400 uppercase tracking-wider flex items-center gap-2 mb-2">
              <Layers className="w-4 h-4" />{t("2. ГРАДИЕНТЫ ДАВЛЕНИЙ И ГЕОЛОГИЧЕСКИЙ РАЗРЕЗ")}</h3>
            {tx(scenario.layers.some(layer => layer.pressurePrognosis) ? <PressurePrognosisPanel scenario={scenario}/> : <>
            <p className="text-[11px] text-slate-400 mb-2">{t("Подбирайте плотность бурового раствора так, чтобы гидростатика находилась в допустимом окне плотности раствора:")}{tx(' ')}
              <span className="text-amber-300 font-mono font-semibold">{t("ρ_обвалов < ρ_раствора < ρ_гидроразрыва")}</span>.
            </p>

            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="bg-slate-850 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="p-2 sm:p-2.5">{t("Интервал (м)")}</th>
                    <th className="p-2 sm:p-2.5">{t("Свита / Литология")}</th>
                    <th className="p-2 sm:p-2.5 text-center">{t("Град. пласт. (г/см³)")}</th>
                    <th className="p-2 sm:p-2.5 text-center">{t("Град. обвалов")}</th>
                    <th className="p-2 sm:p-2.5 text-center">{t("Град. разрыва")}</th>
                    <th className="p-2 sm:p-2.5 text-right">{t("Опт. плотность")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {tx(scenario.layers.map((layer) => (
                    <tr
                      key={layer.name}
                      className={layer.isReservoir ? 'bg-amber-500/10 font-semibold' : ''}
                    >
                      <td className="p-2 sm:p-2.5 text-slate-300">
                        {tx(layer.topDepth)} – {tx(layer.bottomDepth)}
                      </td>
                      <td className="p-2 sm:p-2.5">
                        <span className={layer.isReservoir ? 'text-amber-400' : 'text-slate-200'}>
                          {tx(layer.name)}
                        </span>
                        {tx(layer.isReservoir && (
                          <span className="ml-2 text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300">{t("★ ЦЕЛЬ")}</span>
                        ))}
                      </td>
                      <td className="p-2 sm:p-2.5 text-center text-slate-300">
                        {tx(layer.porePressureGrad.toFixed(2))}
                      </td>
                      <td className="p-2 sm:p-2.5 text-center text-amber-400">
                        {tx(layer.collapseGrad.toFixed(2))}
                      </td>
                      <td className="p-2 sm:p-2.5 text-center text-rose-400">
                        {tx(layer.fracGrad.toFixed(2))}
                      </td>
                      <td className="p-2 sm:p-2.5 text-right text-emerald-400 font-bold">
                        {tx(((layer.collapseGrad + layer.fracGrad) / 2).toFixed(2))}{t(" г/см³")}</td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>

            </>)}
          </div>

          {/* Section 3: Controls Guide & Bit Physics */}
          <div>
            <h3 className="text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-2 mb-3">
              <Sliders className="w-4 h-4" />{t("3. ЭКСПРЕСС-ЭКСКУРС ПО УПРАВЛЕНИЮ И ТЕХНОЛОГИИ")}</h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] leading-relaxed">
              <div className="p-3 rounded-xl bg-slate-850 border border-slate-800 space-y-1.5">
                <span className="font-bold text-slate-100 font-mono">{t("Способы бурения и 2D отклонитель:")}</span>
                <p className="text-slate-400">
                  • <b>{t("РОТОР:")}</b>{t(" Вращение всей колонны. Ротор автоматически активен при бурении ротором или РУС.")}</p>
                <p className="text-slate-400">
                  • <b>{t("СЛАЙД (ВЗД):")}</b>{t(" Бурение забойным двигателем без вращения колонны. В 2D доступны два положения:")}<span className="text-amber-400">{t(" ▲ Набор угла (0°)")}</span>{t(" и ")}<span className="text-sky-400">{t("▼ Снижение зенитного угла (180°)")}</span>.
                </p>
                <p className="text-slate-400">
                  • <b>{t("РУС (RSS):")}</b>{t(" Роторно-управляемая система позволяет набирать и стабилизировать зенитный угол непрерывно вращая колонну.")}</p>
                <p className="text-slate-400">
                  • <b>{t("Зум к цели:")}</b>{t(" При приближении к цели включается режим ")}<i>{t("«Зум к цели»")}</i>{t(" (долото и цель на кровле пласта), позволяющий точнее контролировать вход в целевой интервал.")}</p>
              </div>

              <div className="p-3 rounded-xl bg-slate-850 border border-slate-800 space-y-1.5">
                <span className="font-bold text-slate-100 font-mono">{t("Особые эффекты и подбор параметров:")}</span>
                <p className="text-slate-400">
                          • <b>{t("Потери осевой нагрузки при угле >90°:")}</b>{t(" При бурении восходящего участка ствола фактическая нагрузка на долото может снижаться. Контролируйте её передачу и риск потери продольной устойчивости бурильной колонны.")}</p>
                <p className="text-slate-400">
                          • <b>{t("Оптимальные режимы:")}</b>{t(" Подбирайте WOB, RPM и расход насоса под породу на забое. Недостаточный расход ухудшает очистку забоя, а превышение рекомендуемых параметров может снижать МСП и увеличивать износ.")}</p>
                <p className="text-slate-400">
                  • <b>{t("Осыпи и поглощения:")}</b> {tx(scenario.layers.some(layer => layer.pressurePrognosis)
                    ? t("Пользуйтесь проектными градиентами с учётом их неопределённости. Устойчивость стенок и начало потерь уточняйте по моменту, давлению, расходу на выходе и объёму в ёмкостях. Поглощение возможно до гидроразрыва.")
                    : t("Не держите плотность раствора ниже градиента обвалов и выше градиента гидроразрыва."))}
                </p>
              </div>
            </div>
          </div>

          {/* Section 4: KPI Scoring System */}
          <div>
            <h3 className="text-xs font-mono font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2 mb-3">
              <Award className="w-4 h-4" />{t("4. КРИТЕРИИ KPI ДЛЯ ПОЛУЧЕНИЯ 100 БАЛЛОВ")}</h3>

            <div className="p-3 rounded-xl bg-slate-850 border border-slate-800 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center font-mono">
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-left">
                  <div className="text-[10px] text-slate-400 uppercase">{t("1. Попадание в цель")}</div>
                  <div className="text-base font-bold text-amber-400 mt-0.5">{t("до 25 б.")}</div>
                  <div className="text-[10px] text-slate-400 mt-1 leading-snug">{t("Строго в точке 1-го входа на кровле пласта. В пределах цели = ")}<b>{t("25 б.")}</b>
                  </div>
                  <div className="text-[9px] text-amber-300/80 mt-1">{t("Штраф за отклонение от цели нелинейный: +5м (-5%), +10м (-15%), +20м (-40%), ≥40м (0 б).")}</div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-left">
                  <div className="text-[10px] text-slate-400 uppercase">{t("2. Угол захода")}</div>
                  <div className="text-base font-bold text-sky-400 mt-0.5">{t("до 15 б.")}</div>
                  <div className="text-[10px] text-slate-400 mt-1 leading-snug">{t("Оценивается строго в точке 1-го входа. Требуется ")}<b>≥ {tx(targetSpec.minLandingInclination)}°</b>.
                  </div>
                  <div className="text-[9px] text-sky-300/80 mt-1">{t("Последующая проводка не влияет на этот показатель.")}</div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-left">
                  <div className="text-[10px] text-slate-400 uppercase">{t("3. Проходка в продукт. части")}</div>
                  <div className="text-base font-bold text-emerald-400 mt-0.5">{t("до 35 б.")}</div>
                  <div className="text-[10px] text-slate-400 mt-1 leading-snug">{t("Проектная длина ")}<b>{tx(targetSpec.targetHorizontalMD)}{t(" м")}</b>{t(" отсчитывается с момента 1-го попадания в пласт.")}</div>
                  <div className="text-[9px] text-emerald-300/80 mt-1">{t("В зачет идут только метры в продуктивной части пласта. Выходы в кровлю/подошву не оплачиваются.")}</div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-left">
                  <div className="text-[10px] text-slate-400 uppercase">{t("4. Безаварийность")}</div>
                  <div className="text-base font-bold text-indigo-400 mt-0.5">{t("до 25 б.")}</div>
                  <div className="text-[10px] text-slate-400 mt-1 leading-snug">{t("Прозрачная разбивка на 4 фактора:")}</div>
                  <div className="text-[9px] text-indigo-300/80 mt-1 space-y-0.5">
                    <div>{t("• Бюджет: ")}<b>{t("10 б.")}</b></div>
                    <div>{t("• Без ГНВП: ")}<b>{t("5 б.")}</b></div>
                    <div>{t("• Без прихватов: ")}<b>{t("5 б.")}</b></div>
                    <div>{t("• Без осыпей/поглощений: ")}<b>{t("5 б.")}</b></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="dm-modal-footer flex items-center justify-between gap-4">
          <div className="text-[11px] font-mono text-slate-400 hidden sm:block">{t("Кнопка справки и геол. задания всегда доступна на верхней панели.")}</div>
          <button
            onClick={onClose}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-mono font-bold shadow-lg shadow-amber-500/20 transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <CheckCircle className="w-4 h-4" />
            <span>{t("ПРИНЯТЬ ЗАДАНИЕ · ОСТАВИТЬ НА ПАУЗЕ")}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
