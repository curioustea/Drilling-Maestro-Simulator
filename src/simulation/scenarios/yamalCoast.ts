import type { LocationScenario, PressureProfile, PressureProfilePoint } from '../../types/drilling.ts';
import { profileLayers } from '../pressureProfile.ts';

// Regional model of a deep gas-condensate interval.
// The +10 m datum, local bed arrangement and operational limits are model choices.
const point = (depthTVD: number, porePressureMpa: number, collapseGrad: number, fracGrad: number,
  lossOnsetGrad: number, deep = false): PressureProfilePoint => ({
  depthTVD, porePressureMpa, collapseGrad, fracGrad, lossOnsetGrad,
  poreUncertainty: deep ? .045 : .018, fracUncertainty: deep ? .065 : .035,
  confidence: deep ? 'LOW' : 'MEDIUM',
});
export const YAMAL_COAST_PRESSURE: PressureProfile = { points: [
  point(0, 0, 1.06, 1.62, 1.54),
  point(800, 7.95, 1.12, 1.65, 1.56),
  point(1400, 15.1, 1.17, 1.80, 1.70),
  point(1700, 18.0, 1.20, 1.84, 1.74),
  point(1900, 20.5, 1.22, 1.86, 1.75),
  point(2150, 31.0, 1.53, 2.05, 1.90, true),
  point(2320, 40.7, 1.83, 2.16, 1.98, true),
  point(2350, 41.6, 1.84, 2.12, 1.98, true),
  point(2370, 41.625, 1.84, 2.12, 1.98, true),
  point(2446, 41.71, 1.80, 2.10, 1.95, true),
  point(2800, 48.5, 1.82, 2.15, 2.02, true),
] };

export const YAMAL_COAST_SCENARIO: LocationScenario = {
  id: 'yamalCoast', name: 'Месторождение на побережье Ямала', basin: 'Западно-Сибирский бассейн · Ямал',
  description: 'Газоконденсатный объект около 2350 м TVD: тонкий целевой пласт и АВПД. Подготовьте раствор к росту давления по непрерывной проектной кривой и уточняйте прогноз по бурению.',
  targetHorizon: 'Газоконденсатный пласт',
  targetDepthTVD: 2350, kickoffDepthTVD: 1250, targetHorizontalMD: 350,
  targetWindowTVD: [2350,2360], budget: 9200000, dayRate: 480000,
  reservoirWaveAmplitude: 3, reservoirWaveFrequency: .014,
  reservoirThicknessAmplitude: 1, reservoirThicknessFrequency: .011,
  reservoirBaseLabel: 'ГРАНИЦА ЦЕЛЕВОГО ПЛАСТА',
  initialEquipment: { topDrive: true, lwd: true, rss: true, bariteInventoryKg: 24000 },
  difficulty: { level: 5, label: 'Очень высокая', reason: 'АВПД, 10-метровый целевой коридор и неопределённость глубокого прогноза. Требуется поэтапное утяжеление; РУС установлена.' },
  pressureProfile: YAMAL_COAST_PRESSURE,
  geologyNote: 'Модель глубокого газоконденсатного объекта: устье +10 м, кровля 2350 м TVD. Целевые 10 м, разделитель 4 м и соседний газовый прослой 6 м образуют локальный разрез 20 м. Давление у цели около 41,6 МПа. Транзитные газовые интервалы не засчитываются. Непрерывная кривая роста АВПД, неопределённость прогноза, границы, FG, устойчивость, потери, волнистость и запасы материалов заданы для симуляции.',

  layers: profileLayers(YAMAL_COAST_PRESSURE, [
    { id:'kh_upper', name:'Верхний песчано-глинистый комплекс · ММП', topDepth:0, bottomDepth:780, pattern:'sand', hardness:1.9, baseGamma:65, color:'#91a8bb', description:'Укрупнённый верхний комплекс. Температура и оттаивание ММП отдельно не рассчитываются.' },
    { id:'kh_upper_gas', name:'Верхний транзитный газовый прослой', topDepth:780, bottomDepth:798, pattern:'gas', fluidType:'gas', baseGamma:27, color:'#b8b36e', description:'Нецелевой газовый интервал. Местные 18 м — модельный прослой; исторический ориентир давления в интервале 7,95 МПа.' },
    { id:'kh_middle', name:'Промежуточный песчано-глинистый комплекс', topDepth:798, bottomDepth:1400, pattern:'clay', color:'#6e8194' },
    { id:'kh_lower_gas', name:'Нижний транзитный газовый прослой', topDepth:1400, bottomDepth:1416, pattern:'gas', fluidType:'gas', baseGamma:30, color:'#b7a764', description:'Нецелевой газовый интервал; местная толщина условна. Исторический ориентир давления группы 15,27 МПа.' },
    { id:'kh_approach', name:'Глинисто-алевритовая толща · рост АВПД', topDepth:1416, bottomDepth:2350, pattern:'shale', hardness:2.8, baseGamma:105, color:'#465a70' },
    { id:'kh_gas_target', name:'Целевой газоконденсатный пласт', topDepth:2350, bottomDepth:2360, pattern:'gas', fluidType:'gas', isReservoir:true, hardness:2.5, baseGamma:25, color:'#e0bf52', description:'Только этот волнистый пласт засчитывается в задание. Номинальная толщина 10 м, фактическая игровая 9–11 м; это не вся газоконденсатная залежь.' },
    { id:'kh_separator', name:'Глинистый разделитель', topDepth:2360, bottomDepth:2364, pattern:'clay', baseGamma:110, color:'#566777' },
    { id:'kh_adjacent', name:'Соседний газовый прослой вне задания', topDepth:2364, bottomDepth:2370, pattern:'gas', fluidType:'gas', baseGamma:29, color:'#a79654' },
    { id:'kh_below', name:'Подстилающий глинисто-алевритовый комплекс', topDepth:2370, bottomDepth:2800, pattern:'shale', hardness:3, color:'#35485b', description:'Укрупнённая нижняя толща. Верхняя граница не является ГВК; водяной пласт непосредственно под целью не задаётся.' },
  ]),
};
