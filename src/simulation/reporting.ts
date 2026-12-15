import { t } from "../i18n/index.ts";
import type { EquipmentState, Financials, KpiProgress, LocationScenario, SteeringMode, TrajectoryPoint, WellTargetSpec, CoreState } from '../types/drilling';
import type { WellHydraulics } from './wellHydraulics';

export interface RunStatistics {
  maxInclination: number;
  maxRop: number;
  drilledByMode: Record<SteeringMode, number>;
  stallSeconds: { axial: number; rotary: number; motor: number };
  tripCount: number;
  purchases: { id: string; cost: number }[];
}
export const createRunStatistics = (): RunStatistics => ({ maxInclination: 0.2, maxRop: 0, drilledByMode: { ROTARY: 0, SLIDE: 0, RSS: 0 }, stallSeconds: { axial: 0, rotary: 0, motor: 0 }, tripCount: 0, purchases: [] });
export interface Expense { id: string; name: string; amount: number }
export interface WellReport {
  core?: CoreState;
  mud?: Pick<WellHydraulics, 'casing' | 'circulatedM3' | 'mixedBariteKg' | 'lostM3' | 'madeUpM3' | 'formationVolumes' | 'peakOpenHydrocarbonLps'>;
  scenario: LocationScenario;
  target: WellTargetSpec;
  point: TrajectoryPoint;
  trajectory: TrajectoryPoint[];
  financials: Financials;
  equipment: EquipmentState;
  kpi: KpiProgress;
  statistics: RunStatistics;
  incidents: { kick: number; sticking: number; caving: number; mudLoss: number; pipeBreak: number };
  bitWear: number;
  fatigueRevolutions: number;
  reversals: number;
  completed: boolean;
  endedEarly: boolean;
  expenses: Expense[];
}

export function getModeShares(statistics: RunStatistics) {
  const { ROTARY, SLIDE, RSS } = statistics.drilledByMode;
  const total = ROTARY + SLIDE + RSS;
  const slidePercent = total > 0 ? SLIDE / total * 100 : 0;
  return { total, slidePercent, rotaryPercent: total > 0 ? 100 - slidePercent : 0, rssPercent: total > 0 ? RSS / total * 100 : 0 };
}

/** Reconcile categories with amounts actually charged, without double-counting trip time. */
export function getExpenses(financials: Financials, statistics: RunStatistics): Expense[] {
  const equipment = statistics.purchases.filter(p => p.id !== 'oilBasedMud' && p.id !== 'barite5t').reduce((sum, p) => sum + p.cost, 0);
  const preparation = 120000; // initial 140000 already includes 20000 of materials
  const materials = Math.max(0, financials.materialsCost - equipment);
  const operating = Math.max(0, financials.totalCost - preparation - financials.materialsCost - financials.tripCosts - financials.incidentsCost);
  return [
    { id: 'operating', name: 'Эксплуатация буровой установки', amount: operating },
    { id: 'equipment', name: 'Оборудование и долота', amount: equipment },
    { id: 'materials', name: 'Раствор и материалы', amount: materials },
    { id: 'trips', name: 'СПО и замена инструмента', amount: financials.tripCosts },
    { id: 'incidents', name: 'Ликвидация осложнений', amount: financials.incidentsCost },
    { id: 'preparation', name: 'Подготовка и запуск', amount: preparation },
  ];
}

export interface WellAdvice { id: string; title: string; detail: string }
export function getWellAdvice(report: WellReport): WellAdvice[] {
  if (report.scenario.hydraulics?.verticalTarget !== undefined) return [{
    id: 'hydraulics', title: t("Сравните глубину спуска обсадной колонны и режим циркуляции"),
    detail: t("Сравните потери раствора, глубину башмака и расходы при повторе. Перед вскрытием следующего интервала дождитесь стабилизации плотности и проверьте ЭЦП при выбранном расходе."),
  }];
  const result: WellAdvice[] = [];
  const s = report.statistics, e = report.equipment, k = report.kpi, incidents = report.incidents;
  const shares = getModeShares(s);
  if(report.target.purpose==='EXPLORATION') {
    const c=report.core!,p=report.target.coreProgram!,planned=p.bottomTVD-p.topTVD;
    if(s.maxInclination<15 || c.approachMeters<30)result.push({id:'s-profile',title:t("Подготовьте вертикальный участок после S-профиля"),detail:t("Для полного выполнения нужны набор не менее 15° и минимум 30 м вертикального участка перед входом в пласт. Начните снижение зенитного угла заранее, контролируя координаты цели.")});
    if(c.recovered<planned*.8)result.push({id:'core-yield',title:t("Повышайте выход и сохранность керна"),detail:t("Подбирайте режим по породе и фактической нагрузке на долото (WOB). При ухудшении сохранности завершайте рейс раньше; короткие рейсы требуют больше СПО, но уменьшают накопленное повреждение.")});
    if(!result.length)result.push({id:'core-success',title:t("Сохраните удачный режим отбора керна"),detail:t("Сравните длину рейсов, выход образцов и стоимость СПО при повторе того же задания. Горизонтальная проходка в оценку разведочной скважины не входит.")});
    return result;
  }
  if (incidents.kick) result.push({ id: 'kick', title: t("Предотвращайте приток"), detail: t("Зафиксировано ГНВП: {0}. На следующей скважине держите плотность не ниже градиента пластового давления, оставаясь ниже градиента гидроразрыва. Рост объёма раствора в ёмкостях и расхода на выходе требует своевременного закрытия ПВО.", incidents.kick) });
  if (incidents.pipeBreak || report.fatigueRevolutions > 2000) result.push({ id: 'fatigue', title: t("Снижайте риск усталостного разрушения бурильных труб"), detail: t("Обороты в режиме накопления усталости: {0}; обрывов колонны: {1}. Не компенсируйте потери передачи длительным вращением при WOB выше 25 т. СПО само по себе не сбрасывает усталость.", Math.round(report.fatigueRevolutions), incidents.pipeBreak) });
  if (s.stallSeconds.motor > 1) result.push({ id: 'motor', title: t("Разгружайте ВЗД при остановке из-за перегрузки"), detail: t("Остановки ВЗД заняли {0} ч. Уменьшайте фактическую нагрузку на долоте. Покупка СВП повышает предел поверхностного привода, но не предел момента ВЗД.", (s.stallSeconds.motor / 3600).toFixed(2)) });
  if (s.stallSeconds.rotary > 1 && !e.topDrive) result.push({ id: 'drive', title: t("Рассмотрите систему верхнего привода"), detail: t("На перегрузку привода по крутящему моменту ушло {0} ч. СВП за $380 000 повышает предел момента с 28 до 38 кН·м и может дать запас при вращении этой колонны. Сопоставьте покупку с бюджетом следующей скважины.", (s.stallSeconds.rotary / 3600).toFixed(2)) });
  if (s.stallSeconds.axial + s.stallSeconds.rotary > 1) result.push(e.mudSystem !== 'OIL_BASED'
    ? { id: 'friction', title: t("Уменьшайте сопротивления колонны"), detail: t("Потеря подачи и перегрузка привода по крутящему моменту суммарно заняли {0} ч. Раствор на углеводородной основе (РУО) за $140 000 снижает коэффициент трения до 0,62 от водного. Вращение помогает передавать нагрузку; избыточная интенсивность искривления повышает сопротивление.", ((s.stallSeconds.axial + s.stallSeconds.rotary) / 3600).toFixed(2)) }
    : { id: 'friction', title: t("Планируйте профиль с учётом передачи нагрузки"), detail: t("Даже с РУО были потери подачи/момента. Сочетайте короткие интервалы слайда с вращением, контролируйте фактическую нагрузку на долото (WOB) и избегайте избыточной интенсивности искривления. Наращивание устьевой нагрузки ограничено риском потери продольной устойчивости бурильной колонны.") });
  if (k.totalDrilledInReservoirWindow > 10 && k.payEfficiencyPercent < 90) result.push({ id: 'placement', title: t("Точнее удерживайте ствол в насыщенной части пласта"), detail: t("В насыщенной части пласта пройдено {0} из {1} м ({2}%). Начинайте коррекцию до подхода к кровле/подошве и проверяйте прогноз траектории. Большая общая длина не компенсирует выходы из продуктивной зоны.", k.effectivePayLength.toFixed(1), k.totalDrilledInReservoirWindow.toFixed(1), k.payEfficiencyPercent) });
  if (!e.rss && shares.total > 50 && shares.slidePercent > 35 && (incidents.sticking > 0 || s.stallSeconds.axial > 1 || k.payEfficiencyPercent < 90)) result.push({ id: 'rss', title: t("РУС может сократить длительное слайдирование"), detail: t("{0}% проходки выполнено слайдом. РУС за $580 000 позволяет управлять углом при вращении колонны, что улучшает передачу нагрузки и уменьшает накопление непрерывного слайда. Учтите стоимость покупки и СПО для установки.", shares.slidePercent.toFixed(0)) });
  if (incidents.caving || incidents.mudLoss) result.push({ id: 'mud', title: t("Удерживайте плотность в допустимом окне плотности раствора"), detail: t("Обвалов: {0}, поглощений: {1}. Нижняя граница определяется большим из градиентов обрушения и пластового давления, верхняя — гидроразрывом. В текущей модели изменение одного расхода не устраняет поглощение от избыточной плотности.", incidents.caving, incidents.mudLoss) });
  if (s.tripCount > 1) result.push({ id: 'trips', title: t("Совмещайте обслуживание инструмента"), detail: t("Выполнено СПО: {0}; расходы — ${1}. При планировании следующей скважины совмещайте необходимую замену долота, КНБК и регулировку угла перекоса ВЗД в одном подъёме. Учитывайте износ, а не только цену операции.", s.tripCount, Math.round(report.financials.tripCosts).toLocaleString('en-US')) });
  if (!k.firstEntry) result.push({ id: 'landing', title: t("Сначала обеспечьте вход в пласт"), detail: t("Вход в пласт не зафиксирован. Перед следующим запуском сверяйте точку начала искривления, направление отхода и требуемый зенитный угол входа в пласт с геологическим заданием. Оцените запасы по TVD и отходу в режиме зума к цели.") });
  const largest = [...report.expenses].sort((a,b) => b.amount - a.amount)[0];
  if (largest?.id === 'operating') result.push({ id: 'time', title: t("Главный резерв — время работы буровой"), detail: t("Крупнейшая статья — эксплуатация буровой установки (${0}). Подбирайте режим по фактической нагрузке на долото (WOB), оборотам и расходу текущей породы и сокращайте простои. Ускорение игрового времени само по себе не уменьшает виртуальные расходы.", Math.round(largest.amount).toLocaleString('en-US')) });
  if (!result.length) result.push({ id: 'steady', title: t("Сохраните удачные решения"), detail: t("Выраженных потерь по зарегистрированным осложнениям и режимам не найдено. Для следующего сравнения меняйте один параметр за раз и сопоставляйте проходку в насыщенной части пласта, длительность и себестоимость метра проходки.") });
  return result.slice(0, 6);
}
