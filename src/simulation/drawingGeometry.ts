import type { TrajectoryPoint } from '../types/drilling';

export function signedInclination(point: Pick<TrajectoryPoint, 'inclination' | 'signedInclination' | 'sector' | 'azimuth'>) {
  if (Number.isFinite(point.signedInclination)) return point.signedInclination!;
  return (point.sector === 'WEST' || point.azimuth === 270 ? -1 : 1) * Math.abs(point.inclination);
}

/** Local +X points toward the bit; screen +Y is TVD downwards. */
export function screenBitRotation(point: TrajectoryPoint, zoomX = 1, zoomY = 1) {
  const angle = signedInclination(point) * Math.PI / 180;
  return Math.atan2(Math.cos(angle) * zoomY, Math.sin(angle) * zoomX);
}
