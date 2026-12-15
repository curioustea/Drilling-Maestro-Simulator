import type { LocationScenario, ProjectOptions, ReservoirBounds, WellTargetSpec } from '../types/drilling.ts';

export function nextRandom(state: number) {
  return (Math.imul(state, 1664525) + 1013904223) >>> 0;
}

/** All project randomness is derived from one seed, independently of UI and telemetry. */
export function generateWellProject(
  scenario: LocationScenario, seed: number, options: ProjectOptions | undefined,
  boundsAt: (east: number) => ReservoirBounds,
): WellTargetSpec {
  let state = seed ^ 0xa341316c;
  const random = () => { state = nextRandom(state); return state / 0x100000000; };
  const fraction = options?.targetFraction ?? random();
  const purpose = options?.purpose ?? 'DEVELOPMENT';
  const profile = purpose === 'EXPLORATION' ? 'S_SHAPE' : options?.profile ?? (fraction < .4 ? 'TURN_BACK' : 'J_SHAPE');
  const targetEast = Math.round(profile === 'S_SHAPE' ? 160 + fraction * 200
    : options?.targetFraction !== undefined ? 50 + fraction * 470
    : profile === 'TURN_BACK' ? (fraction<.25?-100+fraction*200:50+(fraction-.25)/.75*170) : 240 + fraction * 280);
  const bounds = boundsAt(targetEast);
  const angle = 76 + Math.round(random() * 10);
  const radius = 10 / ((scenario.initialEquipment.rss ? 3.6 : 2.775) * Math.PI / 180);
  const targetTVD = Number((scenario.layers.some(l=>l.isReservoir)?bounds.top:scenario.targetDepthTVD).toFixed(1));
  const beta = profile === 'TURN_BACK' ? Math.PI / 6 : 0;
  const entry = 87 * Math.PI / 180;
  const curveEast = radius * (2 * Math.cos(beta) - 1 - Math.cos(entry));
  const westHold = beta ? Math.max(100, (curveEast - targetEast) / Math.sin(beta)) : 0;
  const eastHold = Math.max(0, (targetEast - curveEast + westHold * Math.sin(beta)) / Math.sin(Math.PI / 3));
  const neededTVD = radius * (2 * Math.sin(beta) + Math.sin(entry)) + westHold * Math.cos(beta) + eastHold * .5;
  const maxKop = targetTVD - neededTVD - 35;
  const kopDepthTVD = Math.floor(Math.max(150, Math.min(profile === 'TURN_BACK' ? 260 + random() * 150 : 680 + random() * 160, maxKop)));
  if (maxKop < 150) throw new Error('Не удалось подобрать выполнимый проект для этой компоновки');
  const target: WellTargetSpec = {
    purpose, seed, targetEast, targetTVD, targetDiameter: [40,50,60][Math.floor(random()*3)],
    minLandingInclination: purpose === 'EXPLORATION' ? 0 : angle,
    targetHorizontalMD: scenario.targetHorizontalMD, kopDepthTVD,
    wellNumber: `№ ${100 + Math.floor(random()*899)}-${purpose === 'EXPLORATION' ? 'Р' : 'Г'}`,
    profileType: profile, recommendedWestOffset: Math.round(westHold * Math.sin(beta)),
  };
  if (purpose === 'EXPLORATION') {
    const build = Math.PI / 4;
    const holdMD = (targetEast - 2 * radius * (1 - Math.cos(build))) / Math.sin(build);
    const dropTVD = targetTVD - 40;
    const kickoffTVD = dropTVD - 2 * radius * Math.sin(build) - holdMD * Math.cos(build);
    if (holdMD < 0 || kickoffTVD < 200) throw new Error('S-профиль не помещается до целевого интервала');
    target.kopDepthTVD = Math.floor(kickoffTVD - 40);
    target.route = { kickoffTVD, buildAngle:45, holdMD, dropTVD, radius };
    target.coreProgram = { topTVD: targetTVD + 1, bottomTVD: Math.min(bounds.bottom - 1, targetTVD + 13), maxInclination:5, verticalApproach:30 };
  }
  return target;
}
