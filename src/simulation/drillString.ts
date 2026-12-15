import type { BhaType } from '../types/drilling';

export interface StringSection {
  name: string;
  length: number;
  bodyDiameter: number;
  contactDiameter: number;
  massPerMeter: number;
}

// SI geometry, kg/m. Adjusted masses include connections; contact diameters
// describe tool joints/upsets, not a fictitious full-length solid cylinder.
// References and explicitly estimated quantities: docs/RESISTANCE_MODEL.md.
export const STRING_DATA = {
  holeDiameter: 0.2207,
  steelDensity: 7850,
  casingShoeMd: 100,
  motorLength: 9.2,
  motorMass: 1588,
  motorMaxTorque: 23.184, // kN m, BICO BEAST 7/8 6.0
  rssLength: 4.1, // PowerDrive X6 675 envelope
  rssMass: 600, // game estimate, not an SLB published assembled-tool mass
  hwdpLength: 30 * 9.4488,
  hwdpMassPerMeter: 75,
  drillPipeMassPerMeter: 35.3,
} as const;

export const DRILL_PIPE: Readonly<StringSection> = {
  name: 'БТ 127 × 9.2, NC50', length: Infinity,
  bodyDiameter: 0.127, contactDiameter: 0.1683,
  massPerMeter: STRING_DATA.drillPipeMassPerMeter,
};

const bit: StringSection = {
  name: 'Долото 220.7', length: 0.3,
  bodyDiameter: 0.2207, contactDiameter: 0.2207, massPerMeter: 40 / 0.3,
};
const mwd: StringSection = {
  name: 'Немагнитный корпус телеметрической системы (MWD) + ГК', length: 9.45,
  bodyDiameter: 0.1778, contactDiameter: 0.1778, massPerMeter: 1600 / 9.45,
};
const upperStabilizer: StringSection = {
  name: 'Верхний стабилизатор', length: 1.2,
  bodyDiameter: 0.1778, contactDiameter: 0.21435, massPerMeter: 170 / 1.2,
};
const hwdp: StringSection = {
  name: 'Толстостенные бурильные трубы (ТБТ) 127, 30 труб', length: STRING_DATA.hwdpLength,
  bodyDiameter: 0.127, contactDiameter: 0.1683,
  massPerMeter: STRING_DATA.hwdpMassPerMeter,
};

// Integrated stabilizer bands partition a motor/RSS body; they do not add its
// mass a second time. Section coordinates start at the bit and go uphole.
function tool(name: string, length: number, mass: number, od: number, bandStart: number): StringSection[] {
  const massPerMeter = mass / length;
  return [
    { name, length: bandStart, bodyDiameter: od, contactDiameter: od, massPerMeter },
    { name: `${name}: нижний стабилизатор`, length: 0.3,
      bodyDiameter: od, contactDiameter: 0.217525, massPerMeter },
    { name, length: length - bandStart - 0.3,
      bodyDiameter: od, contactDiameter: od, massPerMeter },
  ];
}

export const BHA_SECTIONS: Readonly<Record<BhaType, readonly StringSection[]>> = {
  MOTOR: [bit, ...tool('ВЗД 177.8, 7/8', 9.2, 1588, 0.1778, 0.465), upperStabilizer, mwd, hwdp],
  RSS: [bit, ...tool('РУС 171.5', 4.1, 600, 0.1715, 3.5), mwd, upperStabilizer, hwdp],
};

export function getStringSection(offsetFromBit: number, bha: BhaType): Readonly<StringSection> {
  for (const section of BHA_SECTIONS[bha]) {
    if (offsetFromBit < section.length) return section;
    offsetFromBit -= section.length;
  }
  return DRILL_PIPE;
}
