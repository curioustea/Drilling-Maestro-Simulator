import { t, tx, numberLocale } from "../i18n/index.ts";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { WellReport } from '../simulation/reporting';
import { getModeShares, getWellAdvice } from '../simulation/reporting';
import { createProfileImage } from '../simulation/profileImage';
import { FormationBalance } from './drilling/CirculationPanel';
import { TourOverlay } from './TourOverlay';
import '../styles/well-report.css';

interface Props {
  isOpen: boolean; report?: WellReport; onClose: () => void;
  onEndEarly: () => void; onRestart: () => void; onNextLocation: () => void; onMainMenu: () => void; busy?:boolean; guided?:boolean;
}
const number = (value: number, digits = 1) => value.toLocaleString(numberLocale(), { maximumFractionDigits: digits });
const money = (value: number) => `$${Math.round(value).toLocaleString('en-US')}`;

function ProfileViewer({ image, onSave, onClose }: { image: string; onSave: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [fullSize, setFullSize] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="profile-viewer" aria-label={t("Полный профиль скважины")} onCancel={onClose} onClick={ev => { if (ev.target === ev.currentTarget) onClose(); }}>
    <header><b>{t("Фактический профиль скважины")}</b><div><button onClick={() => setFullSize(v => !v)}>{tx(fullSize ? t("Вписать в окно") : t("Масштаб 100%"))}</button><button onClick={onSave}>{t("Сохранить PNG")}</button><button autoFocus onClick={onClose} aria-label={t("Закрыть полный профиль")}>×</button></div></header>
    <div className={`profile-viewer-image ${fullSize ? 'is-full-size' : ''}`}><img src={image} alt={t("Полный фактический профиль скважины")}/></div>
  </dialog>;
}

function ReportContent({ report: r, onClose, onEndEarly, onRestart, onNextLocation, onMainMenu, busy=false, guided=false }: Omit<Props, 'isOpen' | 'report'> & { report: WellReport }) {
  const exploration=r.target.purpose==='EXPLORATION';
  const verticalTarget = r.scenario.hydraulics?.verticalTarget;
  const corePlan=r.target.coreProgram ? r.target.coreProgram.bottomTVD-r.target.coreProgram.topTVD : 0;
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [adviceOpen, setAdviceOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');
  const [guideStep,setGuideStep]=useState<number|null>(guided?0:null);
  const [reportReady,setReportReady]=useState(false);
  const guideActive=guideStep!==null;
  const reportHost=useRef<HTMLElement>(null);
  useLayoutEffect(()=>setReportReady(true),[]);
  const image = useMemo(() => createProfileImage(r), [r]);
  const advice = useMemo(() => getWellAdvice(r), [r]);
  const shares = getModeShares(r.statistics), f = r.financials, k = r.kpi;
  const biggest = [...r.expenses].sort((a,b) => b.amount - a.amount)[0];
  const balance = f.budget - f.totalCost;
  const ended = r.completed || f.isBudgetFrozen;
  const grade = k.overallScore >= 90 ? 'A+' : k.overallScore >= 75 ? 'A' : k.overallScore >= 60 ? 'B' : 'C';
  const rank = k.overallScore >= 90 ? t("Маэстро бурения") : k.overallScore >= 75 ? t("Ведущий инженер") : k.overallScore >= 60 ? t("Буровой инженер") : t("Помощник бурильщика");
  const guide=[
    {target:'report-grade',title:t("Итоговая оценка"),body:t("Здесь ваш результат — {0} из 100 баллов и инженерный ранг. Условия задания, проходка в пласте, расходы и осложнения вместе формируют оценку.", number(k.overallScore,0))},
    {target:'report-profile',title:t("Фактический профиль"),body:t("Здесь показана построенная скважина. Вертикальная шкала — глубина TVD, горизонтальная — смещение от устья. Белая линия — ствол, зелёным показана насыщенная часть пласта. После знакомства профиль можно открыть в полном размере или сохранить.")},
    {target:'report-kpi',title:t("Выполнение задания"),body:t("Здесь разбивка баллов: попадание в цель, зенитный угол входа в пласт, проходка в насыщенной части пласта, бюджет и безаварийность. Из {0} м общей проходки {1} м пробурено в насыщенной части пласта.", number(k.totalDrilledInReservoirWindow), number(k.effectivePayLength))},
    {target:'report-expenses',title:t("Расходы на строительство"),body:t("Всего потрачено {0}. Полосы показывают долю каждой статьи расходов, а числа справа — её стоимость. Так видно, на что ушла основная часть бюджета.", money(f.totalCost))},
    {target:'report-stats',title:t("Показатели скважины"),body:t("Здесь фактические глубины MD и TVD, максимальный зенитный угол и максимальная МСП, прошедшее время, остаток бюджета, себестоимость метра и распределение проходки по режимам.")},
    {target:'report-footer',title:t("Что делать дальше"),body:t("Можно получить совет по результатам, повторить демонстрацию, открыть новую скважину или вернуться в главное меню. После завершения знакомства весь отчёт будет доступен.")}
  ];
  const currentGuide=guideStep===null?undefined:guide[guideStep];
  const save = async () => {
    const fileName = `well-${r.target.wellNumber}-profile.png`;
    try {
      if (window.desktopAPI?.saveProfile) {
        const result = await window.desktopAPI.saveProfile(image, fileName);
        setSaveStatus(result.saved ? t("Профиль сохранён") : t("Сохранение отменено"));
      } else {
        const link = document.createElement('a'); link.href = image; link.download = fileName;
        document.body.appendChild(link); link.click(); link.remove(); setSaveStatus(t("Изображение передано в загрузки браузера"));
      }
    } catch { setSaveStatus(t("Не удалось сохранить файл. Попробуйте ещё раз.")); }
  };
  const metric = (label: string, value: string, detail?: string, className = '') => <div className={`well-metric ${className}`}><span>{tx(label)}</span><b>{tx(value)}</b>{tx(detail && <small>{tx(detail)}</small>)}</div>;
  return <div className="well-report-backdrop" inert={busy}>
    <section ref={reportHost} className="well-report" role="dialog" aria-modal="true" aria-labelledby="well-report-title" onKeyDown={event => {
      if (event.key === 'Escape' && !imageOpen) { event.stopPropagation(); if(guideActive)setGuideStep(null);else if (adviceOpen) setAdviceOpen(false); else onClose(); }
    }}>
      <header className="well-report-header" inert={guideActive}><div><span>{tx(ended ? r.endedEarly ? t("ЗАВЕРШЕНА ДОСРОЧНО") : t("СКВАЖИНА ЗАВЕРШЕНА") : t("ТЕКУЩИЙ ОТЧЁТ · ИГРА НА ПАУЗЕ"))}</span><h2 id="well-report-title">{t("Скважина №")}{tx(r.target.wellNumber.replace(/^№\s*/, ''))} · {tx(r.scenario.name)}</h2></div><div className="well-grade" data-tour-target="report-grade"><b>{tx(grade)}</b><span>{tx(number(k.overallScore, 0))} / 100<small>{tx(rank)}</small></span></div><button autoFocus={!guideActive} onClick={onClose} aria-label={t("Закрыть отчёт")}>×</button></header>
      <div className="well-report-body" inert={guideActive}><div className="well-report-grid">
        <div className="well-report-visual">
          <section className="well-report-card well-profile" data-tour-target="report-profile"><h3>{t("Фактический профиль")}</h3><button className="well-profile-preview" onClick={() => setImageOpen(true)} disabled={!image} aria-label={t("Открыть полный профиль скважины")}><img src={image} alt={t("Уменьшенное изображение фактического профиля скважины")}/><span>{t("Открыть полный размер ↗")}</span></button><div className="well-profile-caption"><span>{t("Единый масштаб осей · весь пробурённый ствол")}</span><button onClick={save} disabled={!image}>{t("Сохранить PNG")}</button></div><small role="status">{tx(saveStatus)}</small></section>
          <section className="well-report-card well-expenses" data-tour-target="report-expenses"><h3>{t("Расходы ")}<b>{tx(money(f.totalCost))}</b></h3><p>{t("Крупнейшая статья: ")}<strong>{tx(biggest.name.toLowerCase())}</strong> · {tx(money(biggest.amount))}</p><div>{tx(r.expenses.map(item => <div key={item.id}><span>{tx(item.name)}</span><i><span style={{ width: `${f.totalCost > 0 ? item.amount / f.totalCost * 100 : 0}%` }}/></i><b>{tx(money(item.amount))}</b></div>))}</div></section>
        </div>
        <div className="well-report-results">
          <section className="well-report-card" data-tour-target="report-kpi"><h3>{t("Выполнение задания")}</h3><div className="well-kpi-grid">
            {tx(verticalTarget !== undefined ? <>
              {tx(metric(t("Достигнутая глубина"), t("{0} / {1} м TVD", number(r.point.tvd), verticalTarget), t("{0}/50 баллов", k.payZoneScore)))}
              {tx(metric(t("Промежуточная колонна"), r.mud!.casing.length > 1 ? t("Башмак {0} м TVD", number(r.mud!.casing.at(-1)!.tvd)) : t("Ещё не спущена"), t("{0}/25 баллов", k.targetHitScore)))}
            </> : <>
            {tx(metric(t("Попадание в цель"), k.firstEntry ? k.targetHit ? t("В пределах цели") : t("Отклонение от цели {0} м", number(k.deviationFromCircle)) : t("Входа ещё нет"), t("{0}/25 баллов · диаметр {1} м", k.targetHitScore, r.target.targetDiameter)))}
            {tx(metric(exploration?t("Вертикальный вход / S-профиль"):t("Зенитный угол входа в пласт"), k.firstEntry ? `${number(k.entryAngle)}°` : '—', exploration?t("{0}/15 баллов · угол ≤5°, вертикаль 30 м", k.landingAngleScore):t("{0}/15 баллов · требуется ≥{1}°", k.landingAngleScore, r.target.minLandingInclination)))}
            {tx(metric(exploration?t("Длина извлечённого керна"):r.scenario.layers.find(l=>l.isReservoir)?.fluidType==='gas'?t("Газонасыщенная часть пласта"):r.scenario.layers.find(l=>l.isReservoir)?.fluidType==='oil'?t("Нефтенасыщенная часть пласта"):t("Насыщенная часть пласта"), t("{0} / {1} м", number(k.effectivePayLength), exploration?number(corePlan):r.target.targetHorizontalMD), t("{0}/35 баллов · {1} {2}%", k.payZoneScore, exploration?t("Выход керна"):t("Доля проходки в целевом интервале"), number(k.payEfficiencyPercent))))}
            </>)}
            {tx(metric(t("Бюджет и безаварийность"), t("{0}/25 баллов", k.costScore), t("Смета {0}/10 · ГНВП {1}/5 · прихват {2}/5 · обвал/поглощение {3}/5", k.safetyBreakdown.budgetScore, k.safetyBreakdown.kickScore, k.safetyBreakdown.stickingScore, k.safetyBreakdown.cavingLossScore)))}
          </div></section>
          {tx(r.mud && <section className="well-report-card"><h3>{t("Раствор и крепление")}</h3><div className="well-stat-grid">
            {tx(metric(t("Добавлено барита"), t("{0} т", number(r.mud.mixedBariteKg / 1000, 2))))}
            {tx(metric(t("Поглощено"), t("{0} м³", number(r.mud.lostM3, 2))))}
            {tx(metric(t("Восполнено"), t("{0} м³", number(r.mud.madeUpM3, 2))))}
            {tx(metric(t("Перекачано после изменения уставки"), t("{0} м³", number(r.mud.circulatedM3))))}
            {tx(r.mud.peakOpenHydrocarbonLps !== undefined && metric(t("Пик выхода углеводородов в открытый возврат"), t("{0} л/с", number(r.mud.peakOpenHydrocarbonLps))))}
          </div><FormationBalance well={r.mud}/></section>)}
          {tx(exploration && r.core && <section className="well-report-card"><h3>{t("Рейсы отбора керна")}</h3><p>{t("Проходка с отбором керна: ")}{tx(number(r.core.covered))} / {tx(number(corePlan))}{t(" м · длина извлечённого керна: ")}{tx(number(r.core.recovered))}{t(" м.")}</p>{tx(r.core.runs.map((run,i)=><p key={i}>{t("Рейс ")}{tx(i+1)}: {tx(number(run.fromTVD,2))}–{tx(number(run.toTVD,2))}{t(" м · керн ")}{tx(number(run.recovered,2))}{t(" м · сохранность ")}{tx(number(run.quality,0))}%{tx(run.jammed?t(" · подклинивание керна в керноприёмнике"):'')}</p>))}</section>)}
          <section className="well-report-card" data-tour-target="report-stats"><h3>{t("Показатели скважины")}</h3><div className="well-stat-grid">
            {tx(metric(t("Макс. зенитный угол"), `${number(r.statistics.maxInclination)}°`))}{tx(metric(t("Макс. МСП / ROP"), t("{0} м/ч", number(r.statistics.maxRop))))}
            {tx(metric(t("Глубина по стволу / вертикальная глубина"), t("{0} / {1} м", number(r.point.md), number(r.point.tvd))))}{tx(metric(t("Время работы"), t("{0} ч", number(f.rigTimeHours)), t("{0} сут. · СПО: {1}", number(f.rigTimeHours / 24), r.statistics.tripCount)))}
            {tx(metric(t("Остаток бюджета"), money(balance), t("План: {0}", money(f.budget)), balance < 0 ? 'is-negative' : ''))}{tx(metric(t("Себестоимость метра проходки"), t("{0}/м", money(f.meterCost)), t("Износ текущего долота {0}%", number(r.bitWear, 0))))}
          </div><div className="well-mode-shares"><h4>{t("Проходка по режимам")}</h4>{tx(shares.total > 0 ? <><div className="well-mode-bar"><span style={{ width: `${shares.slidePercent}%` }}/><span style={{ width: `${shares.rotaryPercent}%` }}/></div><p><span>{t("Слайд ")}<b>{tx(number(shares.slidePercent))}%</b></span><span>{t("Ротор / РУС ")}<b>{tx(number(shares.rotaryPercent))}%</b></span></p><small>{t("Из ")}{tx(number(shares.total))}{t(" м после начала игры")}{tx(shares.rssPercent > 0 ? t("; РУС — {0}% всей проходки", number(shares.rssPercent)) : '')}{t(". Начальный готовый ствол не учитывается.")}</small></> : <p>{t("После начала игры проходки ещё не было.")}</p>)}</div></section>
          <p className="well-verdict">{tx(verticalTarget !== undefined ? t("Текущая глубина {0} м TVD. {1}", number(r.point.tvd), ended ? t("Результат зафиксирован.") : t("Для продолжения закройте отчёт и выберите темп.")) : exploration ? t("{0} Отобрано {1} из {2} м, извлечено {3} м керна. Горизонтальная проходка не требуется.", ended?t("Результат зафиксирован."):t("Текущий результат."), number(r.core?.covered ?? 0), number(corePlan), number(r.core?.recovered ?? 0)) : r.endedEarly ? t("Результат зафиксирован. В интервале пройдено {0} из {1} м. За невыполненные требования баллы не начислены; отдельного штрафа нет.", number(k.totalDrilledInReservoirWindow), r.target.targetHorizontalMD) : ended ? t("Строительство завершено. В интервале пройдено {0} м, из них в насыщенной части пласта {1} м. Расходы остановлены.", number(k.totalDrilledInReservoirWindow), number(k.effectivePayLength)) : t("Скважина в работе. Отчёт фиксирует состояние на момент открытия; для продолжения закройте его и выберите темп игры."))}</p>
        </div>
      </div>{tx(!ended && <div className="well-finish-early">{tx(confirmFinish ? <><p>{t("Завершить скважину? Продолжить её бурение будет нельзя. Баллы за невыполненные требования не начислятся.")}</p><button onClick={onEndEarly}>{t("Завершить и зафиксировать результат")}</button><button onClick={() => setConfirmFinish(false)}>{t("Отмена")}</button></> : <button onClick={() => setConfirmFinish(true)}>{t("Завершить скважину досрочно")}</button>)}</div>)}</div>
      <footer className="well-report-footer" data-tour-target="report-footer" inert={guideActive}><div><button onClick={onMainMenu}>{t("Главное меню")}</button><button onClick={onRestart}>{t("Повторить это задание")}</button>{tx(ended && <button className="well-advice-button" onClick={() => setAdviceOpen(true)}>{t("Получить совет")}</button>)}</div><div>{tx(!ended && <button onClick={onClose}>{t("Вернуться к бурению")}</button>)}<button className="well-next" onClick={onNextLocation}>{t("Новая скважина →")}</button></div></footer>
      {tx(reportReady&&currentGuide&&guideStep!==null&&<TourOverlay host={reportHost} focus={currentGuide.target} step={currentGuide.target} dim>
        <div className="tour-banner-copy" aria-live="polite"><small>{t("ОТЧЁТ · ")}{tx(guideStep+1)} / {tx(guide.length)}</small><h2>{tx(currentGuide.title)}</h2><p>{tx(currentGuide.body)}</p></div>
        <div className="tour-banner-actions">
          <button className="tour-primary" onClick={()=>setGuideStep(guideStep+1<guide.length?guideStep+1:null)}>{tx(guideStep+1===guide.length?t("Завершить знакомство"):t("Продолжить"))}</button>
          {tx(guideStep>0&&<button onClick={()=>setGuideStep(guideStep-1)}>{t("Назад")}</button>)}
          <button className="tour-skip" onClick={()=>setGuideStep(null)}>{t("Пропустить пояснения")}</button>
        </div>
      </TourOverlay>)}
      {tx(adviceOpen && <div className="well-advice-backdrop"><section className="well-advice" role="dialog" aria-modal="true" aria-labelledby="well-advice-title"><header><div><h3 id="well-advice-title">{t("Как улучшить следующую скважину")}</h3><small>{t("По результатам этой попытки · покупки необязательны")}</small></div><button autoFocus onClick={() => setAdviceOpen(false)} aria-label={t("Закрыть советы")}>×</button></header><div>{tx(advice.map(item => <article key={item.id}><h4>{tx(item.title)}</h4><p>{tx(item.detail)}</p></article>))}</div></section></div>)}
    </section>
    {tx(imageOpen && <ProfileViewer image={image} onSave={save} onClose={() => setImageOpen(false)}/>)}
  </div>;
}

export function WellSummaryModal({ isOpen, report, ...props }: Props) {
  return isOpen && report ? <ReportContent key={`${report.completed}-${report.point.md}`} report={report} {...props}/> : null;
}
