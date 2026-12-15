import type { TrajectoryPoint } from '../../types/drilling.ts';

export interface ScreenPoint { x: number; y: number }
export interface SpinePoint extends ScreenPoint { angle: number }
export interface BhaSpine {
  length: number;
  at: (distanceBehindBit: number) => SpinePoint;
}

/** Screen arc length follows the same surveyed polyline as the borehole, even in anisotropic views. */
export function createBhaSpine(
  trajectory: readonly TrajectoryPoint[], current: TrajectoryPoint,
  project: (point: Pick<TrajectoryPoint, 'east' | 'tvd'>) => ScreenPoint,
  tipAngle: number, maximumLength: number,
): BhaSpine {
  const nodes: (ScreenPoint & { distance: number })[] = [{ ...project(current), distance: 0 }];
  const append = (point: ScreenPoint) => {
    const last = nodes[nodes.length - 1];
    const distance = Math.hypot(point.x - last.x, point.y - last.y);
    if (distance > 1e-6) nodes.push({ ...point, distance: last.distance + distance });
  };
  for (let i = trajectory.length - 1; i >= 0 && nodes[nodes.length - 1].distance < maximumLength; i--)
    append(project(trajectory[i]));
  // The initial survey starts at the surface-casing shoe, below the wellhead.
  if (nodes[nodes.length - 1].distance < maximumLength && trajectory[0]?.md === 100)
    append(project({ east: 0, tvd: 0 }));
  const length = Math.min(maximumLength, nodes[nodes.length - 1].distance);
  return {
    length,
    at(distanceBehindBit) {
      if (nodes.length === 1) return { ...nodes[0], angle: tipAngle };
      const distance = Math.max(0, Math.min(length, distanceBehindBit));
      let low = 1, high = nodes.length - 1;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (nodes[mid].distance < distance) low = mid + 1; else high = mid;
      }
      const near = nodes[low - 1], far = nodes[low];
      const t = (distance - near.distance) / (far.distance - near.distance);
      return { x: near.x + (far.x - near.x) * t, y: near.y + (far.y - near.y) * t,
        angle: Math.atan2(near.y - far.y, near.x - far.x) };
    },
  };
}
