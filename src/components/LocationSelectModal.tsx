import { t, tx } from "../i18n/index.ts";
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {useState} from 'react';
import { LocationScenario, ProjectOptions, WellPurpose, WellProfile } from '../types/drilling';
import { DRILLING_SCENARIOS } from '../simulation/locations';
import { X, MapPin, Target, Layers, DollarSign, ChevronRight } from 'lucide-react';
import { ReplaceWellDialog } from './MainMenu';

interface LocationSelectModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentLocationId: string;
  onSelectLocation: (scenario: LocationScenario,options:ProjectOptions) => void;
  canClose?:boolean;notice?:string;busy?:boolean;existingWell?:string;unreadableSave?:boolean;
}

const projects = DRILLING_SCENARIOS;

export const LocationSelectModal: React.FC<LocationSelectModalProps> = ({
  isOpen,
  onClose,
  currentLocationId,
  onSelectLocation,canClose=true,notice,busy=false,existingWell,unreadableSave=false,
}) => {
  const [selected,setSelected]=useState(()=>projects.some(s=>s.id===currentLocationId)?currentLocationId:projects[0].id);
  const [purpose,setPurpose]=useState<WellPurpose>('DEVELOPMENT');
  const [profile,setProfile]=useState<WellProfile>('J_SHAPE');
  const [confirm,setConfirm]=useState(false);
  const choose=()=>{setConfirm(false);onSelectLocation(projects.find(s=>s.id===selected)!,{purpose,profile:purpose==='EXPLORATION'?'S_SHAPE':profile});};
  if (!isOpen) return null;

  return (
    <>
    <div inert={confirm||busy} className="dm-modal-backdrop fixed inset-0 z-50 flex items-center justify-center">
      <div role="dialog" aria-modal="true" aria-label={t("Выбор проекта скважины")} onKeyDown={event=>{if(event.key==='Escape' && canClose && !busy)onClose();}} className="dm-modal dm-wide w-full overflow-hidden flex flex-col">
        {/* Header */}
        <div className="dm-modal-header">
          <div>
            <h2 className="text-base font-bold text-slate-100 font-mono tracking-tight">{t("Новая скважина · выбор проекта")}</h2>
            <p className="text-xs text-slate-400 mt-0.5">{t("Каждая локация обладает уникальной геологией, пластовыми давлениями и технологическими рисками")}</p>
          </div>
          <button
            hidden={!canClose} disabled={busy} autoFocus={canClose} onClick={onClose} aria-label={t("Закрыть выбор проекта")}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {<div className="p-4 grid grid-cols-2 gap-3 border-b border-slate-800 text-sm">
          <label>{t("Назначение скважины")}<select aria-label={t("Назначение скважины")} value={purpose} onChange={e=>setPurpose(e.target.value as WellPurpose)} className="block w-full p-2 mt-1 rounded bg-slate-950 border border-slate-700"><option value="DEVELOPMENT">{t("Эксплуатационная")}</option><option value="EXPLORATION">{t("Разведочная · отбор керна")}</option></select></label>
          <label>{t("Проектный профиль")}<select aria-label={t("Проектный профиль")} value={purpose==='EXPLORATION'?'S_SHAPE':profile} disabled={purpose==='EXPLORATION'} onChange={e=>setProfile(e.target.value as WellProfile)} className="block w-full p-2 mt-1 rounded bg-slate-950 border border-slate-700"><option value="J_SHAPE">{t("Без обратного отхода")}</option><option value="TURN_BACK">{t("С обратным отходом")}</option><option value="S_SHAPE" disabled>{t("S-профиль · вертикальный интервал")}</option></select></label>
          <p className="col-span-2 text-xs text-slate-400">{tx(purpose==='EXPLORATION'?t("Набор и снижение зенитного угла, вертикальный участок у коллектора, отбор и извлечение керна. После программы керна скважина завершается."):t("Вход на восток под заданным углом и проходка в продуктивном пласте. Минимальная величина обратного отхода не задаётся."))}{t(" Координаты цели и KOP назначаются автоматически. До принятия задания время и расходы стоят на паузе.")}</p>
        </div>}
        {tx(notice && <p role="status" className="px-4 py-2 text-xs text-amber-200">{tx(notice)}</p>)}
        {/* Locations List */}
        <div className="dm-modal-body dm-project-list p-5" role="group" aria-label={t("Доступные проекты")}>
          {tx(projects.map((scen) => {
            const isSelected = scen.id === selected;
            return (
              <div
                key={scen.id}
                role="button" tabIndex={0} aria-pressed={isSelected}
                onClick={() => setSelected(scen.id)}
                onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setSelected(scen.id);}}}
                className={`dm-project-card p-4 rounded-xl border transition-colors cursor-pointer relative ${
                  isSelected
                    ? 'bg-amber-500/10 border-amber-500/60 shadow-lg shadow-amber-500/5'
                    : 'bg-slate-850/80 border-slate-800 hover:border-slate-700 hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="dm-project-top">
                      <MapPin className="w-4 h-4 text-amber-400" />
                      <h3 className="font-bold text-base text-slate-100">{tx(scen.name)}</h3>
                      {tx(isSelected && (
                        <span className="dm-project-selected">{t("✓ Выбрано")}</span>
                      ))}
                    </div>
                    <div className="text-xs text-slate-400">{tx(scen.basin)}</div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {tx(scen.description)}
                    </p>
                  </div>
                  <ChevronRight className={`w-5 h-5 shrink-0 self-center ${isSelected ? 'text-amber-400' : 'text-slate-600'}`} />
                </div>

                {/* Scenario Metrics */}
                {tx(scen.difficulty && <div className="mt-3 text-xs text-emerald-300"><b>{t("Сложность ")}{tx(scen.difficulty.level)}/5 · {tx(scen.difficulty.label)}</b><p className="mt-1 text-slate-400">{tx(scen.difficulty.reason)}</p></div>)}
                <div className="dm-project-stats pt-3 border-t border-slate-800/80 grid gap-2 text-xs font-mono">
                  <div className="flex items-center gap-1.5 text-slate-400">
                    <Target className="w-3.5 h-3.5 text-sky-400" />
                    <span>{t("Цель: ")}{tx(scen.targetDepthTVD)}{t(" м TVD")}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-400">
                    <Layers className="w-3.5 h-3.5 text-amber-400" />
                    <span>{tx(scen.hydraulics?.verticalTarget ? t("Одна промежуточная колонна") : purpose==='EXPLORATION'?t("Отбор керна · интервал в задании"):t("Ствол в пласте: {0} м", scen.targetHorizontalMD))}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-400">
                    <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t("Бюджет: $")}{tx((scen.budget / 1000000).toFixed(1))}M</span>
                  </div>
                  <div className="text-slate-400">
                    {tx(scen.hydraulics?.verticalTarget !== undefined ? <span className="text-sky-300 font-semibold">{t("Вертикальный ствол")}</span> : scen.initialEquipment.rss ? (
                      <span className="text-emerald-400 font-semibold">{t("РУС доступна")}</span>
                    ) : (
                      <span className="text-amber-400 font-semibold">{t("ВЗД слайдирование")}</span>
                    ))}
                  </div>
                </div>
              </div>
            );
          }))}
        </div>
        <div className="dm-modal-footer flex justify-end gap-3">
          {tx(canClose && <button disabled={busy} onClick={onClose} className="px-4 py-2 rounded bg-slate-800 text-slate-200">{t("Отмена")}</button>)}
          <button disabled={busy} onClick={()=>existingWell||unreadableSave?setConfirm(true):choose()} className="px-4 py-2 rounded bg-amber-400 font-bold text-slate-950">{tx(busy?t("Сохранение…"):t("Сформировать задание"))}</button>
        </div>
      </div>
    </div>
    {tx(confirm&&(existingWell||unreadableSave)&&<ReplaceWellDialog title={t("Начать новую скважину?")} wellName={existingWell} unreadable={unreadableSave} onClose={()=>setConfirm(false)} onConfirm={choose}/>)}
    </>
  );
};
