import type { Layer, LocationScenario } from '../../types/drilling.ts';

function interval(id: string, name: string, topDepth: number, bottomDepth: number,
  collapseGrad: number, lossOnsetGrad: number): Layer {
  const porePressureGrad = Math.min(1.60, collapseGrad - .10);
  const fracGrad = lossOnsetGrad + .06;
  return {
    id, name, topDepth, bottomDepth, collapseGrad, lossOnsetGrad, fracGrad, porePressureGrad,
    description: 'Условный интервал учебной скважины.', hardness: 1.8, baseGamma: 60, pattern: 'sand', color: '#988166',
    pressurePrognosis: { porePressureGrad, fracGrad, poreUncertainty: 0, fracUncertainty: 0, confidence: 'HIGH' },
    optimalParams: { optimalWob: [9, 14], optimalRpm: [85, 105], optimalFlow: [20, 30],
      cavingSensitivity: 25, preferredBit: 'PDC_STANDARD', specialRiskText: 'Учитывайте открытые интервалы выше забоя.' },
  };
}

export const CASING_TRAINING: LocationScenario = {
  id: 'casing-training', name: 'Учебная скважина · крепление', basin: 'Условный разрез',
  description: 'Начните с 950 м, выберите глубину промежуточного башмака и добурите вертикальную скважину до 1250 м.',
  targetHorizon: 'Вертикальная проходка до 1250 м', targetDepthTVD: 1250, kickoffDepthTVD: 1250,
  targetHorizontalMD: 0, targetWindowTVD: [1250, 1250], reservoirWaveAmplitude: 0, reservoirWaveFrequency: 0,
  budget: 2_000_000, dayRate: 180_000,
  initialEquipment: { topDrive: true, rss: false, lwd: false, bariteInventoryKg: 60_000 },
  hydraulics: {
    startingDepth: 950, verticalTarget: 1250, initialDensity: 1.40, initialFlow: 25,
    activeM3: 22, returnM3: 12, reserveM3: 35,
    surfaceCasing: { outsideM: .4064, insideM: .375, driftM: .365, nextBitM: .3111, costPerMeter: 0, shoeIntegrityDensity: 1.63 },
    casing: [{ outsideM: .2445, insideM: .227, driftM: .223, nextBitM: .2207, costPerMeter: 165, shoeIntegrityDensity: 1.96 }],
  },
  geologyNote: 'Учебные, фиксированные условия. Проект показывает пластовое давление и гидроразрыв. Местные пороги начала потерь и устойчивости проявляются по наблюдениям.',
  layers: [
    interval('surface', 'Верхние отложения', 0, 100, 1.10, 1.65),
    interval('weak', 'Верхний песчаник', 100, 900, 1.20, 1.57),
    interval('sand', 'Песчано-глинистая толща', 900, 1000, 1.30, 1.69),
    interval('transition', 'Алевролиты', 1000, 1100, 1.34, 1.80),
    interval('shale', 'Верхняя пачка глин', 1100, 1150, 1.38, 1.86),
    interval('lower-shale', 'Нижняя пачка глин', 1150, 1200, 1.38, 1.90),
    { ...interval('target', 'Плотные глины и водонасыщенные прослои', 1200, 1300, 1.76, 1.95), fluidType: 'water' },
  ],
};

export const GAS_TRAINING: LocationScenario = {
  ...CASING_TRAINING,
  id: 'gas-training',
  name: 'Учебная скважина · газовый приток',
  description: 'Выберите глубину крепления и добурите до 1250 м. Нижний интервал содержит газ.',
  layers: CASING_TRAINING.layers.map(layer => layer.id === 'target'
    ? { ...layer, name: 'Плотные глины и газонасыщенные прослои', fluidType: 'gas' } : layer),
};
