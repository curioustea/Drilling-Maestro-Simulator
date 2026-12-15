import { t, tx } from "../../i18n/index.ts";
import React, {useState} from 'react';
import type {DrillingConsoleProps} from './drillingProps';

export function CorePanel({p,onClose}:{p:DrillingConsoleProps;onClose:()=>void}) {
  const core=p.core!,program=p.targetSpec!.coreProgram!;
  const [capacity,setCapacity]=useState<1|3|6>(core.capacity);
  const length=program.bottomTVD-program.topTVD;
  const run=core.run;
  const canStart=!!p.equipment.coreBarrel && !run && !p.telemetry.isCompleted && p.activeIncident==='NONE' && !p.bopClosed
    && p.currentPoint.tvd>=program.topTVD-.02 && p.currentPoint.tvd<program.bottomTVD && p.currentPoint.inclination<=15;
  const close=()=>{p.onAcknowledgeCore?.();onClose();};
  return <div className="dm-modal-backdrop fixed inset-0 z-50 flex items-center justify-center"><section role="dialog" aria-modal="true" aria-label={t("Программа отбора керна")} className="dm-modal dm-medium w-full overflow-y-auto text-slate-200 p-5 space-y-3">
    <header className="flex justify-between gap-3"><h2>{t("Программа отбора керна")}</h2><button onClick={close} aria-label={t("Закрыть отбор керна")}>×</button></header>
    <p>{t("Интервал ")}{tx(program.topTVD.toFixed(1))}–{tx(program.bottomTVD.toFixed(1))}{t(" м TVD · план ")}{tx(length.toFixed(1))}{t(" м. Вертикальный участок перед входом в пласт не менее ")}{tx(program.verticalApproach)}{t(" м, угол в коллекторе ≤")}{tx(program.maxInclination)}°.</p>
    <p>{t("Проходка с отбором керна (завершённые рейсы): ")}<b>{tx(core.covered.toFixed(2))}{t(" м")}</b>{t(" · длина извлечённого керна: ")}<b>{tx(core.recovered.toFixed(2))}{t(" м")}</b>{t(". Рейсов: ")}{tx(core.runs.length)}.</p>
    <p>{tx(p.equipment.coreBarrel?t("Керноотборная компоновка установлена."):t("Сначала завершите S-профиль, дойдите до начала интервала и установите керноотборную компоновку через «СПО / КНБК»."))}</p>
    {tx(core.notice && <p role="status" className="text-amber-300">{tx(core.notice)}</p>)}
    <p className="text-xs text-slate-400">{t("Режимы выбирайте по породе и фактической нагрузке на долоте. Длинный рейс экономит СПО, но усиливает повреждение керна при неподходящем режиме. При сохранности ниже 65% игра предупредит; при 25% — остановит рейс из-за признаков подклинивания. Угол более 15° блокирует отбор.")}</p>
    <div className="grid grid-cols-3 gap-3">{tx((['wob','rpm','flowRate'] as const).map((key,i)=><label key={key}>{tx([t("Нагрузка WOB, т"),t("Частота вращения колонны (RPM)"),t("Расход Q, л/с")][i])}<input aria-label={tx([t("Нагрузка при отборе керна"),t("Обороты при отборе керна"),t("Расход при отборе керна")][i])} type="number" min="0" max={[30,160,55][i]} step={key==='wob'?.5:1} value={p.controls[key]} onChange={e=>p.onUpdateControls({[key]:Math.max(0,Math.min([30,160,55][i],Number(e.target.value)))})} className="block w-full p-2 bg-slate-950 rounded border border-slate-700"/></label>))}</div>
    {tx(run?<div><p>{t("Рейс: ")}{tx(run.fromTVD.toFixed(2))}–{tx(run.toTVD.toFixed(2))}{t(" м · заполнение ")}{tx(run.drilled.toFixed(2))} / {tx(core.capacity)}{t(" м · сохранность ")}{tx(run.quality.toFixed(0))}{t("% · расчётный выход ")}{tx(run.recovered.toFixed(2))}{t(" м.")}</p>
      <button disabled={p.telemetry.isCompleted || p.activeIncident!=='NONE' || p.bopClosed} onClick={p.onRetrieveCore}>{tx(run.drilled>0?t("Завершить рейс и извлечь керн · СПО"):t("Отменить пустой рейс"))}</button>
    </div>:<label>{t("Длина рейса")}<select aria-label={t("Длина рейса отбора керна")} value={capacity} onChange={e=>setCapacity(Number(e.target.value) as 1|3|6)} className="ml-3 p-2 bg-slate-950 rounded"><option value="1">{t("1 м")}</option><option value="3">{t("3 м")}</option><option value="6">{t("6 м")}</option></select><button disabled={!canStart} onClick={()=>{p.onStartCoreRun?.(capacity);onClose();}} className="ml-3">{t("Начать рейс · 10×")}</button></label>)}
    <div className="space-y-1">{tx(core.runs.map((r,i)=><p key={i} className="text-xs">{t("Рейс ")}{tx(i+1)}: {tx(r.fromTVD.toFixed(2))}–{tx(r.toTVD.toFixed(2))}{t(" м · длина извлечённого керна ")}{tx(r.recovered.toFixed(2))}{t(" м · сохранность ")}{tx(r.quality.toFixed(0))}%{tx(r.jammed?t(" · подклинивание керна в керноприёмнике"):'')}</p>))}</div>
    {tx(core.runs.length>0 && !p.telemetry.isCompleted && <p className="text-xs text-slate-400">{t("После СПО нагрузка снята: задайте её перед следующим рейсом. Скважина завершится после отбора всего интервала и извлечения последнего керна. Горизонтальная проходка не требуется.")}</p>)}
    <button onClick={close}>{t("Вернуться к пульту")}</button>
  </section></div>;
}
