/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type SteeringMode = 'ROTARY' | 'SLIDE' | 'RSS';
export type BhaType = 'MOTOR' | 'RSS';
export type ResistanceState = 'NONE' | 'AXIAL_STALL' | 'ROTARY_STALL' | 'MOTOR_STALL' | 'WEIGHT_LIMIT';

export interface TripOptions {
  bha: BhaType;
  bentSubAngle: number;
  replaceBit: boolean;
  coreBarrel?: boolean;
}

export type WellPurpose = 'DEVELOPMENT' | 'EXPLORATION';
export type WellProfile = 'J_SHAPE' | 'TURN_BACK' | 'S_SHAPE';
export interface ProjectOptions { purpose: WellPurpose; profile: WellProfile; targetFraction?: number }
export interface CoreProgram { topTVD: number; bottomTVD: number; maxInclination: number; verticalApproach: number }
export interface CoreRun {
  fromTVD: number; toTVD: number; drilled: number; covered: number;
  recovered: number; quality: number; jammed: boolean;
}
export interface CoreState {
  phase: 'IDLE' | 'DRILLING' | 'FULL' | 'JAMMED'; capacity: 1 | 3 | 6;
  needsAttention: boolean; notice: string; approachMeters: number;
  covered: number; recovered: number; runs: CoreRun[]; run: CoreRun | null;
}

export type IncidentType = 'NONE' | 'KICK' | 'STICKING' | 'CAVING' | 'MUD_LOSS' | 'BIT_BURNOUT' | 'PIPE_BREAK';

export type TimeWarp = 0 | 1 | 10 | 100 | 500 | 1000 | 5000;

export interface RockOptimalParameters {
  optimalWob: [number, number];   // Рекомендуемая осевая нагрузка [мин, макс], тонн
  optimalRpm: [number, number];   // Рекомендуемые обороты ротора [мин, макс], об/мин
  optimalFlow: [number, number];  // Рекомендуемый расход [мин, макс], л/с
  preferredBit: 'ROLLER_CONE' | 'PDC_STANDARD' | 'PDC_PREMIUM';
  cavingSensitivity: number;      // Чувствительность к недогрузу плотности (обвалообразование)
  specialRiskText: string;        // Описание технологического риска породы
}

export interface PressurePrognosis {
  porePressureGrad: number;  // Проектный эквивалент давления, г/см³
  fracGrad: number;
  poreUncertainty: number;   // Максимальное отклонение фактического значения, ± г/см³
  fracUncertainty: number;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
}

/** Absolute pressure is interpolated in TVD, including within lithological beds. */
export interface PressureProfilePoint extends Omit<PressurePrognosis, 'porePressureGrad'> {
  depthTVD: number;
  porePressureMpa: number;
  collapseGrad: number;
  lossOnsetGrad: number;
}

export interface PressureProfile { points: PressureProfilePoint[] }

export interface Layer {
  id: string;
  name: string;
  description: string;
  topDepth: number;          // TVD м
  bottomDepth: number;       // TVD м
  hardness: number;          // 1 (мягкий) - 5 (очень крепкий)
  porePressureGrad: number;  // г/см³ эквивалент пластового давления (1.00 - 1.80)
  collapseGrad: number;      // г/см³ градиент устойчивости (ниже него начинаются осыпи и обвалы)
  fracGrad: number;          // г/см³ эквивалент давления гидроразрыва
  lossOnsetGrad?: number;    // Начало потерь в существующие проводящие пути; может быть ниже fracGrad
  pressurePrognosis?: PressurePrognosis;
  // Dimensionless game response of connected pores/fractures, not measured permeability.
  flowResponse?: { base: number; amplitude: number; wavelengthMeters: number };
  uncertainInterbed?: {
    topRange: [number, number];
    thicknessRange: [number, number];
    hazardousProbability: number;
    pressureSpread: number;
    normal: InterbedVariant;
    hazardous: InterbedVariant;
  };
  baseGamma: number;         // API (20-130)
  color: string;
  pattern: 'clay' | 'sand' | 'carbonate' | 'shale' | 'oil' | 'gas' | 'water';
  isReservoir?: boolean;
  fluidType?: 'oil' | 'gas' | 'water' | 'none';
  optimalParams: RockOptimalParameters;
}

export interface InterbedVariant {
  porePressureGrad: number;
  collapseGrad: number;
  fracGrad: number;
  lossOnsetGrad: number;
  flowResponse: { base: number; amplitude: number; wavelengthMeters: number };
}

export interface TrajectoryPoint {
  md: number;          // Измеренная глубина, м
  tvd: number;         // Истинная вертикальная глубина, м
  east: number;        // Смещение по горизонтали, м (положительное = восток, отрицательное = запад)
  inclination: number; // Зенитный угол, градусы (всегда >= 0: 0 = вертикаль, 90 = горизонталь, до 110 восстающий)
  signedInclination?: number; // Знаковый зенитный угол (+ восток, - запад)
  sector?: 'EAST' | 'WEST' | 'VERTICAL'; // Сектор направления
  azimuth: number;     // Азимут, градусы
  dogleg: number;      // Интенсивность искривления, град / 10 м
  gamma: number;       // API каротажа
  lithology: string;   // Название пласта
  inPayZone: boolean;  // В продуктивном пласте?
}

export interface WellTargetSpec {
  purpose?: WellPurpose;
  seed?: number;
  coreProgram?: CoreProgram;
  route?: { kickoffTVD: number; buildAngle: number; holdMD: number; dropTVD: number; radius: number };
  targetEast: number;             // Координата X мишени, м
  targetTVD: number;              // Координата Y (TVD) мишени, м
  targetDiameter: number;         // Диаметр допуска мишени (40-50м)
  minLandingInclination: number;  // Минимальный угол входа в пласт (не менее 70°, напр. 78-86°)
  targetHorizontalMD: number;     // Проектная длина ствола в пласте (250-400м)
  kopDepthTVD: number;            // Точка начала набора кривизны (KOP, не выше 700м)
  wellNumber: string;             // Номер скважины
  profileType?: WellProfile;
  recommendedWestOffset?: number; // Рекомендуемый отход на запад (если TURN_BACK)
}

export interface LocationScenario {
  id: string;
  name: string;
  basin: string;
  description: string;
  targetHorizon: string;
  targetDepthTVD: number;         // м
  kickoffDepthTVD: number;        // базовая точка KOP, м
  targetHorizontalMD: number;     // базовая длина в пласте, м
  targetWindowTVD: [number, number]; // [кровля, подошва пласта]
  budget: number;                 // $
  dayRate: number;                // $ / сутки
  layers: Layer[];
  pressureProfile?: PressureProfile;
  hydraulics?: WellHydraulicsProgram;
  reservoirWaveAmplitude: number; // волнистость пласта для геонавигации
  reservoirWaveFrequency: number;
  reservoirThicknessAmplitude?: number; // Изменение толщины целевого прослоя по горизонтали
  reservoirThicknessFrequency?: number;
  reef?: ReefGeometry;
  reservoirBaseLabel?: string; // Если подошва целевого коридора не является ВНК
  difficulty?: { level: 1 | 2 | 3 | 4 | 5; label: string; reason: string };
  geologyNote?: string;
  geologySources?: { title: string; url: string }[];
  initialEquipment: {
    topDrive: boolean;
    lwd: boolean;
    rss: boolean;
    bariteInventoryKg?: number;
  };
}

export interface CasingSize {
  outsideM: number;
  insideM: number;
  driftM: number;
  nextBitM: number;
  costPerMeter: number;
  shoeIntegrityDensity?: number;
}

export interface WellHydraulicsProgram {
  startingDepth: number;
  verticalTarget?: number;
  initialDensity: number;
  initialFlow: number;
  activeM3: number;
  returnM3: number;
  reserveM3: number;
  surfaceCasing: CasingSize;
  casing: CasingSize[];
}

export interface ReefGeometry {
  areaRangeKm2: [number, number];
  areaKm2: number;
  widthMeters: number; // Equivalent-circle diameter used as a model 2D section.
  centerEast: number;
  flankFraction: number;
  grossThicknessRange: [number, number];
  grossThickness: number;
  interReefThickness: number;
  nominalBaseTVD: number;
  memberLayerIds: string[];
  interReefLayer: Layer;
}

export interface ReservoirSection {
  top: number;
  bottom: number;
  exists?: boolean;
  grossTop?: number;
  grossBottom?: number;
}

export interface ReservoirBounds extends ReservoirSection {
  isWithin: boolean;
}

export interface EquipmentState {
  coreBarrel?: boolean;
  topDrive: boolean;       // Верхний привод (снижает риск прихватов, повышает ROP)
  lwd: boolean;            // Система LWD (дает график гамма-каротажа в реальном времени)
  rss: boolean;            // Роторная управляемая система (РУС)
  installedBha: BhaType;    // Установленная компоновка; наличие РУС в магазине не означает монтаж
  bitType: 'ROLLER_CONE' | 'PDC_STANDARD' | 'PDC_PREMIUM';
  mudSystem: 'WATER_BASED' | 'POLYMER' | 'OIL_BASED';
  bariteInventoryKg: number;
}

export interface DrillingControls {
  wob: number;             // Осевая нагрузка на устье, тонн (0 - 30)
  rpm: number;             // Частота вращения, об/мин (0 - 160)
  flowRate: number;        // Расход насоса, л/с (0 - 55)
  mudDensity: number;      // Плотность раствора, г/см³ (1.00 - 1.80)
  steeringMode: SteeringMode; // РОТОР, СЛАЙД, РУС
  deflectorDirection: 'NONE' | 'LEFT_WEST' | 'RIGHT_EAST'; // Направление отклонителя: Нейтраль (вертикаль), Влево (Запад), Вправо (Восток)
  toolfaceAngle: number;   // 0 = Набор угла (Build), 180 = Сброс угла (Drop) в 2D
  bentSubAngle: number;    // Угол перекоса забойного двигателя, градусы (1.0 - 2.5)
  rssTargetInc: number;    // Целевой угол для РУС, градусы (0 - 110)
  pumpsRunning: boolean;   // Буровые насосы вкл/выкл
  rotaryRunning: boolean;  // Вращение ротора/СВП вкл/выкл
}

export interface DrillingTelemetry {
  rop: number;             // Механическая скорость проходки, м/ч
  spp: number;             // Давление стояка, МПа
  torque: number;          // Крутящий момент, кН·м
  hookLoad: number;        // Вес на крюке, т
  effectiveDownholeWob: number; // Фактическая нагрузка, тс: вес, плавучесть и трение по всему стволу
  bitWear: number;         // Износ долота, % (0 - 100)
  bitTemp: number;         // Температура долота, °C
  pitVolumeDelta: number;  // Изменение объема емкостей, м³ (+ приток, - поглощение)
  flowOutPercent: number;  // Расход на выходе из затруба, % (норма 100%, >110% приток, <90% поглощение)
  gasUnits: number;        // Газопоказания, %
  gammaRay: number;        // Текущий ГК, API
  annularVelocity: number; // Скорость в затрубе, м/с
  holeCleaningEfficiency: number; // Качество очистки ствола, % (0 - 100)
  cavingSeverity: number;  // Интенсивность осыпей и обвалов, % (0 - 100)
  mudLossRate: number;     // Скорость поглощения раствора, м³/ч
  vibration: 'NORMAL' | 'ELEVATED' | 'CRITICAL';
  vibrationScore: number;  // 0 - 100
  differentialPressure: number; // МПа (P_hyd - P_pore)
  isCompleted: boolean;    // Скважина пробурена на проектную длину
  endedEarly: boolean;
  resistanceState: ResistanceState;
  axialDrag: number;       // Расчётное осевое сопротивление, тс
  wallTorque: number;      // Момент трения колонны о стенки, кН·м
  bitTorqueRequired: number;
  availableBitTorque: number;
  motorStalled: boolean;
  resistanceSegmentCount: number;
  rigCapacityExceeded?: boolean; // Превышен лимит 6000м по грузоподъемности
  rigCapacityMessage?: string;   // Текст блокировки
  sector?: 'EAST' | 'WEST' | 'VERTICAL'; // Текущий сектор скважины
  signedInclination?: number;    // Знаковый угол (- запад, + восток)
  wallFrictionDrag: number;      // Недопередача заданной нагрузки (трение + нехватка осевого веса), %
  maxTorqueLimit: number;        // Допустимый крутящий момент ротора/СВП, кН·м
  torqueOverload: boolean;       // Превышен допустимый крутящий момент ротора
  isPipeBuckling: boolean;       // Изгиб бурильной колонны при нагрузке > 25 т
  fatigueRevolutions: number;    // Накоплено оборотов ротора в режиме изгиба
  fatigueRevolutionsLimit: number; // Порог усталостного слома (5000 об.)
  tortuosityIndex: number;       // Суммарное абсолютное изменение угла, ° (без добавки за перегибы)
}

export interface ComplicationStatus {
  active: IncidentType;
  severity: number;        // 0 - 100%
  description: string;
  timeRemaining: number;   // секунд до аварийного останова
  bopClosed: boolean;      // Превентор закрыт
  stuckReliefAction: 'NONE' | 'WORKING_STRING' | 'PILL_SPOTTED';
}

export interface Financials {
  budget: number;
  totalCost: number;
  rigTimeHours: number;
  meterCost: number;
  materialsCost: number;
  tripCosts: number;
  incidentsCost: number;
  payZoneLength: number;   // Длина ствола в продуктивном пласте, м
  netToGross: number;      // Доля полезного ствола, %
  isBudgetFrozen: boolean; // Заморозка затрат при завершении скважины
}

export type ViewMode = 'OVERVIEW' | 'APPROACH_ZOOM' | 'GEOSTEERING';

export interface FirstEntryRecord {
  directionHit?: boolean;
  isRecorded: boolean;
  md: number;
  tvd: number;
  east: number;
  inclination: number;
  distanceToTargetCenter: number;
  deviationFromCircle: number; // 0 если в круге, иначе метры отклонения от границы допуска
  targetHit: boolean;          // Попадание в круг допуска
  landingAngleHit: boolean;    // Угол входа >= 70°
}

export interface SafetyScoreBreakdown {
  budgetScore: number;     // 0 - 10
  kickScore: number;       // 0 - 5
  stickingScore: number;   // 0 - 5
  cavingLossScore: number; // 0 - 5
  totalSafetyScore: number;// 0 - 25
}

export interface KpiProgress {
  targetHitScore: number;     // Балл за точность попадания в мишень (0 - 25)
  distanceToTarget: number;   // Расстояние до центра мишени (в точке первого входа или текущее до входа), м
  deviationFromCircle: number;// Отклонение от границы круга допуска, м
  targetHit: boolean;         // Попадание в круг допуска цели
  landingAngleScore: number;  // Балл за угол входа в пласт (0 - 15)
  landingAngleHit: boolean;   // Выдерживание проектного угла >= 70° при первом входе
  entryAngle: number;         // Фактический зенитный угол при первом входе, градусы
  payZoneScore: number;       // Балл за эффективную проходку в пласте (0 - 35)
  effectivePayLength: number; // Эффективная проходка по продуктивной части, м
  totalDrilledInReservoirWindow: number; // Всего пройдено метров после первого входа, м
  payEfficiencyPercent: number; // Процент эффективной проходки, %
  currentPayZoneLength: number; // Алиас для effectivePayLength
  costScore: number;          // Балл за экономию бюджета и безаварийность (0 - 25)
  safetyBreakdown: SafetyScoreBreakdown;
  totalScore: number;         // Суммарный балл KPI (0 - 100)
  overallScore: number;       // Алиас для totalScore
  firstEntry?: FirstEntryRecord;
}
