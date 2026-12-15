import type { Layer, LocationScenario } from '../../types/drilling.ts';

// Terrigenous pay model; historical geological ranges inform the simulation.
// The 1680 m datum, bed split, overburden and operational limits are game choices.
const layer = (
  data: Pick<Layer, 'id' | 'name' | 'description' | 'topDepth' | 'bottomDepth' | 'pattern' | 'color'> & Partial<Layer>,
): Layer => ({
  hardness: 2.5, porePressureGrad: 1.04, collapseGrad: 1.12, fracGrad: 1.61,
  baseGamma: 65,
  optimalParams: {
    optimalWob: [12, 17], optimalRpm: [80, 105], optimalFlow: [34, 42],
    preferredBit: 'PDC_STANDARD', cavingSensitivity: 25,
    specialRiskText: 'Подбирайте режим по фактической нагрузке, моменту, очистке ствола и состоянию стенок.',
  },
  ...data,
  pressurePrognosis: {
    porePressureGrad: data.porePressureGrad ?? 1.04,
    fracGrad: data.fracGrad ?? 1.61,
    poreUncertainty: .015, fracUncertainty: .030, confidence: 'HIGH',
  },
});

export const TATARSTAN_SCENARIO: LocationScenario = {
  id: 'tatarstan', name: 'Месторождение в Татарстане', basin: 'Волго-Уральский бассейн (Татарстан)',
  description: 'Изученный терригенный нефтяной объект около 1680 м. Узкий целевой пласт отделён глинами от соседнего песчаника; выше по разрезу меняются режимы в карбонатах и глинах.',
  targetHorizon: 'Нефтенасыщенный пласт',
  targetDepthTVD: 1680, kickoffDepthTVD: 950, targetHorizontalMD: 320,
  targetWindowTVD: [1680, 1688], budget: 4600000, dayRate: 280000,
  reservoirWaveAmplitude: 2, reservoirWaveFrequency: .018,
  reservoirBaseLabel: 'ПОДОШВА / ГЛИНИСТЫЙ РАЗДЕЛ',
  initialEquipment: { topDrive: true, lwd: true, rss: false },
  difficulty: { level: 2, label: 'Умеренная', reason: 'Тонкий целевой пласт, глинистый раздел и смена режимов в вышележащей толще. Проектные давления изучены хорошо.' },
  geologyNote: 'Условный неистощённый участок: давление около 17,5 МПа, целевая кровля 1680 м TVD. Целевой пласт 8 м, глинистый раздел 4 м и соседний нефтенасыщенный прослой 8 м образуют модель расчленённости. Зачёт 320 м ведётся только в верхнем целевом пласте. Литология, давления, устойчивость, потери, режимы и кривизна заданы для симуляции.',

  layers: [
    layer({ id: 'r_upper', name: 'Верхний терригенно-карбонатный комплекс',
      description: 'Укрупнённый верхний разрез с чередованием осадочных пород. Точные границы стратиграфических подразделений не моделируются.',
      topDepth: 0, bottomDepth: 450, hardness: 1.8, porePressureGrad: 1.01, collapseGrad: 1.06, fracGrad: 1.62,
      pattern: 'shale', color: '#64748b', baseGamma: 60 }),
    layer({ id: 'r_carbonate', name: 'Карбонатный комплекс с глинистыми прослоями',
      description: 'Укрупнённая вышележащая карбонатная толща. Более крепкие прослои требуют умеренных оборотов; возможны проводящие трещины.',
      topDepth: 450, bottomDepth: 1100, hardness: 3.1, porePressureGrad: 1.02, collapseGrad: 1.09, fracGrad: 1.50,
      lossOnsetGrad: 1.42, pattern: 'carbonate', color: '#8b929a', baseGamma: 40,
      optimalParams: {
        optimalWob: [14, 19], optimalRpm: [65, 90], optimalFlow: [34, 42],
        preferredBit: 'PDC_STANDARD', cavingSensitivity: 15,
        specialRiskText: 'Снизьте обороты при росте вибраций и износа. Контролируйте возврат: потери возможны по существующим проводящим путям.',
      } }),
    layer({ id: 'r_mixed', name: 'Карбонатно-глинистое переслаивание',
      description: 'Укрупнённый разрез над терригенным девоном. Смена крепости и глинистых прослоев требует корректировки режима.',
      topDepth: 1100, bottomDepth: 1600, hardness: 2.8, pattern: 'shale', color: '#746e68', baseGamma: 75 }),
    layer({ id: 'r_cover', name: 'Глинисто-алевритовый комплекс над целевым пластом',
      description: 'Глинистые и алевритовые породы над выбранным прослоем. При снижении поддержки стенок возможны осыпи; следите за моментом и очисткой ствола.',
      topDepth: 1600, bottomDepth: 1680, porePressureGrad: 1.055, collapseGrad: 1.15, fracGrad: 1.62,
      pattern: 'clay', color: '#475569', baseGamma: 105 }),
    layer({ id: 'r_oil_target', name: 'Целевой нефтенасыщенный пласт',
      description: 'Верхний выбранный нефтенасыщенный пласт модели. Только проводка в этом коридоре засчитывается в задание.',
      topDepth: 1680, bottomDepth: 1688, hardness: 2.6, porePressureGrad: 1.062, fracGrad: 1.60,
      lossOnsetGrad: 1.49, pattern: 'oil', color: '#d97706', baseGamma: 30, isReservoir: true, fluidType: 'oil',
      optimalParams: {
        optimalWob: [12, 17], optimalRpm: [80, 100], optimalFlow: [32, 40],
        preferredBit: 'PDC_STANDARD', cavingSensitivity: 20,
        specialRiskText: 'Целевой коридор — 8 м. Держитесь над глинистым разделом; соседний нефтяной прослой не входит в зачёт. При долгом слайде следите за риском прихвата.',
      } }),
    layer({ id: 'r_clay_separator', name: 'Глинистый раздел',
      description: 'Модельная глинистая перемычка между двумя песчано-алевритовыми прослоями. Это подошва целевого коридора, а не водонефтяной контакт.',
      topDepth: 1688, bottomDepth: 1692, hardness: 2.4, porePressureGrad: 1.062, collapseGrad: 1.14, fracGrad: 1.63,
      pattern: 'clay', color: '#526171', baseGamma: 110 }),
    layer({ id: 'r_adjacent_oil', name: 'Соседний нефтенасыщенный прослой (вне задания)',
      description: 'Второй песчано-алевритовый прослой модели. Нефтенасыщенность не означает выполнение программы: этот интервал не засчитывается в целевую проходку.',
      topDepth: 1692, bottomDepth: 1700, hardness: 2.6, porePressureGrad: 1.062, fracGrad: 1.60,
      lossOnsetGrad: 1.47, pattern: 'oil', color: '#92602c', baseGamma: 32, fluidType: 'oil' }),
    layer({ id: 'r_underlying', name: 'Нижележащий терригенный комплекс',
      description: 'Продолжение песчано-глинистого разреза ниже выбранного пакета. Проходка здесь не входит в программу целевого пласта.',
      topDepth: 1700, bottomDepth: 2100, hardness: 2.7, porePressureGrad: 1.07, collapseGrad: 1.13, fracGrad: 1.64,
      pattern: 'shale', color: '#5b514a', baseGamma: 75 }),
  ],
};
