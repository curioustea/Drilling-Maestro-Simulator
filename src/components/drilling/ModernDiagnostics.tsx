import { t as tr, tx, numberLocale } from "../../i18n/index.ts";
import React from 'react';
import type { DrillingConsoleProps } from './drillingProps';
import { UI_SETTINGS } from '../../config/ui';
import { StickingRiskActions } from './StickingRiskActions';
import { ControlledCirculationButton, WellControlReadings } from './CirculationPanel';

export function getDiagnosticStatus(p: DrillingConsoleProps) {
  if (p.telemetry.isCompleted) return { title: tr("Скважина завершена"), critical: false, kind: 'complete' };
  const incidentTitles = { KICK: tr("ГНВП: приток в скважину"), CAVING: tr("Осыпи и обвалы"), MUD_LOSS: tr("Поглощение раствора"), STICKING: tr("Прихват колонны"), PIPE_BREAK: tr("Обрыв колонны"), BIT_BURNOUT: tr("Долото изношено") };
  if (p.activeIncident !== 'NONE') return { title: incidentTitles[p.activeIncident], critical: true, kind: p.activeIncident };
  if (p.completionIssue) return { title: tr("Проектная глубина достигнута"), critical: false, kind: 'completion-blocked' };
  if (p.telemetry.rigCapacityExceeded) return { title: tr("Достигнут предел 6000 м"), critical: true, kind: 'capacity' };
  if (p.telemetry.torqueOverload) return { title: tr("Перегрузка привода по крутящему моменту"), critical: true, kind: 'rotary' };
  if (p.telemetry.motorStalled) return { title: tr("Остановка ВЗД при перегрузке"), critical: true, kind: 'motor' };
  if (p.hydraulicsDisplay?.lowFlow) return { title: tr("Расход вне диапазона КНБК"), critical: false, kind: 'flow' };
  if (p.telemetry.resistanceState === 'AXIAL_STALL') return { title: tr("Нагрузка не доходит до долота"), critical: true, kind: 'axial' };
  if (p.telemetry.isPipeBuckling) return { title: tr("Потеря продольной устойчивости (изгиб) и накопление усталости"), critical: false, kind: 'buckling' };
  if (p.telemetry.resistanceState === 'WEIGHT_LIMIT') return { title: tr("Нагрузка ограничена весом текущей колонны"), critical: false, kind: 'weight' };
  if (p.telemetry.bitWear >= 100) return { title: tr("Долото изношено: требуется СПО"), critical: false, kind: 'bit' };
  if (p.bopClosed) return { title: tr("ПВО закрыто"), critical: false, kind: 'bop' };
  if (p.stickingRisk >= 40) return { title: tr("Растёт риск прихвата: {0}%", p.stickingRisk.toFixed(0)), critical: false, kind: 'sticking-risk' };
  if (p.telemetry.spp > UI_SETTINGS.sppReferenceMpa) return { title: tr("SPP выше ориентира {0} МПа", UI_SETTINGS.sppReferenceMpa), critical: false, kind: 'spp' };
  return { title: p.timeWarp === 0 ? tr("Пауза") : tr("Бурение"), critical: false, kind: 'normal' };
}

export function ModernDiagnostics({ p, onClose }: { p: DrillingConsoleProps; onClose: () => void }) {
  const { telemetry: t, controls: c, activeIncident: incident } = p;
  const layer = p.currentLayer ?? p.scenario.layers[0];
  const status = getDiagnosticStatus(p);
  const disabled = t.isCompleted;
  const fluid = p.fluidIncidents;
  return <section className={`drill-diagnostics ${status.critical ? 'is-critical' : ''}`} data-tour-target="diagnostics" aria-label={tr("Состояние скважины и действия")}>
    <header><div>{tx(status.critical && <span className="drill-diagnostic-kind">{tx(incident !== 'NONE' ? tr("ОСЛОЖНЕНИЕ") : tr("ОСТАНОВКА ПРОХОДКИ"))}</span>)}<h2>{tx(status.title)}</h2></div><button onClick={onClose} aria-label={tr("Закрыть диагностику")}>×</button></header>
    <div className="drill-diagnostics-content">
      {tx((fluid?.kick || incident === 'KICK') && p.hydraulics ? <>
        <p>{tr("В стволе зарегистрирован приток пластового флюида. После герметизации следите за устьевым давлением и ходом вымыва в схеме циркуляции.")}</p>
        <div className="drill-actions">{tx(!p.bopClosed
          ? <button onClick={p.onCloseBop}>{tr("Закрыть ПВО")}</button>
          : <ControlledCirculationButton p={p}/>)}</div>
      </> : incident === 'KICK' && <><p>{tr("Гидростатическое давление ниже пластового. Изменение объёма раствора в ёмкостях: ")}{tx(t.pitVolumeDelta.toFixed(2))}{tr(" м³, расход на выходе: ")}{tx(t.flowOutPercent.toFixed(0))}{tr("%. Закройте ПВО и утяжелите раствор до безопасного уровня.")}</p><div className="drill-actions">{tx(!p.bopClosed ? <button onClick={p.onCloseBop}>{tr("Закрыть ПВО")}</button> : <><button disabled={p.equipment.bariteInventoryKg < 1000} onClick={() => p.onAddBarite(1000)}>{tr("+1 т барита")}</button><button onClick={p.onOpenBop}>{tr("Открыть ПВО")}</button></>)}</div></>)}
      {tx(incident === 'CAVING' && <><p>{tx(layer.pressurePrognosis ? tr("Наблюдается потеря устойчивости стенок. Величина осыпей (игровой показатель): {0}%. При подборе плотности учитывайте проектные давления, расход и состояние ствола.", t.cavingSeverity.toFixed(0)) : tr("Величина осыпей (игровой показатель): {0}%. Устойчивость стенок нарушена либо ствол ещё не очищен.", t.cavingSeverity.toFixed(0)))}</p><p>{tr("Сначала восстановите устойчивость стенок скважины подбором плотности. Проработка разгружает долото, включает вращение и выполняет 10 минут промывки без углубления. Нужны включённые насосы и расход не ниже рекомендуемого; при продолжающемся обрушении очистить ствол не получится.")}</p><div className="drill-actions"><button disabled={p.equipment.bariteInventoryKg < 500} onClick={() => p.onAddBarite(500)}>{tr("+500 кг барита")}</button><button disabled={p.bopClosed || !c.pumpsRunning || c.flowRate < layer.optimalParams.optimalFlow[0]} onClick={p.onWorkString}>{tr("Проработка · 10 мин")}</button></div></>)}
      {tx(incident === 'MUD_LOSS' && <><p>{tx(layer.pressurePrognosis ? tr("Снижается объём раствора в ёмкостях, расход на выходе {0}%. Возможны потери в проводящие интервалы; само поглощение ещё не доказывает гидроразрыв. Сопоставьте плотность с проектом и уменьшайте репрессию с контролем показаний.", t.flowOutPercent.toFixed(0)) : tr("Плотность превысила градиент гидроразрыва {0} г/см³. Снижайте плотность с учётом пластового давления и устойчивости стенок.", layer.fracGrad.toFixed(2)))}</p><button onClick={() => p.onUpdateControls({ mudDensity: Math.max(1.05, Number((c.mudDensity - .05).toFixed(2))) })}>{tr("Снизить плотность на 0,05")}</button></>)}
      {tx(fluid?.loss && incident !== 'MUD_LOSS' && <p>{tr("Одновременно продолжается поглощение · ")}{tx(t.mudLossRate.toFixed(1))}{tr(" м³/ч.")}</p>)}
      {tx(fluid?.caving && incident !== 'CAVING' && <p>{tr("В стволе остаются осыпи · ")}{tx(t.cavingSeverity.toFixed(0))}%.</p>)}
      {tx(incident === 'STICKING' && <><p>{tr("Колонна прижата к фильтрационной корке. Освобождение: ")}{tx(Math.max(0, 100 - p.incidentSeverity).toFixed(0))}{tr("%. Каждый цикл расхаживания продвигает освобождение и занимает 15 минут. Не снижайте плотность ценой потери устойчивости стенок. После освобождения долото разгружается, включается ротор; нагрузку задайте заново.")}</p><div className="drill-actions"><button disabled={p.bopClosed} onClick={p.onWorkString}>{tr("Расхаживать · 15 мин")}</button><button disabled={p.bopClosed} onClick={p.onSpotOilPill}>{tr("Нефтяная ванна · $18 000 · 6 ч")}</button></div></>)}
      {tx(incident === 'PIPE_BREAK' && <><p>{tr("Достигнут предел усталости колонны. Для возобновления проходки требуются ловильные работы.")}</p><button onClick={p.onPerformFishingJob}>{tr("Ловильные работы · $250 000 · 24 ч")}</button></>)}
      {tx(incident === 'BIT_BURNOUT' && <p>{tr("Долото изношено. Проверьте состояние инструмента перед следующей операцией СПО.")}</p>)}
      {tx(status.kind === 'weight' && <p><b>{tr("Нагрузка ограничена весом текущей колонны.")}</b>{tr(" Вы задали ")}<b>{tx(c.wob)}{tr(" т")}</b>{tr(", но сейчас на долото можно разгрузить около ")}<b>{tx(t.effectiveDownholeWob)}{tr(" т")}</b>{tr(": на этой глубине сама колонна весит меньше, чем требуемая нагрузка. Бурение продолжается. По мере углубления доступная нагрузка увеличится.")}</p>)}
      {tx(status.kind === 'axial' && <><p>{tr("Проходка остановлена без прихвата. Вращение снижает осевое сопротивление; Раствор на углеводородной основе (РУО) улучшает смазку. Подбирайте нагрузку с учётом риска изгиба. Досрочное завершение доступно в отчёте.")}</p>{tx(c.steeringMode === 'SLIDE' && <button onClick={() => p.onUpdateControls({ steeringMode: 'ROTARY' })}>{tr("Перейти на ротор")}</button>)}</>)}
      {tx((status.kind === 'rotary' || status.kind === 'motor') && <><p>{tr("Требуется на долоте: ")}{tx(t.bitTorqueRequired.toFixed(1))}{tr(" кН·м. Доступно: ")}{tx(t.availableBitTorque.toFixed(1))}{tr(" кН·м. Сопротивление от трения: ")}{tx(t.wallTorque.toFixed(1))}{tr(" кН·м. Снизьте нагрузку; при перегрузке поверхностного привода также могут помочь РУО и СВП.")}</p><button onClick={() => p.onUpdateControls({ wob: Math.max(0, Math.round(c.wob * .8 * 2) / 2) })}>{tr("Снизить заданную нагрузку на 20%")}</button></>)}
      {tx(t.isPipeBuckling && <p className="drill-warning">{tr("Нагрузка на устье выше 25 т. Обороты в режиме накопления усталости: ")}{tx(t.fatigueRevolutions)} / {tx(t.fatigueRevolutionsLimit)}{tr(". Продолжение вращения в этом режиме приведёт к обрыву колонны. Снизьте WOB.")}</p>)}
      {tx(status.kind === 'capacity' && <p>{tr("Достигнут предел установки — 6000 м MD. Откройте отчёт, чтобы завершить скважину и зафиксировать фактически заработанные баллы.")}</p>)}
      {tx(status.kind === 'spp' && <p>{tx(UI_SETTINGS.sppReferenceMpa)}{tr(" МПа — информационный ориентир прибора. Автоматическое отключение насоса по этому значению в текущей физике не моделируется. Проверьте расход, плотность и наличие осыпей.")}</p>)}
      {tx(status.kind === 'flow' && <p>{tr("Бурение возобновится при рабочем расходе установленной КНБК. Промывка с меньшим расходом доступна.")}</p>)}
      {tx(status.kind === 'bit' && <button onClick={() => p.onTripPipe()}>{tr("Открыть СПО для замены долота")}</button>)}
      {tx(p.wellControlStatus && !disabled && <div className="drill-operation-alert">
        <WellControlReadings p={p}/>
        <button disabled={!!p.wellControlStatus.issue} onClick={p.onOpenBop}>{tr("Открыть ПВО")}</button>
      </div>)}
      {tx(status.kind === 'bop' && !p.wellControlStatus && <><p>{tr("Проходка при закрытом ПВО остановлена. Контролируйте плотность, газ и объём в ёмкостях перед открытием.")}</p><button onClick={p.onOpenBop}>{tr("Открыть ПВО")}</button></>)}
      {tx(status.kind === 'complete' && <p>{tr("Результат скважины зафиксирован. Итоговые баллы и расходы доступны в отчёте.")}</p>)}
      {tx(status.kind === 'completion-blocked' && <p>{tx(p.completionIssue)}</p>)}
      {tx(status.kind === 'normal' && <p>{tr("Следите за фактической нагрузкой, давлением и моментом, расходом на выходе и объёмом в ёмкостях.")}</p>)}
      {tx(status.kind === 'sticking-risk' && <StickingRiskActions p={p} onContinue={onClose}/>)}
      <dl><div><dt>{tr("Осевое сопротивление")}</dt><dd>{tx(t.axialDrag.toFixed(2))}{tr(" т")}</dd></div><div><dt>{tr("Потери осевой нагрузки")}</dt><dd>{tx(t.wallFrictionDrag)}%</dd></div><div><dt>{tr("Запас барита")}</dt><dd>{tx(p.equipment.bariteInventoryKg.toLocaleString(numberLocale(), { maximumFractionDigits: 0 }))}{tr(" кг")}</dd></div></dl>
      <div className="drill-actions"><button disabled={disabled} onClick={p.onOpenStore}>{tr("Оборудование для покупки")}</button><button disabled={disabled || p.bopClosed || incident !== 'NONE'} onClick={() => p.onTripPipe()}>{tr("СПО / КНБК")}</button></div>
    </div>
  </section>;
}
