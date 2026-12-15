import type { Layer, LocationScenario } from '../types/drilling.ts';
import { realizePressureProfile } from './pressureProfile.ts';

export const PRESSURE_CONFIDENCE_LABELS = { HIGH: 'Высокая', MEDIUM: 'Средняя', LOW: 'Низкая' } as const;

/** Generate one correlated geological realization; never alter the published project. */
export function realizeGeology(project: LocationScenario, seed: number): LocationScenario {
  if (!project.pressureProfile && !project.layers.some(layer => layer.pressurePrognosis)) return project;
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000 * 2 - 1;
  };
  const poreBias = random() * .6;
  const fracBias = random() * .6;
  const layers = project.layers.map(layer => {
      const forecast = layer.pressurePrognosis;
      if (!forecast) return { ...layer };
      const uncertain = layer.uncertainInterbed;
      const variant = uncertain ? ((random() + 1) / 2 < uncertain.hazardousProbability ? uncertain.hazardous : uncertain.normal) : undefined;
      const porePressureGrad = (variant?.porePressureGrad ?? forecast.porePressureGrad) + (uncertain?.pressureSpread ?? forecast.poreUncertainty) * (poreBias + random() * .4);
      const fracGrad = (variant?.fracGrad ?? forecast.fracGrad) + (uncertain ? .025 : forecast.fracUncertainty) * (fracBias + random() * .4);
      const threshold = variant?.lossOnsetGrad ?? layer.lossOnsetGrad;
      const lossOnsetGrad = threshold === undefined ? undefined
        : Math.max(porePressureGrad + .08, Math.min(fracGrad - .02, threshold + (forecast.fracUncertainty > 0 ? fracBias * .01 : 0)));
      return { ...layer, ...variant, pressurePrognosis: { ...forecast }, porePressureGrad, fracGrad, lossOnsetGrad };
    });
  // A project envelope stays public; the actual thin bed and adjacent salt contacts
  // are sampled once and remain a continuous, immutable geological realization.
  layers.forEach((layer, index) => {
    const u = layer.uncertainInterbed;
    if (!u) return;
    const top = u.topRange[0] + (random() + 1) / 2 * (u.topRange[1] - u.topRange[0]);
    const thickness = u.thicknessRange[0] + (random() + 1) / 2 * (u.thicknessRange[1] - u.thicknessRange[0]);
    layer.topDepth = top;
    layer.bottomDepth = top + thickness;
    if (index > 0) layers[index - 1].bottomDepth = top;
    if (index + 1 < layers.length) layers[index + 1].topDepth = top + thickness;
  });
  let reef = project.reef;
  if (reef) {
    const areaKm2 = reef.areaRangeKm2[0] + (random() + 1) / 2 * (reef.areaRangeKm2[1] - reef.areaRangeKm2[0]);
    const grossThickness = reef.grossThicknessRange[0] + (random() + 1) / 2 * (reef.grossThicknessRange[1] - reef.grossThicknessRange[0]);
    reef = { ...reef, areaKm2, widthMeters: Math.sqrt(4 * areaKm2 / Math.PI) * 1000, grossThickness };
  }
  const pressureProfile = project.pressureProfile ? realizePressureProfile(project.pressureProfile, random(), random()) : undefined;
  return { ...project, layers, ...(reef ? { reef } : {}), ...(pressureProfile ? { pressureProfile } : {}) };
}

export function getLayerFlowResponse(layer: Layer, east: number) {
  const response = layer.flowResponse;
  return response ? Math.max(.25, response.base + response.amplitude * Math.sin(east / response.wavelengthMeters * 2 * Math.PI)) : 1;
}

/** Only project values belong in operational guidance, even for an actual layer. */
export function getProjectPressure(layer: Layer) {
  const forecast = layer.pressurePrognosis;
  return forecast ? { lower: forecast.porePressureGrad, upper: forecast.fracGrad } : undefined;
}
