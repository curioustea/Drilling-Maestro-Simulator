import type { Layer, ReefGeometry, ReservoirSection } from '../types/drilling.ts';

/** Shared contact geometry for the model column and its visual representation. */
export function getLayerBounds(layer: Layer, target: Layer | undefined, targetBounds: ReservoirSection, reef?: ReefGeometry) {
  if (target && layer.id === target.id) return targetBounds;
  if (reef && target && targetBounds.grossBottom !== undefined) {
    if (reef.memberLayerIds.includes(layer.id)) {
      const nominalRemainder = reef.nominalBaseTVD - target.bottomDepth;
      const remainder = targetBounds.grossBottom - targetBounds.bottom;
      return {
        top: targetBounds.bottom + (layer.topDepth - target.bottomDepth) / nominalRemainder * remainder,
        bottom: targetBounds.bottom + (layer.bottomDepth - target.bottomDepth) / nominalRemainder * remainder,
      };
    }
    if (layer.topDepth === reef.nominalBaseTVD) return { top: targetBounds.grossBottom, bottom: layer.bottomDepth };
  }
  return {
    top: target?.pressurePrognosis && layer.topDepth === target.bottomDepth ? targetBounds.bottom : layer.topDepth,
    bottom: target?.pressurePrognosis && layer.bottomDepth === target.topDepth ? targetBounds.top : layer.bottomDepth,
  };
}
