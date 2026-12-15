import type { Layer, PressureProfile, PressureProfilePoint, PressurePrognosis } from '../types/drilling.ts';

/** Piecewise linear absolute pressure avoids a spurious falling gas-column pressure. */
export function samplePressureProfile(profile: PressureProfile, depth: number) {
  const points = profile.points;
  const d = Math.max(0, depth);
  const index = points.findIndex(point => point.depthTVD >= d);
  const b = points[index < 0 ? points.length - 1 : index];
  const a = points[Math.max(0, (index < 0 ? points.length - 1 : index) - 1)];
  const t = b.depthTVD === a.depthTVD ? 0 : Math.min(1, Math.max(0, (d-a.depthTVD)/(b.depthTVD-a.depthTVD)));
  const mix = (key: Exclude<keyof PressureProfilePoint, 'confidence'>) => a[key] + (b[key]-a[key])*t;
  const pressure = mix('porePressureMpa');
  const first = points.find(point => point.depthTVD > 0)!;
  // Outside the supplied range keep the endpoint equivalent gradient.
  const porePressureGrad = d > 0 && d <= b.depthTVD ? pressure / (.00981*d)
    : (d === 0 ? first.porePressureMpa/(.00981*first.depthTVD) : b.porePressureMpa/(.00981*b.depthTVD));
  const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  const confidence = t === 0 ? a.confidence : t === 1 ? b.confidence
    : rank[a.confidence] > rank[b.confidence] ? a.confidence : b.confidence;
  const poreUncertainty = d > 0 && d <= b.depthTVD
    ? (a.poreUncertainty*a.depthTVD + (b.poreUncertainty*b.depthTVD-a.poreUncertainty*a.depthTVD)*t)/d
    : (d === 0 ? first.poreUncertainty : b.poreUncertainty);
  return { porePressureGrad, fracGrad: mix('fracGrad'), collapseGrad: mix('collapseGrad'),
    lossOnsetGrad: mix('lossOnsetGrad'), poreUncertainty,
    fracUncertainty: mix('fracUncertainty'), confidence };
}

export function realizePressureProfile(profile: PressureProfile, poreBias: number, fracBias: number): PressureProfile {
  return { points: profile.points.map(point => {
    const porePressureMpa = point.porePressureMpa + poreBias*point.poreUncertainty*.00981*point.depthTVD;
    const fracGrad = point.fracGrad + fracBias*point.fracUncertainty;
    const pore = point.depthTVD ? porePressureMpa/(.00981*point.depthTVD) : 1;
    return { ...point, porePressureMpa, fracGrad,
      lossOnsetGrad: Math.max(pore+.08, Math.min(fracGrad-.02, point.lossOnsetGrad + fracBias*.01)) };
  }) };
}

/** Static layer labels use the same public curve as the runtime and briefing. */
export function profileLayers(profile: PressureProfile, data: (Pick<Layer, 'id'|'name'|'topDepth'|'bottomDepth'|'pattern'> & Partial<Layer>)[]): Layer[] {
  return data.map(layer => {
    const p = samplePressureProfile(profile, (layer.topDepth+layer.bottomDepth)/2);
    const pressurePrognosis: PressurePrognosis = { ...p };
    return {
      description: 'Укрупнённый игровой разрез. Давления меняются непрерывно с TVD; сверяйте проект с показаниями.',
      hardness: 2.5, baseGamma: 85, color: '#64748b',
      optimalParams: { optimalWob: [12,16], optimalRpm: [85,105], optimalFlow: [34,40],
        preferredBit: 'PDC_STANDARD', cavingSensitivity: 25,
        specialRiskText: 'Повышайте плотность до прогнозного роста давления. Следите за возвратом, ёмкостями, газом и состоянием стенок.' },
      ...p, ...layer, pressurePrognosis,
    };
  });
}
