import type { Layer, LocationScenario } from '../../types/drilling.ts';

// Regional geological conditions inform the game model.
// Published elevations are not TVD. This model assumes a +10 m wellhead.
// Local beds, pressure conversion and all operational limits are game choices.
const layer = (
  data: Pick<Layer, 'id' | 'name' | 'description' | 'topDepth' | 'bottomDepth' | 'pattern' | 'color'> & Partial<Layer>,
): Layer => ({
  hardness: 2.2, porePressureGrad: 1.04, collapseGrad: 1.12, fracGrad: 1.45,
  baseGamma: 70,
  optimalParams: {
    optimalWob: [10, 15], optimalRpm: [85, 110], optimalFlow: [34, 42],
    preferredBit: 'PDC_STANDARD', cavingSensitivity: 25,
    specialRiskText: 'Сверяйте проект с возвратом раствора, газопоказаниями, ёмкостями и состоянием стенок. Рост газа сам по себе не означает приток.',
  },
  ...data,
  pressurePrognosis: {
    porePressureGrad: data.porePressureGrad ?? 1.04,
    fracGrad: data.fracGrad ?? 1.45,
    poreUncertainty: .020, fracUncertainty: .040, confidence: 'HIGH',
  },
});

export const YAMAL_SCENARIO: LocationScenario = {
  id: 'yamal', name: 'Месторождение на Ямале', basin: 'Западно-Сибирский бассейн · Ямал',
  description: 'Газонасыщенный объект около 1240 м TVD. Проводка выбранного прослоя после пересечения верхнего газового интервала; контроль притока, возврата и плотности по проекту и показаниям.',
  targetHorizon: 'Газонасыщенный пласт',
  targetDepthTVD: 1240, kickoffDepthTVD: 820, targetHorizontalMD: 350,
  targetWindowTVD: [1240, 1256], budget: 5400000, dayRate: 350000,
  reservoirWaveAmplitude: 2.5, reservoirWaveFrequency: .016,
  reservoirBaseLabel: 'ГРАНИЦА ЦЕЛЕВОГО ПЛАСТА',
  initialEquipment: { topDrive: true, lwd: true, rss: true },
  difficulty: { level: 3, label: 'Повышенная', reason: 'Газовые интервалы, более короткий запас глубины для захода и волнистый целевой пласт. РУС установлена; прогноз давлений высокой достоверности.' },
  geologyNote: 'Для модельного газонасыщенного участка принято устье +10 м и кровля целевого пласта 1240 м TVD. ГВК находится на 1470 м TVD и не совпадает с подошвой цели. В целевом интервале задано около 14,0 МПа с учётом газового столба. Коридор 16 м и соседние прослои модельные; верхний газовый интервал не входит в задание. Геометрия, градиенты, устойчивость, потери и режимы заданы для симуляции.',

  layers: [
    layer({ id: 'b_frozen', name: 'Верхний песчано-глинистый комплекс · ММП',
      description: 'Модельный верхний разрез с многолетнемёрзлыми породами. Температура и оттаивание в игре не рассчитываются.',
      topDepth: 0, bottomDepth: 300, hardness: 1.8, porePressureGrad: 1.00, collapseGrad: 1.06, fracGrad: 1.44,
      pattern: 'sand', color: '#a5bccb', baseGamma: 55 }),
    layer({ id: 'b_upper', name: 'Верхний глинисто-песчаный комплекс',
      description: 'Укрупнённая верхняя толща. Границы отдельных свит не воспроизводятся; корректируйте режим при смене литологии.',
      topDepth: 300, bottomDepth: 660, hardness: 2.2, porePressureGrad: 1.00, collapseGrad: 1.10, fracGrad: 1.43,
      pattern: 'clay', color: '#65778a', baseGamma: 90 }),
    layer({ id: 'b_upper_gas', name: 'Верхний транзитный газовый прослой',
      description: 'Газовый песчаник вне целевой программы. Местная толщина 20 м — допущение; ориентир давления около 6,73 МПа. Газопоказания оценивайте вместе с балансом раствора.',
      topDepth: 660, bottomDepth: 680, hardness: 1.9, porePressureGrad: 1.024, collapseGrad: 1.06, fracGrad: 1.34,
      lossOnsetGrad: 1.24, pattern: 'gas', color: '#b9b258', baseGamma: 27, fluidType: 'gas' }),
    layer({ id: 'b_intermediate', name: 'Промежуточный песчано-глинистый комплекс',
      description: 'Укрупнённый разрез между выбранными газовыми интервалами. Модель не является полной стратиграфической колонкой месторождения.',
      topDepth: 680, bottomDepth: 1140, hardness: 2.4,
      pattern: 'shale', color: '#6b7582', baseGamma: 75 }),
    layer({ id: 'b_target_roof', name: 'Глинистый интервал над целевым пластом',
      description: 'Модельная кровля выбранного коридора. Подготовьте раствор к прогнозному росту давления перед входом в газовый песчаник.',
      topDepth: 1140, bottomDepth: 1240, hardness: 2.4, porePressureGrad: 1.12, collapseGrad: 1.18, fracGrad: 1.43,
      pattern: 'clay', color: '#53677b', baseGamma: 105 }),
    layer({ id: 'b_gas_target', name: 'Целевой газонасыщенный пласт',
      description: 'Выбранный газовый прослой; только здесь набирается целевая проходка. Его подошва — граница коридора, а не ГВК.',
      topDepth: 1240, bottomDepth: 1256, hardness: 2.2, porePressureGrad: 1.15, collapseGrad: 1.18, fracGrad: 1.40,
      lossOnsetGrad: 1.32, pattern: 'gas', color: '#d6bd4e', baseGamma: 25, isReservoir: true, fluidType: 'gas',
      optimalParams: {
        optimalWob: [10, 15], optimalRpm: [85, 110], optimalFlow: [34, 42],
        preferredBit: 'PDC_STANDARD', cavingSensitivity: 25,
        specialRiskText: 'Держите ствол в 16-метровом целевом пласте. При росте газа проверяйте расход на выходе и ёмкости; при подтверждённом притоке герметизируйте устье и восстанавливайте противодавление.',
      } }),
    layer({ id: 'b_below_target', name: 'Нижнее песчано-глинистое переслаивание',
      description: 'Модельная часть газонасыщенного пакета ниже выбранного прослоя. Не входит в целевой коридор; его подошва не означает выход в воду.',
      topDepth: 1256, bottomDepth: 1450, hardness: 2.4, porePressureGrad: 1.10, collapseGrad: 1.16, fracGrad: 1.46,
      pattern: 'shale', color: '#76818a', baseGamma: 78 }),
    layer({ id: 'b_lower_gas', name: 'Нижний газовый прослой вне задания',
      description: 'Нецелевой газонасыщенный интервал над модельным ГВК 1470 м TVD. Ориентир давления около 14,3 МПа; проходка здесь не засчитывается.',
      topDepth: 1450, bottomDepth: 1470, hardness: 2.2, porePressureGrad: 1.00, collapseGrad: 1.08, fracGrad: 1.32,
      lossOnsetGrad: 1.24, pattern: 'gas', color: '#9a975a', baseGamma: 30, fluidType: 'gas' }),
    layer({ id: 'b_water', name: 'Водонасыщенная часть модельного разреза ниже ГВК',
      description: 'Условный нижележащий водонасыщенный песчано-глинистый комплекс. ГВК задан отдельно от подошвы целевого пласта.',
      topDepth: 1470, bottomDepth: 1800, hardness: 2.3, porePressureGrad: 1.01, collapseGrad: 1.08, fracGrad: 1.42,
      lossOnsetGrad: 1.28, pattern: 'water', color: '#4084ab', baseGamma: 45, fluidType: 'water' }),
  ],
};
