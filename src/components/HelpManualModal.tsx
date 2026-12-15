import { t, tx } from "../i18n/index.ts";
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { GAME_FEATURES } from '../config/features';
import { X, Compass, Activity, ShieldAlert, Layers, Gauge, HelpCircle } from 'lucide-react';
import { WellControlHelp } from './drilling/WellControlHelp';
import { HelpBasics } from './HelpBasics';

interface HelpManualModalProps {
  isOpen: boolean;
  onClose: () => void;
  wellControl?: boolean;
  hydraulicTraining?: boolean;
}

export const HelpManualModal: React.FC<HelpManualModalProps> = ({ isOpen, onClose, wellControl, hydraulicTraining }) => {
  const [activeTab, setActiveTab] = useState<'BASICS' | 'STEERING' | 'GEOSTEERING' | 'HYDRAULICS' | 'COMPLICATIONS' | 'WELL_CONTROL'>(wellControl ? 'WELL_CONTROL' : 'BASICS');
  const contentRef=useRef<HTMLDivElement>(null);
  useEffect(() => { if (isOpen && wellControl) setActiveTab('WELL_CONTROL'); }, [isOpen, wellControl]);
  useEffect(()=>{if(contentRef.current)contentRef.current.scrollTop=0;},[activeTab]);

  if (!isOpen) return null;

  return (
    <div className="dm-modal-backdrop fixed inset-0 z-50 flex items-center justify-center">
      <div role="dialog" aria-modal="true" aria-label={t("Справка по бурению")} onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
        className="dm-modal dm-wide w-full overflow-hidden flex flex-col">
        {/* Header */}
        <div className="dm-modal-header">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100 font-mono tracking-tight">{t("Справка по бурению")}</h2>
              <p className="text-xs text-slate-400 mt-0.5">{t("Основы игры и инженерные пояснения")}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label={t("Закрыть справку")}
            autoFocus
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="dm-help-tabs bg-slate-950 border-b border-slate-800 text-xs">
          <button onClick={()=>setActiveTab('BASICS')} aria-pressed={activeTab==='BASICS'} className="px-3 py-1.5 rounded-lg font-medium">{t("Основы игры")}</button>
          <button onClick={() => setActiveTab('WELL_CONTROL')} aria-pressed={activeTab === 'WELL_CONTROL'}
            className={`shrink-0 px-3 py-1.5 rounded-lg font-medium cursor-pointer ${activeTab === 'WELL_CONTROL' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'}`}>{t("Глушение · тренажёр")}</button>
          <button
            onClick={() => setActiveTab('STEERING')} aria-pressed={activeTab === 'STEERING'}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              activeTab === 'STEERING' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >{t("Управление траекторией (ВЗД / РУС)")}</button>
          <button
            onClick={() => setActiveTab('GEOSTEERING')} aria-pressed={activeTab === 'GEOSTEERING'}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              activeTab === 'GEOSTEERING' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >{t("Геонавигация в пласте (ГК, LWD)")}</button>
          <button
            onClick={() => setActiveTab('HYDRAULICS')} aria-pressed={activeTab === 'HYDRAULICS'}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              activeTab === 'HYDRAULICS' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >{t("Гидравлика и ROP (Бургойн-Янг)")}</button>
          <button
            onClick={() => setActiveTab('COMPLICATIONS')} aria-pressed={activeTab === 'COMPLICATIONS'}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              activeTab === 'COMPLICATIONS' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >{t("Осложнения (ГНВП, Прихваты)")}</button>
        </div>

        {/* Content Body */}
        <div ref={contentRef} className="dm-modal-body p-5 space-y-4 text-xs leading-relaxed text-slate-300">
          {tx(activeTab === 'BASICS' && <HelpBasics onTopic={setActiveTab}/>)}
          {tx(activeTab === 'WELL_CONTROL' && <WellControlHelp/>)}
          {tx(activeTab === 'STEERING' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-850 border border-slate-800">
                <h3 className="font-bold text-sm text-slate-100 flex items-center gap-2">
                  <Compass className="w-4 h-4 text-amber-400" />{t("Режим 1: Слайдирование ВЗД (Sliding with PDM)")}</h3>
                <p className="mt-1.5 text-slate-300">{t("Винтовой забойный двигатель (ВЗД) имеет регулируемый угол перекоса. При отключённом вращении бурильной колонны долото приводится во вращение ВЗД за счёт потока бурового раствора.")}</p>
                <p className="mt-1 text-slate-300">{t("В модели игры ВЗД даёт 65 об/мин при работающих насосах. Отдельного штрафа скорости слайда нет: скорость зависит от фактической нагрузки, оборотов, породы и расхода. Неподвижная колонна сильнее сопротивляется подаче.")}</p>
                <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className="p-2 rounded bg-slate-900 border border-slate-800">
                    <span className="text-amber-400 font-bold">{t("Угол установки отклонителя (Toolface) = 0° (вверх):")}</span>
                    <p className="text-slate-400 mt-0.5">{t("Набор зенитного угла (направление к горизонтали, 90°). Интенсивность набора зависит от угла перекоса ВЗД.")}</p>
                  </div>
                  <div className="p-2 rounded bg-slate-900 border border-slate-800">
                    <span className="text-amber-400 font-bold">{t("Угол установки отклонителя (Toolface) = 180° (вниз):")}</span>
                    <p className="text-slate-400 mt-0.5">{t("Снижение зенитного угла (возврат к вертикали).")}</p>
                  </div>
                </div>
                <div className="mt-2 p-2 rounded bg-rose-950/40 border border-rose-800/40 text-rose-300 text-[11px]">
                  ⚠️ <b>{t("Внимание:")}</b>{t(" Длительное слайдирование в проницаемых песках без вращения колонны резко увеличивает риск дифференциального прихвата!")}</div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-850 border border-slate-800">
                <h3 className="font-bold text-sm text-slate-100 flex items-center gap-2">
                  <Gauge className="w-4 h-4 text-emerald-400" />{t("Режим 2: Роторная управляемая система (РУС / RSS)")}</h3>
                <p className="mt-1.5 text-slate-300">{t("Передовая технология направленного бурения. Искривление осуществляется внутренними гидравлическими башмаками при непрерывном вращении бурильной колонны.")}</p>
                <p className="mt-1 text-emerald-400 font-medium">{t("РУС устанавливается вместо ВЗД через СПО. Множитель скорости РУС — 0.96 против 1.0 у ротора. Вращение сбрасывает длину непрерывного слайда и улучшает передачу нагрузки. Диапазон углов — до 110°. Угол перекоса ВЗД также меняется только на устье через СПО.")}</p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-850 border border-slate-800">
                <h3 className="font-bold text-sm text-amber-300">{t("Трение, извилистость и передача нагрузки")}</h3>
                <p className="mt-1.5 text-slate-300">{t("Сопротивление рассчитывается по участкам всего пробурённого ствола: учитываются длина, наклон, положение изгибов, вес элементов КНБК и труб с учётом плавучести. Искривление под нагрузкой и вес на наклонных участках создают прижатие к стенке.")}</p>
                <p className="mt-1 text-slate-300">{t("Трение при подаче отнимает осевую нагрузку; при вращении требует крутящего момента. Вращение улучшает осевую передачу, раствор на углеводородной основе (РУО) снижает коэффициент трения на 38%. Длинная горизонталь увеличивает сопротивление даже при неизменном угле забоя.")}</p>
                <p className="mt-1 text-slate-300">{t("Нагрузка на долоте может упасть до нуля. Включите вращение, примените РУО, оцените доступную нагрузку. При перегрузке привода (28 кН·м или 38 кН·м у СВП) снизьте WOB; при возможности перейдите в слайд. У ВЗД отдельный предел момента 23.184 кН·м: при его остановке снизьте нагрузку.")}</p>
                <p className="mt-1 text-slate-400">{t("Заданная нагрузка — разгрузка колонны относительно свободно подвешенного веса. Короткая колонна не может передать больше доступного осевого веса. Потеря передачи сама по себе не является прихватом. Досрочно завершить скважину можно в отчёте: невыполненная часть задания не приносит баллов, отдельного штрафа нет.")}</p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-850 border border-slate-800">
                <h3 className="font-bold text-sm text-amber-300 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-amber-400" />{t("Особенность: Восстающий ствол (зенитный угол > 90°)")}</h3>
                <p className="mt-1.5 text-slate-300">{t("Восстающая траектория остаётся доступной. На участках свыше 90° осевая составляющая веса направлена против подачи. Переход через 90° плавный: отдельного штрафа за каждый градус нет. Результат зависит от всего профиля, а не только угла долота.")}</p>
                <p className="mt-1 text-amber-400 font-medium">{t("Рекомендация: уменьшайте восстающий угол и избегайте избыточной интенсивности искривления. Не компенсируйте потери бесконтрольным повышением WOB: выше 25 т при работающих насосах и отсутствии перегрузки момента включается режим потери продольной устойчивости бурильной колонны (изгиба).")}</p>
              </div>
            </div>
          ))}

          {tx(activeTab === 'GEOSTEERING' && (
            <div className="space-y-4">
              {tx(GAME_FEATURES.gammaLog && <div className="p-3.5 rounded-xl bg-slate-850 border border-slate-800">
                <h3 className="font-bold text-sm text-slate-100 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-amber-400" />{t("Гамма-каротаж в процессе бурения (ГК, LWD)")}</h3>
                <p className="mt-1.5 text-slate-300">{t("Датчик LWD непрерывно измеряет естественную радиоактивность пород вдоль ствола:")}</p>
                <ul className="mt-2 space-y-1.5 list-disc list-inside text-[11px]">
                  <li>
                    <b className="text-amber-400">20 - 45 API:</b>{t(" Кварцевый песчаник / целевой интервал коллектора.")}</li>
                  <li>
                    <b className="text-slate-400">50 - 75 API:</b>{t(" Алевролиты и переходные зоны.")}</li>
                  <li>
                    <b className="text-rose-400">80 - 130 API:</b>{t(" Глинистые аргиллиты и глинистая покрышка (Caprock). Сигнал о приближении или выходе за пределы кровли пласта.")}</li>
                </ul>
              </div>)}

              <div className="p-3.5 rounded-xl bg-slate-850 border border-slate-800">
                <h3 className="font-bold text-sm text-slate-100">{t("Правило удержания горизонтального ствола")}</h3>
                <p className="mt-1 text-slate-300">{t("При переходе в режим ")}<b>{t("«Геонавигация в пласте»")}</b>{t(" экран укрупняется. Следите за расстоянием до кровли и водонефтяного контакта (ВНК / подошвы). Корректируйте угол отклонителя заранее (за 5-10м до границы), чтобы скважина оставалась строго в пределах продуктивной толщи.")}</p>
              </div>
            </div>
          ))}

          {tx(activeTab === 'HYDRAULICS' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-850 border border-slate-800">
                <h3 className="font-bold text-sm text-slate-100 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-sky-400" />{t("Модель механической скорости (ROP) Бургойна-Янга")}</h3>
                <p className="mt-1.5 text-slate-300">{t("Скорость углубления зависит от баланса трех параметров:")}</p>
                <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] font-mono">
                  <div className="p-2 rounded bg-slate-900 border border-slate-800">
                    <span className="text-amber-400 font-bold">{t("Осевая нагрузка на долото (WOB)")}</span>
                    <p className="text-slate-400 mt-1">{t("Оптимум зависит от текущей породы и указан на пульте. В расчёте используется фактическая нагрузка на долоте. Превышение оптимума усиливает вибрации.")}</p>
                  </div>
                  <div className="p-2 rounded bg-slate-900 border border-slate-800">
                    <span className="text-sky-400 font-bold">{t("Частота вращения бурильной колонны (RPM)")}</span>
                    <p className="text-slate-400 mt-1">{t("Оптимум зависит от породы. Частота вращения вне рекомендуемого диапазона снижает механическую скорость проходки; в слайде ВЗД работает на 65 об/мин.")}</p>
                  </div>
                  <div className="p-2 rounded bg-slate-900 border border-slate-800">
                    <span className="text-emerald-400 font-bold">{t("Расход насоса (Flow)")}</span>
                    <p className="text-slate-400 mt-1">{t("Рекомендации зависят от породы. Расход ниже нижней границы уменьшает скорость. Для работы насосов в расчёте требуется расход больше 5 л/с.")}</p>
                  </div>
                </div>
              </div>
            </div>
          ))}

          {tx(activeTab === 'COMPLICATIONS' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-850 border border-rose-900/60">
                <h3 className="font-bold text-sm text-rose-300 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-400" />{t("1. Газонефтеводопроявление (ГНВП / Kick)")}</h3>
                <p className="mt-1.5 text-slate-300">{t("Возникает, когда давление в стволе напротив проницаемого пласта становится ниже пластового.")}</p>
                <div className="mt-2 text-[11px] space-y-1 text-slate-300">
                  <p><b>{t("Признаки:")}</b>{t(" Рост объёма в приёмных ёмкостях, увеличение расхода на выходе и газопоказаний.")}</p>
                  <p><b>{t("Действия:")}</b></p>
                  {tx(hydraulicTraining ? <button className="underline text-amber-300" onClick={() => setActiveTab('WELL_CONTROL')}>{t("Открыть пошаговую схему и тренажёр глушения")}</button> : <ol className="list-decimal list-inside ml-2 space-y-0.5 text-amber-300">
                    <li>{t("Закройте ПВО.")}</li>
                    <li>{t("Увеличьте плотность раствора и включите насосы для вымыва.")}</li>
                    <li>{t("После стабилизации откройте ПВО и возобновите бурение.")}</li>
                  </ol>)}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-850 border border-amber-900/60">
                <h3 className="font-bold text-sm text-amber-300 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-400" />{t("2. Дифференциальный прихват")}</h3>
                <p className="mt-1.5 text-slate-300">{t("Происходит при остановке колонны в проницаемом песчанике при избыточном гидростатическом давлении.")}</p>
                <div className="mt-2 text-[11px] space-y-1 text-slate-300">
                  <p><b>{t("Действия:")}</b>{t(" Нажмите «РАСХАЖИВАНИЕ КОЛОННЫ». При неудаче закачайте «НЕФТЯНУЮ ВАННУ» для снижения коэффициента трения корки.")}</p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-850 border border-amber-800/40">
                <h3 className="font-bold text-sm text-amber-300 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-400" />{t("3. Осыпи и обвалы стенок ствола (Caving)")}</h3>
                <p className="mt-1.5 text-slate-300">{t("Возникают при заниженной плотности раствора, когда давление столба ниже градиента обвалообразования глинистых пород. Растет крутящий момент, возникает опасность посадок инструмента.")}</p>
                <div className="mt-2 text-[11px] space-y-1 text-slate-300">
                  <p><b>{t("Действия:")}</b>{t(" Утяжелите раствор добавлением барита до значения выше границы обвалов.")}</p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-850 border border-sky-900/60">
                <h3 className="font-bold text-sm text-sky-300 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-sky-400" />{t("4. Поглощение бурового раствора (Mud Losses)")}</h3>
                <p className="mt-1.5 text-slate-300">{t("Буровой раствор уходит в пласт при избыточном давлении. Поглощение может начаться и до достижения давления гидроразрыва. Объём раствора в ёмкостях и расход на выходе уменьшаются.")}</p>
                <div className="mt-2 text-[11px] space-y-1 text-slate-300">
                  <p><b>{t("Действия в игре:")}</b>{t(" Сравните фактические показания с прогнозом и подберите плотность с учётом риска притока и осыпей. В скважинах с полной схемой циркуляции учитывайте также ЭЦП; в упрощённой модели снижение расхода само по себе не устраняет поглощение от избыточной плотности.")}</p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-850 border border-rose-900/60">
                <h3 className="font-bold text-sm text-rose-300 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-400" />{t("5. Потеря продольной устойчивости и усталостное разрушение бурильных труб")}</h3>
                <p className="mt-1.5 text-slate-300">{t("При WOB > 25 т, включённых насосах с расходом > 5 л/с и отсутствии перегрузки момента возникает потеря продольной устойчивости бурильной колонны (изгиб). В роторе и РУС при включённом вращении учитываются обороты в режиме накопления усталости: RPM × время в минутах. Проходка для этого не обязательна. После 5000 оборотов в режиме изгиба происходит обрыв колонны.")}</p>
                <div className="mt-2 text-[11px] space-y-1 text-slate-300">
                  <p><b>{t("Профилактика:")}</b>{t(" Снизьте WOB до 25 т или ниже. Накопление приостановится, но уже накопленная усталость не исчезнет; обычная замена долота её не сбрасывает.")}</p>
                  <p><b>{t("Ликвидация:")}</b>{t(" Ловильные работы стоят $250,000 и добавляют 24 ч. После них счётчик сбрасывается, а WOB снижается до 22 т или ниже.")}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
