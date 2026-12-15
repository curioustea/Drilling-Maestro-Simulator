import { t, tx, numberLocale } from "../i18n/index.ts";
import React from 'react';
import type { LocationScenario } from '../types/drilling';
import { PRESSURE_CONFIDENCE_LABELS } from '../simulation/pressureModel';
import { getLayerBounds } from '../simulation/layerGeometry';
import { getReservoirSection } from '../simulation/reefGeometry';
import { samplePressureProfile } from '../simulation/pressureProfile';
import '../styles/pressure-prognosis.css';

export function PressurePrognosisPanel({ scenario }: { scenario: LocationScenario }) {
  const projectLayers = scenario.layers.filter(layer => layer.pressurePrognosis);
  const target = projectLayers.find(layer => layer.isReservoir);
  const reference = scenario.reef ? getReservoirSection(scenario, scenario.reef.centerEast - .15 * scenario.reef.widthMeters) : undefined;
  const layers = reference ? projectLayers.map(layer => {
    const bounds = getLayerBounds(layer, target, reference, scenario.reef);
    return { ...layer, topDepth: bounds.top, bottomDepth: bounds.bottom };
  }) : projectLayers;
  const confidence = layers.some(layer => layer.pressurePrognosis!.confidence === 'LOW') ? 'LOW'
    : layers.some(layer => layer.pressurePrognosis!.confidence === 'MEDIUM') ? 'MEDIUM' : 'HIGH';
  const width = 680, height = 335, left = 65, right = 28, top = 26, bottom = 62;
  const maxDepth = Math.ceil(Math.max(...layers.map(layer => layer.bottomDepth)) / 500) * 500;
  const maxDensity = Math.max(1.8, Math.ceil(Math.max(...layers.map(layer => layer.pressurePrognosis!.fracGrad + layer.pressurePrognosis!.fracUncertainty),
    ...(scenario.pressureProfile?.points.map(p => p.fracGrad+p.fracUncertainty) ?? [])) * 5) / 5);
  const ticks = Array.from({ length: Math.floor((maxDensity - .9) / .2 + 1e-6) + 1 }, (_, i) => .9 + i * .2);
  const x = (density: number) => left + (density - .85) / (maxDensity - .85) * (width - left - right);
  const y = (depth: number) => top + depth / maxDepth * (height - top - bottom);
  const profile = scenario.pressureProfile;
  const samples = profile ? [...new Set([...profile.points.map(p => p.depthTVD),
    ...Array.from({length: Math.floor(profile.points.at(-1)!.depthTVD/25)+1}, (_, i) => i*25)])]
    .sort((a,b) => a-b).map(depth => ({depth, p: samplePressureProfile(profile, depth)}))
    : layers.flatMap(layer => [{depth:layer.topDepth,p:layer.pressurePrognosis!},{depth:layer.bottomDepth,p:layer.pressurePrognosis!}]);
  const path = (key: 'porePressureGrad' | 'fracGrad') => samples.map(({depth,p},i) => `${i?'L':'M'} ${x(p[key])} ${y(depth)}`).join(' ');
  const band = (key: 'porePressureGrad' | 'fracGrad', uncertainty: 'poreUncertainty' | 'fracUncertainty') =>
    [...samples.map(({depth,p}) => `${x(p[key]-p[uncertainty])},${y(depth)}`),
      ...samples.toReversed().map(({depth,p}) => `${x(p[key]+p[uncertainty])},${y(depth)}`)].join(' ');
  return <div className="pressure-project">
    {tx(scenario.reef && <p><b>{t("Риф проекта: ")}{tx(scenario.reef.areaKm2.toFixed(2))}{t(" км².")}</b>{t(" Игровое сечение около ")}{tx(Math.round(scenario.reef.widthMeters))}{t(" м, мощность в центральной части ")}{tx(Math.round(scenario.reef.grossThickness))}{t(" м; между рифами около ")}{tx(scenario.reef.interReefThickness)}{t(" м. Площадь выбрана в опубликованном диапазоне 0,5–6 км²; форма сечения — игровое приближение. Таблица ниже описывает проектный разрез в районе цели. За боковыми границами рифа целевой зачёт отсутствует.")}</p>)}
    <div className="pressure-project-heading"><b>{t("Проектные градиенты")}</b><span data-confidence={confidence}>{t("Достоверность: ")}{tx(PRESSURE_CONFIDENCE_LABELS[confidence].toLowerCase())}</span></div>
    <p>{t("Полосы показывают неопределённость прогноза. Фактические давления могут отличаться. Достоверность по интервалам указана в таблице. Пределы устойчивости и начала поглощений уточняйте по показаниям бурения.")}</p>
    {tx(profile && <p>{t("Давление меняется непрерывно с TVD, в том числе внутри одного пласта. В таблице показаны значения на кровле и подошве интервала; по кривой планируйте утяжеление заранее.")}</p>)}
    {tx(layers.some(layer => layer.uncertainInterbed) && <p>{t("Межсолевой прослой показан прогнозным интервалом: точное положение тонкого прослоя и выраженность роста давления заранее не известны. Ширина этого интервала не является мощностью пласта.")}</p>)}
    {tx(target && <p><b>{t("Целевой интервал: ")}{tx(target.bottomDepth - target.topDepth)}{t(" м")}{tx(scenario.reservoirThicknessAmplitude ? t(" — номинальная мощность, изменяется по горизонтали") : '')}.</b>{t(" В зачёт программы идут метры только в выделенном целевом пласте; соседние интервалы в него не входят.")}</p>)}
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t("Проектные градиенты пластового давления и гидроразрыва по TVD с полосами неопределённости")}>
      {tx(ticks.map(value => <g key={value}><line x1={x(value)} x2={x(value)} y1={top} y2={height-bottom} className="pressure-grid"/><text x={x(value)} y={height-bottom+23} textAnchor="middle">{tx(value.toFixed(1))}</text></g>))}
      {tx(Array.from({ length: maxDepth / 500 + 1 }, (_, i) => i * 500).map(depth => <g key={depth}><line x1={left} x2={width-right} y1={y(depth)} y2={y(depth)} className="pressure-grid"/><text x={left-9} y={y(depth)+4} textAnchor="end">{tx(depth)}</text></g>))}
      {tx(layers.map(layer => {
        return <g key={layer.id}>
          {tx(layer.isReservoir && <rect x={left} y={y(layer.topDepth)} width={width-left-right} height={Math.max(3,y(layer.bottomDepth)-y(layer.topDepth))} fill="#fbbf24" opacity=".22"/>)}
        </g>;
      }))}
      <polygon points={band('porePressureGrad','poreUncertainty')} fill="#38bdf8" opacity=".22"/>
      <polygon points={band('fracGrad','fracUncertainty')} fill="#fb7185" opacity=".2"/>
      <path d={path('porePressureGrad')} fill="none" stroke="#38bdf8" strokeWidth="2.5"/>
      <path d={path('fracGrad')} fill="none" stroke="#fb7185" strokeWidth="2.5"/>
      <text x={left-8} y={13} textAnchor="end">{t("TVD, м")}</text>
      <text x={(left+width-right)/2} y={height-12} textAnchor="middle">{t("Эквивалентная плотность, г/см³")}</text>
    </svg>
    <div className="pressure-project-legend"><span>{t("● Эквивалент пластового давления")}</span><span>{t("● Эквивалент давления гидроразрыва")}</span><span>{t("▬ Целевой интервал")}</span></div>
    <div className="pressure-project-table"><table><thead><tr><th>{t("TVD, м")}</th><th>{t("Проектный разрез")}</th><th>{t("Эквивалент пластового давления, г/см³")}</th><th>{t("Эквивалент давления гидроразрыва, г/см³")}</th></tr></thead><tbody>
      {tx(layers.map(layer => {
        const start = profile ? samplePressureProfile(profile,layer.topDepth) : layer.pressurePrognosis!;
        const end = profile ? samplePressureProfile(profile,layer.bottomDepth) : start;
        const interval = samples.filter(s => s.depth >= layer.topDepth && s.depth <= layer.bottomDepth).map(s => s.p);
        const confidence = interval.some(p => p.confidence==='LOW') ? 'LOW' : start.confidence;
        const value = (key:'porePressureGrad'|'fracGrad',uncertainty:'poreUncertainty'|'fracUncertainty') => `${start[key].toFixed(3)}${profile ? ` → ${end[key].toFixed(3)}` : ''} ± ${Math.max(start[uncertainty],end[uncertainty],...interval.map(p=>p[uncertainty])).toFixed(3)}`;
        return <tr key={layer.id} className={layer.isReservoir ? 'pressure-target-row' : ''}><td>{tx(layer.topDepth.toLocaleString(numberLocale(), {maximumFractionDigits: 1}))}–{tx(layer.bottomDepth.toLocaleString(numberLocale(), {maximumFractionDigits: 1}))}{tx(layer.uncertainInterbed && <small>{t("прогнозный интервал")}</small>)}</td><td>{tx(layer.name)}<small>{t("Достоверность: ")}{tx(PRESSURE_CONFIDENCE_LABELS[confidence].toLowerCase())}</small></td><td>{tx(value('porePressureGrad','poreUncertainty'))}</td><td>{tx(value('fracGrad','fracUncertainty'))}</td></tr>;
      }))}
    </tbody></table></div>
    <details><summary>{t("Основа проекта и особенности участка")}</summary><p>{tx(scenario.geologyNote)}</p>{tx(scenario.geologySources?.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{tx(source.title)} ↗</a>))}</details>
  </div>;
}
