import { ResistancePath } from '../src/simulation/resistanceModel.ts';
import type { ResistanceStation } from '../src/simulation/resistanceModel.ts';

export function jProfile(horizontal = 300, inclination = 90, mirror = 1) {
  const stations: ResistanceStation[] = [{ md: 0, angle: 0 }, { md: 1000, angle: 0 }];
  const curve = inclination / 0.2775;
  for (let length = 5; length < curve; length += 5) stations.push({ md: 1000 + length, angle: mirror * length * 0.2775 });
  stations.push({ md: 1000 + curve, angle: mirror * inclination });
  if (horizontal > 0) stations.push({ md: 1000 + curve + horizontal, angle: mirror * inclination });
  const path = new ResistancePath();
  path.reset(stations);
  return path;
}
