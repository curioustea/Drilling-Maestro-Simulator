import { t, tx, numberLocale } from "../../i18n/index.ts";
import React, { useEffect, useReducer, useState } from 'react';
import { practiceWell } from '../../simulation/practiceWell';

import { circulationProfile, gasAtSurfaceInWell } from '../../simulation/wellHydraulics';
import '../../styles/well-control.css';

const modes = { open: 'Открытое ПВО', closed: 'Закрытое ПВО', choke: 'Через дроссель' };
type Mode = keyof typeof modes;
const format = (value: number, digits = 1) => value.toLocaleString(numberLocale(), { maximumFractionDigits: digits, minimumFractionDigits: digits });

export function WellControlHelp({ onPractice }: { onPractice?: () => void } = {}) {
  const [mode, setMode] = useState<Mode>('closed');
  const [engine, setEngine] = useState(() => practiceWell('closed'));
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [, refresh] = useReducer((revision: number) => revision + 1, 0);
  function reset(nextMode: Mode) {
    setPlaying(false);
    setMode(nextMode);
    setElapsed(0);
    setEngine(practiceWell(nextMode));
  }
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      engine.update(80);
      onPractice?.();
      setElapsed(value => value + 80);
    }, 220);
    return () => clearInterval(timer);
  }, [engine, playing, onPractice]);

  const well = engine.hydraulics!;
  const plan = engine.getKillPlan();
  const pressure = well.annularPressureMpa ?? 0;
  const annulus = circulationProfile(well, engine.currentPoint.md).annulus;
  const gas = annulus.filter(interval => interval.batch.fluid === 'gas');
  return <section className="well-control-help">
    <h3>{t("Глушение в учебных скважинах")}</h3>
    <ol className="well-control-steps">
      <li><b>{t("Закройте ПВО")}</b><span>{t("Откройте «Циркуляцию». Сверьте давление в затрубье и запас давления до начала поглощения.")}</span></li>
      <li><b>{t("Вымойте пластовый флюид из скважины")}</b><span>{t("Нажмите «Начать циркуляцию через линию дросселирования», включите насос и задайте малый расход. Держите давление в трубах около цели, регулируя дроссель.")}</span></li>
      <li><b>{t("Заместите раствор")}</b><span>{t("Задайте плотность по листу. Проследите фронт до устья. Когда затрубное давление снято и статический запас восстановлен, пульт разрешит открыть ПВО.")}</span></li>
    </ol>
    <div className="well-control-practice">
      <header><h4>{t("Как движется газ")}</h4><span>{t("Тренировка · отдельная скважина")}</span></header>
      <div className="well-control-modes" aria-label={t("Режим тренировки")}>
        {tx((Object.keys(modes) as Mode[]).map(item => <button key={item} aria-pressed={mode === item} onClick={() => reset(item)}>{tx(modes[item])}</button>))}
      </div>
      <div className="well-control-practice-grid">
        <figure className="well-control-figure" aria-label={t("Трубы и затрубье учебной скважины")}>
          <div className="well-control-flow-label"><span>{t("Трубы ↓")}</span><span>{t("Затрубье ↑")}</span></div>
          <div className="well-control-bore">
            <div className="well-control-pipe"/>
            <div className="well-control-annulus"/>
            {tx(gas.map((interval, index) => <div className="well-control-gas" key={index}
              style={{ top: `${100 * interval.topMd / engine.currentPoint.md}%`, height: `${100 * (interval.bottomMd - interval.topMd) / engine.currentPoint.md}%` }}/>))}
            <div className="well-control-shoe" style={{ top: `${100 * well.casing[0].md / engine.currentPoint.md}%` }}>{t("Башмак · ")}{tx(well.casing[0].md)}{t(" м")}</div>
          </div>
          <figcaption><i aria-hidden="true"/>{t(" Газ ")}{tx(gas[0] ? t("· верх пачки {0} м MD", Math.round(gas[0].topMd)) : t("· в стволе нет"))}</figcaption>
        </figure>
        <div className="well-control-practice-controls">
          <dl className="drill-well-control-readings">
            <div><dt>{t("Затрубное давление")}</dt><dd>{tx(format(pressure, 2))}{t(" МПа")}</dd></div>
            <div><dt>{t("Максимально допустимое давление в затрубье на устье (MAASP)")}</dt><dd>{tx(plan ? t("{0} МПа", format(plan.maasp ?? 0, 2)) : '—')}</dd></div>
            <div><dt>{t("Давление в трубах")}</dt><dd>{tx(format(engine.telemetry.spp, 2))}{t(" МПа")}</dd></div>
            <div><dt>{t("Расход на входе / выходе")}</dt><dd>{tx(format(well.actualFlow))} / {tx(format(well.returnFlow))}{t(" л/с")}</dd></div>
          </dl>
          {tx(mode === 'choke' && <label className="drill-choke"><span>{t("Открытие дросселя, %")}</span>
            <input type="range" min="0" max="100" value={Math.round((well.chokeOpening ?? 0) * 100)}
              onChange={event => { engine.setChokeOpening(event.target.valueAsNumber / 100); refresh(); }}/>
            <b>{tx(Math.round((well.chokeOpening ?? 0) * 100))}%</b></label>)}
          <div className="well-control-practice-actions">
            <button onClick={() => setPlaying(value => !value)}>{tx(playing ? t("Пауза") : t("Пустить время"))}</button>
            <button onClick={() => reset(mode)}>{t("Сбросить")}</button>
          </div>
          <small>{t("Прошло ")}{tx(Math.round(elapsed / 60))}{t(" мин · газ в затрубье ")}{tx(format(gasAtSurfaceInWell(well)))}{t(" м³ при атмосферном давлении")}</small>
          <p>{tx(mode === 'open' ? t("Проследите, как газ поднимается с выключенными насосами. У поверхности расширение увеличивает возврат.")
            : mode === 'closed' ? t("Пустите время. Пачка движется, возврат равен нулю, а затрубное давление меняется.")
              : t("Попробуйте прикрыть дроссель. Сравните рост давления в затрубье и изменение возврата."))}</p>
        </div>
      </div>
    </div>
    <p className="well-control-note"><b>{t("Контролируйте запас давления.")}</b>{t(" MAASP показывает статический предел по башмаку. При циркуляции смотрите также на запас давления до начала поглощения. Если минимальное противодавление выше доступного предела, проверьте меньший расход и план крепления.")}</p>
  </section>;
}
