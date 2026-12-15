import type { LocationScenario, ReefGeometry, ReservoirSection } from '../types/drilling.ts';

export function getReefExtent(reef: ReefGeometry) {
  return { left: reef.centerEast - reef.widthMeters / 2, right: reef.centerEast + reef.widthMeters / 2 };
}

export function getReefFactor(reef: ReefGeometry, east: number) {
  const halfWidth = reef.widthMeters / 2;
  const distance = Math.abs(east - reef.centerEast);
  if (distance >= halfWidth) return 0;
  const flank = reef.widthMeters * reef.flankFraction;
  if (distance <= halfWidth - flank) return 1;
  const fraction = (halfWidth - distance) / flank;
  return .5 - .5 * Math.cos(Math.PI * fraction);
}

/** Fixed reef section shared by physics and all cameras; outside it the reef-bearing sequence is non-pay. */
export function getReservoirSection(scenario: LocationScenario, east: number): ReservoirSection {
  const target = scenario.layers.find(layer => layer.isReservoir);
  if (!target) return { top: 0, bottom: 0, exists: false };
  const wave = scenario.reservoirWaveAmplitude * (Math.sin(east * scenario.reservoirWaveFrequency)
    + .35 * Math.cos(east * scenario.reservoirWaveFrequency * 2.2));
  const payThickness = Math.max(1, target.bottomDepth - target.topDepth
    + (scenario.reservoirThicknessAmplitude ?? 0) * Math.sin(east * (scenario.reservoirThicknessFrequency ?? scenario.reservoirWaveFrequency) + .7));
  const reef = scenario.reef;
  if (!reef) return { top: target.topDepth + wave, bottom: target.topDepth + wave + payThickness, exists: true };
  const factor = getReefFactor(reef, east);
  const grossThickness = reef.interReefThickness + (reef.grossThickness - reef.interReefThickness) * factor;
  const grossBottom = target.topDepth + reef.grossThickness + wave * factor;
  const grossTop = grossBottom - grossThickness;
  return { top: grossTop, bottom: grossTop + payThickness * factor, exists: factor > 0, grossTop, grossBottom };
}
