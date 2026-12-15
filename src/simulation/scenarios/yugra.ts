import type { Layer, LocationScenario } from '../../types/drilling.ts';

// Regional oil-bearing sandstone model.
const layer = (
  data: Pick<Layer, 'id' | 'name' | 'description' | 'topDepth' | 'bottomDepth' | 'pattern' | 'color'> & Partial<Layer>,
): Layer => ({
  hardness: 1.8, porePressureGrad: 1.0, collapseGrad: 1.08, fracGrad: 1.58,
  baseGamma: 65,
  optimalParams: {
    optimalWob: [10, 15], optimalRpm: [85, 115], optimalFlow: [34, 42],
    preferredBit: 'PDC_STANDARD', cavingSensitivity: 20,
    specialRiskText: 'Следите за очисткой ствола, расходом на выходе и состоянием стенок.',
  },
  ...data,
  pressurePrognosis: {
    porePressureGrad: data.porePressureGrad ?? 1.0,
    fracGrad: data.fracGrad ?? 1.58,
    poreUncertainty: .012, fracUncertainty: .025, confidence: 'HIGH',
  },
});

export const YUGRA_SCENARIO: LocationScenario = {
  id: 'yugra', name: 'Месторождение в Югре', basin: 'Западная Сибирь (ХМАО)',
  description: 'Изученный терригенный нефтяной объект около 2100 м. Плавная геометрия, высокая достоверность проекта и умеренные технологические риски — первый уровень проводки.',
  targetHorizon: 'Нефтенасыщенный пласт',
  targetDepthTVD: 2100, kickoffDepthTVD: 1100, targetHorizontalMD: 300,
  targetWindowTVD: [2100, 2118], budget: 3900000, dayRate: 240000,
  reservoirWaveAmplitude: 1.5, reservoirWaveFrequency: .012,
  initialEquipment: { topDrive: true, lwd: true, rss: false },
  difficulty: { level: 1, label: 'Начальная', reason: 'Изученный объект, плавный пласт, небольшой разброс проектных давлений.' },
  geologyNote: 'Условный неистощённый нефтяной участок: кровля целевого пласта около 2100 м, давление около 20 МПа. Разрез укрупнён по литологии, продуктивный коридор 18 м. Параметры устойчивости, потерь и гидроразрыва заданы для модели.',

  layers: [
    layer({ id: 's_upper', name: 'Верхний песчано-глинистый комплекс',
      description: 'Укрупнённый верхний разрез: пески и глинистые прослои. Небольшая крепость, важна промывка.',
      topDepth: 0, bottomDepth: 600, hardness: 1.2, collapseGrad: 1.05,
      pattern: 'sand', color: '#64748b', baseGamma: 45 }),
    layer({ id: 's_clay', name: 'Глинисто-алевритовый комплекс',
      description: 'Глинистые и алевритовые породы укрупнённого разреза. При недостаточной поддержке стенок возможны осыпи.',
      topDepth: 600, bottomDepth: 1500, hardness: 1.8, collapseGrad: 1.10,
      pattern: 'clay', color: '#475569', baseGamma: 95 }),
    layer({ id: 's_interbedded', name: 'Переслаивание песчаников, алевролитов и глин',
      description: 'Неоднородная осадочная толща. Чередование пород меняет скорость проходки и рекомендует внимательный подбор режима.',
      topDepth: 1500, bottomDepth: 1950, hardness: 2.2, collapseGrad: 1.09,
      pattern: 'shale', color: '#78716c', baseGamma: 75 }),
    layer({ id: 's_approach', name: 'Нижнемеловой песчано-алевритовый комплекс',
      description: 'Укрупнённый интервал подхода к целевому пласту. Завершайте набор угла с запасом до прогнозной кровли.',
      topDepth: 1950, bottomDepth: 2100, hardness: 2.3, collapseGrad: 1.10,
      pattern: 'shale', color: '#756a58', baseGamma: 65 }),
    layer({ id: 's_oil_target', name: 'Целевой нефтенасыщенный пласт',
      description: 'Целевой терригенный коллектор. Модельный коридор проводки — 18 м; фактическая кровля плавно меняется по отходу.',
      topDepth: 2100, bottomDepth: 2118, hardness: 2.1, porePressureGrad: .985,
      collapseGrad: 1.06, fracGrad: 1.56, lossOnsetGrad: 1.48,
      pattern: 'oil', color: '#b45309', baseGamma: 28, isReservoir: true, fluidType: 'oil',
      optimalParams: {
        optimalWob: [10, 15], optimalRpm: [85, 110], optimalFlow: [32, 40],
        preferredBit: 'PDC_STANDARD', cavingSensitivity: 15,
        specialRiskText: 'Целевой пласт. Держите ствол в нефтенасыщенной части; чрезмерная репрессия может вызвать потери раствора.',
      } }),
    layer({ id: 's_underlying', name: 'Подстилающий водонасыщенный песчано-глинистый комплекс',
      description: 'Модельный разрез ниже целевой нефтенасыщенной части. Проходка здесь не засчитывается в продуктивную длину.',
      topDepth: 2118, bottomDepth: 2600, hardness: 2.2, collapseGrad: 1.08,
      lossOnsetGrad: 1.50, pattern: 'water', color: '#1d4ed8', baseGamma: 55, fluidType: 'water' }),
  ],
};
