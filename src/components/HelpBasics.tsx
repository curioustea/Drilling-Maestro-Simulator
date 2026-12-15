import { t, tx } from "../i18n/index.ts";
import React, {useState} from 'react';
import '../styles/help-basics.css';

export function HelpBasics({onTopic}: {onTopic: (topic: 'STEERING'|'HYDRAULICS'|'COMPLICATIONS'|'WELL_CONTROL') => void}) {
  const [inclination,setInclination]=useState(90);
  const [density,setDensity]=useState<'low'|'normal'|'high'>('normal');
  const radians=inclination*Math.PI/180;
  const tipX=148+96*Math.sin(radians),tipY=118+96*Math.cos(radians);
  return <div className="help-basics">
    <section className="help-basic-intro">
      <h3>{t("Ваша задача — построить скважину")}</h3>
      <p>{t("Доведите долото до цели, пробурите заданный интервал пласта и контролируйте расходы и осложнения. В разведочной скважине необходимо отобрать керн из заданного интервала.")}</p>
      <ol className="help-cycle"><li><b>{t("1. Задание")}</b><span>{t("Изучите глубину цели, профиль и бюджет.")}</span></li><li><b>{t("2. Бурение")}</b><span>{t("Задайте режим и направление, начните игру.")}</span></li><li><b>{t("3. Контроль")}</b><span>{t("Следите за показателями и реагируйте на предупреждения.")}</span></li><li><b>{t("4. Отчёт")}</b><span>{t("Сравните результат с заданием и расходами.")}</span></li></ol>
    </section>
    <section><h3>{t("Что показывает пульт")}</h3><div className="help-instrument-grid">
      <article><b>MD</b><strong>{t("Глубина по стволу")}</strong><p>{t("Длина пробурённого пути долота.")}</p></article>
      <article><b>TVD</b><strong>{t("Вертикальная глубина")}</strong><p>{t("Глубина относительно устья. В наклонной скважине меньше MD.")}</p></article>
      <article><b>{t("МСП / ROP")}</b><strong>{t("Механическая скорость проходки")}</strong><p>{t("Сколько метров скважины бурится за час игрового времени.")}</p></article>
      <article><b>WOB</b><strong>{t("Осевая нагрузка на долото")}</strong><p>{t("Заданная нагрузка может отличаться от фактической из-за сопротивления колонны.")}</p></article>
      <article><b>RPM / Q</b><strong>{t("Вращение и расход")}</strong><p>{t("Частота вращения бурильной колонны и расход бурового раствора. Сверяйте с режимом для породы на забое.")}</p></article>
      <article><b>{t("SPP / ЭЦП")}</b><strong>{t("Давление и плотность")}</strong><p>{t("Давление нагнетания и эквивалентная циркуляционная плотность на забое. Следите также за расходом на выходе и объёмом раствора.")}</p></article>
    </div><button className="help-link" onClick={()=>onTopic('HYDRAULICS')}>{t("Подробнее о параметрах бурения")}</button></section>
    <section className="help-basic-interactive"><div><h3>{t("Как управлять траекторией")}</h3><p>{t("Зенитный угол отсчитывается от вертикали. При 0° ствол идёт вниз, при 90° — горизонтально. Измените угол и посмотрите, как изменится продолжение ствола.")}</p>
      <label className="help-slider"><span>{t("Зенитный угол ")}<b>{tx(inclination)}°</b></span><input type="range" min="0" max="110" value={inclination} onChange={e=>setInclination(e.target.valueAsNumber)}/></label>
      <p className="help-feedback" role="status">{tx(inclination===90?t("Горизонтальная траектория."):inclination<90?t("Долото направлено глубже."):t("Долото направлено вверх."))}</p>
      <p>{t("РУС автоматически набирает и удерживает заданный угол. При ВЗД направление меняется в режиме слайда; роторное бурение стабилизирует направление. Смотрите на прогноз траектории и корректируйте угол заранее.")}</p><button className="help-link" onClick={()=>onTopic('STEERING')}>{t("Подробнее об управлении траекторией")}</button></div>
      <svg viewBox="0 0 330 220" role="img" aria-label={t("Пример изменения зенитного угла в пласте")}><rect width="330" height="220" rx="8" fill="#111f30"/><rect y="99" width="330" height="40" fill="#775326"/><path d="M0 99H330M0 139H330" stroke="#d5a75a" strokeDasharray="4 4"/><text x="15" y="90">{t("Кровля пласта")}</text><text x="15" y="157">{t("Подошва пласта")}</text><path d="M42 18V55Q42 118 110 118H148" stroke="#e6eef8" strokeWidth="5" fill="none" strokeLinecap="round"/><circle cx="148" cy="118" r="5" fill="#ffbc54"/><path d={`M148 118L${tipX} ${tipY}`} stroke={tipY<99||tipY>139?'#ff9c92':'#6ed6a5'} strokeWidth="3" strokeDasharray="7 5"/><text x="159" y="107">{tx(inclination)}°</text></svg>
    </section>
    <section className="help-basic-interactive"><div><h3>{t("Почему возникают осложнения")}</h3><p>{t("Плотность бурового раствора влияет на давление в скважине. Сравните три состояния. Это объяснение принципа игрового взаимодействия; конкретные допустимые значения зависят от пласта и режима циркуляции.")}</p>
      <div className="help-choice"><button aria-pressed={density==='low'} onClick={()=>setDensity('low')}>{t("Низкая плотность")}</button><button aria-pressed={density==='normal'} onClick={()=>setDensity('normal')}>{t("Допустимая")}</button><button aria-pressed={density==='high'} onClick={()=>setDensity('high')}>{t("Высокая плотность")}</button></div>
      <p className="help-feedback" role="status">{tx(density==='low'?t("Возможен приток пластового флюида или потеря устойчивости стенок."):density==='high'?t("Возможно поглощение бурового раствора в пласт."):t("Давление находится в допустимом диапазоне для выбранного примера."))}</p>
      <p>{t("При предупреждении остановите углубление и откройте блок диагностики. Он объясняет причину, показывает показания и доступные действия.")}</p><button className="help-link" onClick={()=>onTopic('COMPLICATIONS')}>{t("Подробнее об осложнениях")}</button></div>
      <svg viewBox="0 0 330 220" role="img" aria-label={t("Сравнение давления раствора и пластового давления")}><rect width="330" height="220" rx="8" fill="#111f30"/><rect x="166" y="25" width="164" height="170" fill="#725329"/><path d="M155 20V200M175 20V200" stroke="#a9c1d2" strokeWidth="3"/><rect x="59" y="25" width="96" height="170" fill="#315772"/><text x="70" y="45">{t("Раствор")}</text><text x="220" y="45">{t("Пласт")}</text>{tx(density==='low'?<path d="M260 110H120L135 99M120 110l15 11" stroke="#ffbd65" strokeWidth="4" fill="none"/>:density==='high'?<path d="M110 110H250L235 99M250 110l-15 11" stroke="#8ed5f9" strokeWidth="4" fill="none"/>:<g stroke="#6ed6a5" strokeWidth="4"><path d="M121 110H153M207 110H175"/><path d="M146 103l7 7-7 7M182 103l-7 7 7 7" fill="none"/></g>)}</svg>
    </section>
    <section><h3>{t("Когда задание выполнено")}</h3><p>{t("Итоговый отчёт показывает попадание в цель, зенитный угол входа в пласт, проходку в насыщенной части пласта, расходы и осложнения. Для разведочной скважины оцениваются также отбор и выход керна. Можно закончить скважину досрочно: результат будет рассчитан по фактически выполненным требованиям.")}</p><p>{t("Ускорение игрового времени не уменьшает стоимость работ. Если хотите разобраться в отдельной ситуации, поставьте игру на паузу и откройте справку.")}</p><button className="help-link" onClick={()=>onTopic('WELL_CONTROL')}>{t("Открыть тренажёр глушения")}</button></section>
  </div>;
}
