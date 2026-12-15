import { t, tx } from "../i18n/index.ts";
import React, { useState } from 'react';
import type { BhaType, TripOptions } from '../types/drilling';

interface TripPipeModalProps {
  installedBha: BhaType;
  requestedBha: BhaType;
  bentSubAngle: number;
  rssOwned: boolean;
  canTrip: boolean;
  exploration?:boolean;coreInstalled?:boolean;
  estimate: (options: TripOptions) => { hours: number; cost: number };
  onSubmit: (options: TripOptions) => void;
  onClose: () => void;
}

export function TripPipeModal(props: TripPipeModalProps) {
  const [bha, setBha] = useState(props.requestedBha);
  const [bend, setBend] = useState(props.bentSubAngle);
  const [replaceBit, setReplaceBit] = useState(props.requestedBha === props.installedBha);
  const [coreBarrel,setCoreBarrel]=useState(!!props.coreInstalled);
  const options = { coreBarrel,bha, bentSubAngle: bend, replaceBit };
  const estimate = props.estimate(options);
  return (
    <div className="dm-modal-backdrop fixed inset-0 z-50 flex items-center justify-center">
      <div role="dialog" aria-modal="true" aria-labelledby="trip-title" className="dm-modal dm-small w-full overflow-y-auto p-5 text-slate-200 space-y-4">
        <h2 id="trip-title" className="font-bold text-lg">{t("СПО и замена КНБК")}</h2>
        <p className="text-sm text-slate-400">{t("Подъём, обслуживание на устье и спуск на прежний забой. Игровое время операции и стоимость начисляются сразу; проходка за это время не увеличивается.")}</p>
        <label className="block text-sm space-y-1">
          <span>{t("Компоновка после СПО")}</span>
          <select value={bha} onChange={e => setBha(e.target.value as BhaType)} className="block w-full rounded border border-slate-600 bg-slate-950 p-2">
            <option value="MOTOR">{t("ВЗД 177.8 мм — ротор / слайд")}</option>
            <option value="RSS" disabled={!props.rssOwned}>{t("РУС 171.5 мм")}{tx(!props.rssOwned ? t(" — требуется покупка") : '')}</option>
          </select>
        </label>
        <label className="block text-sm space-y-1">
          <span>{t("Угол перекоса ВЗД: ")}{tx(bend.toFixed(2))}°</span>
          <input aria-label={t("Угол перекоса ВЗД")} type="range" min="1" max="2.5" step="0.05" value={bend}
            disabled={bha !== 'MOTOR'} onChange={e => setBend(Number(e.target.value))} className="w-full accent-amber-500" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={replaceBit} onChange={e => setReplaceBit(e.target.checked)} />{t("Заменить долото за дополнительную плату")}</label>
        {tx(props.exploration && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={coreBarrel} onChange={e=>setCoreBarrel(e.target.checked)}/>{t("Керноотборная компоновка · установка через СПО")}</label>)}
        <p className="text-sm">{t("Время: ")}<b>{tx(estimate.hours.toFixed(1))}{t(" ч")}</b>{t(" · Стоимость: ")}<b>${tx(Math.round(estimate.cost).toLocaleString('en-US'))}</b></p>
        <p className="text-xs text-slate-400">{t("После возвращения нагрузка будет снята: задайте её заново с учётом новой компоновки. Накопленная усталость колонны сохраняется.")}</p>
        {tx(!props.canTrip && <p role="alert" className="text-sm text-amber-300">{t("СПО недоступно при осложнении, закрытом ПВО или после завершения скважины. Сначала устраните осложнение.")}</p>)}
        <div className="flex justify-end gap-2">
          <button onClick={props.onClose} className="rounded bg-slate-800 px-4 py-2">{t("Отмена")}</button>
          <button disabled={!props.canTrip || (bha === 'RSS' && !props.rssOwned)} onClick={() => props.onSubmit(options)}
            className="rounded bg-amber-500 px-4 py-2 font-bold text-slate-950 disabled:opacity-40">{t("Выполнить СПО")}</button>
        </div>
      </div>
    </div>
  );
}
