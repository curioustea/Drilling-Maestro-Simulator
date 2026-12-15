import type { CasingSize, Layer, TrajectoryPoint, WellHydraulicsProgram } from '../types/drilling.ts';
import { STRING_DATA } from './drillString.ts';

const gravity = .00981; // MPa/m per g/cm³
const pipeOD = .127;
const pipeArea = Math.PI / 4 * (.127 - 2 * .0092) ** 2;
const bariteDensity = 4.2;
const mixCapacity = .055; // m³/s, game calibration
const bariteCapacity = .5 / 60; // t/s, game calibration
const lightMudDensity = 1.05;
const volumeTolerance = 1e-7;
const atmosphericMpa = .101325;
const gasDensityAtSurface = .00082;
const migrationSpeed = .12; // m/s of vertical slip in the training model
const chokeCapacity = .050; // upstream m³/s at 1 MPa and full opening
export const CONTROLLED_CIRCULATION_FLOW_LIMIT = 15; // L/s
export const hydraulicFlowRange = (bha: 'RSS' | 'MOTOR') => bha === 'RSS' ? [24, 48] as const : [20, 44] as const;
const mudRecipes = { water: { pv: 1, yp: 1 }, oil: { pv: .92, yp: .85 } };

export type FormationFluid = Exclude<NonNullable<Layer['fluidType']>, 'none'>;
const liquidInfluxDensities = { water: 1.03, oil: .83 };
const legacyInfluxDensity = .72;
interface Batch { volume: number; density: number; barite: number; influx: number; fluid?: FormationFluid; gasAtSurfaceM3?: number }
type FluidDestination = 'entered' | 'formation' | 'openReturn' | 'chokeReturn';
type FormationVolumes = Partial<Record<FormationFluid, Partial<Record<FluidDestination, number>>>>;
interface Tank { volume: number; mass: number; barite: number; influx: number }
export interface InstalledCasing extends CasingSize { md: number; tvd: number }
export type HydraulicStation = Pick<TrajectoryPoint, 'md' | 'tvd' | 'east'>;
type Station = HydraulicStation;
export type PressureLookup = (tvd: number, east: number) => Layer;

export interface WellHydraulics {
  casing: InstalledCasing[];
  toolMd: number;
  active: Tank;
  returns: Tank;
  reserve: Tank;
  pipe: Batch[];
  annulus: Batch[];
  mixedBariteKg: number;
  lostM3: number;
  influxM3: number;
  madeUpM3: number;
  discardedM3: number;
  circulatedM3: number;
  densityGoal: number;
  returnDensity: number;
  actualFlow: number;
  returnFlow: number;
  returnGasFraction?: number;
  influxRateM3h?: number;
  annularPressureMpa?: number;
  chokeOpening?: number;
  formationVolumes?: FormationVolumes;
  surfaceHydrocarbonLps?: number;
  peakOpenHydrocarbonLps?: number;
  cleaning: number;
  controlledCirculation: boolean;
  kickOccurred: boolean;
  kickCleared: boolean;
  washoutWarningIssued?: boolean;
}

interface PressurePoint {
  md: number;
  tvd: number;
  name: string;
  pressure: number;
  limit: number;
  volumeFromBit: number;
  fluid: Layer['fluidType'];
  response: number;
}

export interface PressureResult {
  bottomDensity: number;
  bottomEcd: number;
  bottomOverbalance: number;
  annularLoss: number;
  annularVelocity: number;
  backPressure: number;
  loss: PressurePoint | null;
  influx: PressurePoint | null;
  instability: PressurePoint | null;
  poreMargin?: { md: number; formation: string; mpa: number; density: number };
  lossMargin?: { md: number; formation: string; mpa: number };
  shoePressure?: number;
}

export interface HydraulicsDisplay {
  bottomEcd: number;
  lossDepth?: number;
  lossFormation?: string;
  lowFlow: boolean;
  shutInMpa: number;
  pressureBlocked: boolean;
}

const makeBatch = (volume: number, density: number, barite = 0, influx = 0): Batch => ({ volume, density, barite, influx });
const makeTank = (volume: number, density: number): Tank => ({ volume, mass: volume * density, barite: 0, influx: 0 });
export const tankDensity = (tank: Tank) => tank.volume > volumeTolerance ? tank.mass / tank.volume : 0;
const totalVolume = (batches: Batch[]) => batches.reduce((volume, batch) => volume + batch.volume, 0);
export const influxInWell = (well: WellHydraulics) => well.annulus.reduce((volume, batch) => volume + batch.volume * batch.influx, 0);
export const gasAtSurfaceInWell = (well: WellHydraulics) => well.annulus.reduce((volume, batch) => volume + (batch.gasAtSurfaceM3 ?? 0), 0);
export const recommendedChoke = (flowLps: number, pressureMpa: number) =>
  Math.min(1, (flowLps / 1000) / (chokeCapacity * Math.sqrt(Math.max(.03, pressureMpa))));
export const workingTankDelta = (well: WellHydraulics, program: WellHydraulicsProgram) =>
  well.active.volume + well.returns.volume - (program.activeM3 + program.returnM3);
export const holeDiameter = (well: WellHydraulics) => well.casing.at(-1)!.nextBitM;
const annularArea = (diameter: number, tubular = pipeOD) => Math.PI / 4 * (diameter ** 2 - tubular ** 2);

function receive(tank: Tank, batch: Batch) {
  tank.volume += batch.volume;
  tank.mass += batch.volume * batch.density;
  tank.barite += batch.volume * batch.barite;
  tank.influx += batch.volume * batch.influx;
}

function draw(tank: Tank, requested: number) {
  const volume = Math.min(requested, tank.volume);
  const batch = tank.volume > volumeTolerance
    ? makeBatch(volume, tankDensity(tank), tank.barite / tank.volume, tank.influx / tank.volume)
    : makeBatch(volume, lightMudDensity);
  tank.volume -= volume;
  tank.mass -= batch.density * volume;
  tank.barite -= batch.barite * volume;
  tank.influx -= batch.influx * volume;
  if (tank.volume <= volumeTolerance) Object.assign(tank, makeTank(0, 0));
  return batch;
}

/** Flow order is entry to exit. The front can also be used for a local annular exchange. */
function extract(batches: Batch[], requested: number, fromExit = false) {
  const removed: Batch[] = [];
  while (requested > volumeTolerance && batches.length) {
    const batch = fromExit ? batches.at(-1)! : batches[0];
    const volume = Math.min(batch.volume, requested);
    const part = { ...batch, volume };
    if (batch.gasAtSurfaceM3 !== undefined) {
      part.gasAtSurfaceM3 = batch.gasAtSurfaceM3 * (volume / batch.volume);
      batch.gasAtSurfaceM3 -= part.gasAtSurfaceM3;
    }
    removed.push(part);
    batch.volume -= volume;
    requested -= volume;
    if (batch.volume <= volumeTolerance) fromExit ? batches.pop() : batches.shift();
  }
  if (fromExit) removed.reverse();
  return removed;
}

function append(batches: Batch[], batch: Batch) {
  if (batch.volume <= volumeTolerance) return;
  const last = batches.at(-1);
  if (last && last.fluid === batch.fluid && (last.gasAtSurfaceM3 === undefined) === (batch.gasAtSurfaceM3 === undefined)
      && (batch.gasAtSurfaceM3 === undefined || last.volume + batch.volume <= .35) && Math.abs(last.density - batch.density) < .00025 &&
      Math.abs(last.barite - batch.barite) < .00025 && Math.abs(last.influx - batch.influx) < .00001) {
    const volume = last.volume + batch.volume;
    last.density = (last.density * last.volume + batch.density * batch.volume) / volume;
    last.barite = (last.barite * last.volume + batch.barite * batch.volume) / volume;
    last.influx = (last.influx * last.volume + batch.influx * batch.volume) / volume;
    if (batch.gasAtSurfaceM3 !== undefined) last.gasAtSurfaceM3 = last.gasAtSurfaceM3! + batch.gasAtSurfaceM3;
    last.volume = volume;
  } else batches.push(batch);
}

function compact(batches: Batch[]) {
  const result: Batch[] = [];
  for (const batch of batches) append(result, batch);
  return result;
}

function annularVolume(well: WellHydraulics, md: number) {
  const inner = well.casing.at(-1)!;
  return Math.min(md, inner.md) * annularArea(inner.insideM) + Math.max(0, md - inner.md) * annularArea(holeDiameter(well));
}

function mdAtAnnularVolume(well: WellHydraulics, volume: number) {
  const inner = well.casing.at(-1)!;
  const casedArea = annularArea(inner.insideM);
  const casedVolume = inner.md * casedArea;
  return volume <= casedVolume ? volume / casedArea : inner.md + (volume - casedVolume) / annularArea(holeDiameter(well));
}

export const annularDeficit = (well: WellHydraulics) =>
  Math.max(0, annularVolume(well, well.toolMd) - totalVolume(well.annulus));
export const openVolumeBelowShoe = (well: WellHydraulics) =>
  Math.max(0, well.toolMd - well.casing.at(-1)!.md) * annularArea(holeDiameter(well));
export const wellCapacities = (well: WellHydraulics) => ({ pipe: well.toolMd * pipeArea, annulus: annularVolume(well, well.toolMd) });

export function influxWashoutVolume(well: WellHydraulics, md: number) {
  let volumeBehindTail = 0;
  for (const batch of well.annulus) {
    if (batch.influx > 0) return Math.max(0, annularVolume(well, md) - volumeBehindTail);
    volumeBehindTail += batch.volume;
  }
  return 0;
}

export interface FluidInterval {
  topMd: number;
  bottomMd: number;
  batch: Batch;
}

export function circulationProfile(well: WellHydraulics, bottomMd: number) {
  const pipe: FluidInterval[] = [];
  let pipeMd = 0;
  for (const batch of well.pipe) {
    const end = Math.min(well.toolMd, pipeMd + batch.volume / pipeArea);
    if (end > pipeMd) pipe.push({ topMd: pipeMd, bottomMd: end, batch });
    pipeMd = end;
  }

  const annulus: FluidInterval[] = [];
  let volume = annularVolume(well, bottomMd);
  let end = bottomMd;
  for (const batch of well.annulus) {
    volume = Math.max(0, volume - batch.volume);
    const start = mdAtAnnularVolume(well, volume);
    if (start < end) annulus.push({ topMd: start, bottomMd: end, batch });
    end = start;
  }
  return { pipe, annulus: annulus.reverse() };
}

export function createHydraulics(program: WellHydraulicsProgram): WellHydraulics {
  const density = program.initialDensity;
  const md = program.startingDepth;
  const shoe = STRING_DATA.casingShoeMd;
  const well: WellHydraulics = {
    casing: [{ ...program.surfaceCasing, md: shoe, tvd: shoe }], toolMd: md,
    active: makeTank(program.activeM3, density), returns: makeTank(program.returnM3, density),
    reserve: makeTank(program.reserveM3, density), pipe: [makeBatch(md * pipeArea, density)], annulus: [],
    mixedBariteKg: 0, lostM3: 0, influxM3: 0, madeUpM3: 0, discardedM3: 0, circulatedM3: 0, densityGoal: density, returnDensity: density,
    actualFlow: 0, returnFlow: 0, cleaning: 1, controlledCirculation: false, kickOccurred: false, kickCleared: false,
  };
  well.annulus = [makeBatch(annularVolume(well, md), density)];
  return well;
}

export function plannedMudVolume(program: WellHydraulicsProgram, endMd: number, casingMd?: number) {
  const well = createHydraulics(program);
  if (casingMd !== undefined && program.casing[0]) well.casing.push({ ...program.casing[0], md: casingMd, tvd: casingMd });
  return endMd * pipeArea + annularVolume(well, endMd) + program.activeM3 + program.returnM3;
}

export function estimateCasingOperation(casing: CasingSize, md: number, dayRate: number) {
  const hours = 6 + md / 115;
  return { hours, cost: dayRate / 24 * hours + md * casing.costPerMeter };
}

export function prepareMud(well: WellHydraulics, program: WellHydraulicsProgram, seconds: number, availableKg: number) {
  const density = tankDensity(well.returns);
  const target = well.densityGoal;
  const difference = Math.abs(target - density) < 1e-8 ? 0 : target - density;
  const baritePerM3 = Math.max(0, difference) * bariteDensity / (bariteDensity - target);
  const dilutionPerM3 = Math.max(0, -difference) / Math.max(.015, target - lightMudDensity);
  const outputPerM3 = 1 + baritePerM3 / bariteDensity + dilutionPerM3;
  const desiredVolume = Math.max(0, program.activeM3 - well.active.volume);
  const feed = draw(well.returns, Math.min(mixCapacity * seconds / outputPerM3, well.returns.volume,
    desiredVolume / outputPerM3, baritePerM3 > 0 ? Math.min(bariteCapacity * seconds, availableKg / 1000) / baritePerM3 : Infinity));
  const barite = feed.volume * baritePerM3;
  const dilution = feed.volume * dilutionPerM3;
  const volume = feed.volume + barite / bariteDensity + dilution;
  if (volume > volumeTolerance) receive(well.active, makeBatch(volume,
    (feed.volume * density + barite + dilution * lightMudDensity) / volume,
    (feed.volume * feed.barite + barite) / volume, feed.volume * feed.influx / volume));
  // The active tank is level-controlled. Surplus generated by adding materials
  // returns to the reserve once both working tanks are full.
  const excess = draw(well.returns, Math.max(0, well.returns.volume - program.returnM3));
  receive(well.reserve, excess);
  well.mixedBariteKg += barite * 1000;
  return { bariteKg: barite * 1000, dilutionM3: dilution };
}

export function refillMud(well: WellHydraulics, program: WellHydraulicsProgram, requestM3: number) {
  const added = Math.min(requestM3, Math.max(0, program.activeM3 + program.returnM3 - well.active.volume - well.returns.volume));
  const reserve = draw(well.reserve, added);
  receive(well.returns, reserve);
  const made = added - reserve.volume;
  receive(well.returns, makeBatch(made, program.initialDensity));
  well.madeUpM3 += added;
  return { added, made };
}

/** Calibrated gradients at 20 L/s, with viscosity and yield terms relative to the base recipe. */
function frictionGradient(diameter: number, isCased: boolean, batch: Batch, flow: number, oil: boolean) {
  const geometry = .025 * ((.3111 - pipeOD) / (diameter - pipeOD)) ** 1.7;
  const surfaceFactor = isCased && diameter < .30 ? .73 : 1;
  const recipe = oil ? mudRecipes.oil : mudRecipes.water;
  const pvRatio = recipe.pv * (1 + batch.barite * .12);
  const relativeFlow = flow / 20;
  return geometry * surfaceFactor * (.9 * pvRatio * relativeFlow ** 2 + .1 * recipe.yp * relativeFlow) * gravity;
}

export function calculatePressure(well: WellHydraulics, stations: readonly Station[], tip: Station,
  flow: number, oil: boolean, lookup: PressureLookup, backPressure = 0, tripFactor = 0,
  tvdBoundaries: readonly number[] = [], onSample?: (md: number, equivalentDensity: number, pressureMpa: number) => void,
  checkPoreMargin = false): PressureResult {
  const total = annularVolume(well, tip.md);
  const voidVolume = total - totalVolume(well.annulus);
  let index = well.annulus.length;
  let batch = voidVolume > volumeTolerance ? makeBatch(voidVolume, 0) : well.annulus[--index];
  let remaining = batch.volume;
  let consumed = 0;
  let hydrostatic = 0;
  let friction = 0;
  let surge = 0;
  let previous: Station = { md: 0, tvd: 0, east: 0 };
  let lastPressure = backPressure;
  const result: PressureResult = { bottomDensity: batch.density, bottomEcd: 0, bottomOverbalance: 0,
    annularLoss: 0, annularVelocity: 0, backPressure, influx: null, loss: null, instability: null };

  function samplePoreMargin(formation: Layer, md: number, tvd: number, pressure: number) {
    if (!formation.fluidType || formation.fluidType === 'none') return;
    const mpa = pressure - formation.porePressureGrad * gravity * tvd;
    if (!result.poreMargin || mpa < result.poreMargin.mpa) result.poreMargin = { md, formation: formation.name, mpa, density: formation.porePressureGrad };
  }

  function sampleLossMargin(formation: Layer, md: number, tvd: number, pressure: number) {
    const mpa = (formation.lossOnsetGrad ?? formation.fracGrad) * gravity * tvd - pressure;
    if (!result.lossMargin || mpa < result.lossMargin.mpa) result.lossMargin = { md, formation: formation.name, mpa };
  }

  function section(end: Station) {
    const start = previous;
    if (end.md <= start.md + 1e-8) return;
    const mdLength = end.md - start.md;
    const tvdLength = end.tvd - start.tvd;
    const ranges = well.casing.filter(shoe => shoe.md > start.md && shoe.md < end.md).map(shoe => (shoe.md - start.md) / mdLength);
    if (tvdLength !== 0) {
      for (const boundary of tvdBoundaries) {
        const fraction = (boundary - start.tvd) / tvdLength;
        if (fraction > 1e-8 && fraction < 1 - 1e-8) ranges.push(fraction);
      }
    }
    ranges.push(1);
    ranges.sort((a, b) => a - b);
    let offset = 0;
    for (const endFraction of ranges) {
      const length = (endFraction - offset) * mdLength;
      if (length <= 1e-8) continue;
      const mid = (endFraction + offset) / 2;
      const inner = well.casing.at(-1)!;
      const casing = inner.md >= start.md + mid * mdLength ? inner : undefined;
      const diameter = casing?.insideM ?? holeDiameter(well);
      const area = annularArea(diameter);
      const open = casing === undefined;
      let left = length * area;
      let traversed = 0;
      while (left > volumeTolerance) {
        const volume = index > 0 ? Math.min(left, remaining) : left;
        const metres = volume / area;
        const at = offset + (traversed + metres) / mdLength;
        const md = start.md + at * mdLength;
        const tvd = start.tvd + at * tvdLength;
        const east = start.east + at * (end.east - start.east);
        const pressureAtStart = lastPressure;
        hydrostatic += batch.density * gravity * tvdLength * metres / mdLength;
        if (batch.density > 0) friction += frictionGradient(diameter, !open, batch, flow, oil) * metres;
        // Effective displacement velocity for the trip preflight. The sign
        // separates lifting and running while the static profile is preserved.
        if (batch.density > 0 && tripFactor && md <= well.toolMd + 1e-6) surge += tripFactor * .00014 * (.030 / area) * metres;
        consumed += volume;
        lastPressure = hydrostatic + friction + backPressure + surge;
        if (checkPoreMargin && Math.abs(md - well.casing.at(-1)!.md) < 1e-6) result.shoePressure = lastPressure;
        if (onSample && tvd > 0) onSample(md, lastPressure / (gravity * tvd), lastPressure);
        result.bottomDensity = batch.density;
        result.annularVelocity = flow / 1000 / area;
        if (open) {
          // At a lithological contact also test the pressure a fraction inside
          // the section just traversed. The next section has its own threshold.
          const inside = Math.min(1e-5, metres / 2) / mdLength;
          const formation = lookup(tvd - inside * tvdLength, east - inside * (end.east - start.east));
          if (checkPoreMargin) {
            const from = at - metres / mdLength;
            const fromTvd = start.tvd + from * tvdLength;
            const fromFormation = lookup(fromTvd + inside * tvdLength, start.east + (from + inside) * (end.east - start.east));
            samplePoreMargin(fromFormation, start.md + from * mdLength, fromTvd, pressureAtStart);
            samplePoreMargin(formation, md, tvd, lastPressure);
            sampleLossMargin(fromFormation, start.md + from * mdLength, fromTvd, pressureAtStart);
            sampleLossMargin(formation, md, tvd, lastPressure);
          }
          const point: PressurePoint = { md, tvd, name: formation.name, pressure: lastPressure,
            limit: 0, volumeFromBit: Math.max(0, total - consumed), fluid: formation.fluidType,
            response: formation.flowResponse ? Math.max(.25, formation.flowResponse.base + formation.flowResponse.amplitude
              * Math.sin(east / formation.flowResponse.wavelengthMeters * 2 * Math.PI)) : 1 };
          const loss = (formation.lossOnsetGrad ?? formation.fracGrad) * gravity * tvd;
          const pp = formation.porePressureGrad * gravity * tvd;
          const support = formation.collapseGrad * gravity * tvd;
          if (lastPressure > loss && (!result.loss || lastPressure - loss > result.loss.pressure - result.loss.limit))
            result.loss = { ...point, limit: loss };
          if (formation.fluidType && formation.fluidType !== 'none' && lastPressure < pp &&
              (!result.influx || pp - lastPressure > result.influx.limit - result.influx.pressure))
            result.influx = { ...point, limit: pp };
          if (lastPressure < support && (!result.instability || support - lastPressure > result.instability.limit - result.instability.pressure))
            result.instability = { ...point, limit: support };
        }
        left -= volume;
        traversed += metres;
        remaining -= volume;
        if (remaining <= volumeTolerance && index > 0) { batch = well.annulus[--index]; remaining = batch.volume; }
      }
      offset = endFraction;
    }
    previous = end;
  }

  for (const station of stations) if (station.md <= tip.md) section(station);
  section(tip);
  result.annularLoss = friction;
  result.bottomEcd = tip.tvd > 0 ? lastPressure / (gravity * tip.tvd) : 0;
  const bottomFormation = lookup(tip.tvd, tip.east);
  result.bottomOverbalance = lastPressure - bottomFormation.porePressureGrad * gravity * tip.tvd;
  if (checkPoreMargin && tip.md > well.casing.at(-1)!.md) samplePoreMargin(bottomFormation, tip.md, tip.tvd, lastPressure);
  return result;
}

export function depthLookup(stations: readonly Station[], tip: Station) {
  return (md: number) => {
    if (md >= tip.md) return tip.tvd;
    let low = 0;
    let high = stations.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (stations[middle].md < md) low = middle + 1;
      else high = middle;
    }
    const upper = stations[low]?.md <= tip.md ? stations[low] : tip;
    const lower = stations[low - 1];
    const startMd = lower?.md ?? 0;
    const startTvd = lower?.tvd ?? 0;
    return upper.md > startMd ? startTvd + (upper.tvd - startTvd) * (md - startMd) / (upper.md - startMd) : startTvd;
  };
}

export function pipeHydrostatic(well: WellHydraulics, tvdAt: (md: number) => number) {
  let topMd = 0;
  let pressure = 0;
  for (const batch of well.pipe) {
    const bottomMd = Math.min(well.toolMd, topMd + batch.volume / pipeArea);
    pressure += batch.density * gravity * (tvdAt(bottomMd) - tvdAt(topMd));
    topMd = bottomMd;
  }
  return pressure;
}

export const pipeFriction = (flowLps: number) => 11.5 * (flowLps / 35) ** 1.8;

export function shoePressureMargin(well: WellHydraulics, pressure: PressureResult) {
  const shoe = well.casing.at(-1)!;
  return shoe.shoeIntegrityDensity === undefined || pressure.shoePressure === undefined ? undefined
    : { md: shoe.md, formation: 'Башмак колонны', mpa: shoe.shoeIntegrityDensity * gravity * shoe.tvd - pressure.shoePressure };
}

/** A filled, vertical section after the selected density has circulated through the well. */
export function forecastVerticalPressure(program: WellHydraulicsProgram, casing: InstalledCasing[],
  endMd: number, density: number, flow: number, oil: boolean, lookup: PressureLookup, boundaries: number[],
  onSample?: (md: number, equivalentDensity: number) => void) {
  const well = createHydraulics({ ...program, startingDepth: endMd, initialDensity: density });
  well.casing = casing;
  const barite = Math.max(0, density - program.initialDensity) * bariteDensity / (bariteDensity - program.initialDensity);
  well.annulus = [makeBatch(annularVolume(well, endMd), density, barite)];
  const tip = { md: endMd, tvd: endMd, east: 0 };
  return calculatePressure(well, [], tip, flow, oil, lookup, 0, 0, boundaries, onSample);
}

function recordFormationVolume(well: WellHydraulics, batch: Batch, destination: FluidDestination) {
  if (!batch.fluid || batch.influx <= 0) return;
  const totals = (well.formationVolumes ??= {});
  const fluid = (totals[batch.fluid] ??= {});
  fluid[destination] = (fluid[destination] ?? 0) + (batch.gasAtSurfaceM3 ?? batch.volume * batch.influx);
}

function returnMud(well: WellHydraulics, returned: Batch[], destination: 'openReturn' | 'chokeReturn') {
  const liquid = makeTank(0, 0);
  let gas = 0;
  for (const batch of returned) {
    if (batch.influx > 0) {
      // A separator extracts the modelled formation fluid before reuse.
      // The remaining liquid is returned at its own mass and volume.
      const influxVolume = batch.influx * batch.volume;
      recordFormationVolume(well, batch, destination);
      if (batch.fluid === 'gas') gas += batch.gasAtSurfaceM3 ?? influxVolume;
      well.discardedM3 += influxVolume;
      const clean = batch.volume - influxVolume;
      if (clean > volumeTolerance) {
        const formationDensity = batch.fluid === 'gas' ? batch.density : batch.fluid ? liquidInfluxDensities[batch.fluid] : legacyInfluxDensity;
        receive(liquid, makeBatch(clean, (batch.volume * batch.density - influxVolume * formationDensity) / clean, batch.volume * batch.barite / clean));
      }
    } else receive(liquid, batch);
  }
  if (liquid.volume > volumeTolerance) well.returnDensity = tankDensity(liquid);
  receive(well.returns, draw(liquid, liquid.volume));
  return gas;
}

interface Outlet {
  bopClosed: boolean;
  chokeOpening: number;
  tvdAt: (md: number) => number;
  pressureHeadAt: (md: number) => number;
}

/** Gas slips upward by exchanging occupied volume with liquid above it. */
function migrateGas(well: WellHydraulics, capacity: number, seconds: number, tvdAt: Outlet['tvdAt']) {
  const surfaceFirst = well.annulus.reverse();
  const result: Batch[] = [];
  const voidVolume = Math.max(0, capacity - totalVolume(surfaceFirst));
  let traversed = voidVolume;
  for (const batch of surfaceFirst) {
    if (batch.gasAtSurfaceM3 !== undefined) {
      const md = mdAtAnnularVolume(well, traversed + batch.volume / 2);
      const rise = Math.max(0, tvdAt(md + .5) - tvdAt(Math.max(0, md - .5)));
      const shift = migrationSpeed * rise * seconds;
      const ahead = result.at(-1);
      if (ahead && ahead.gasAtSurfaceM3 === undefined && shift > 0) {
        const upperMd = mdAtAnnularVolume(well, traversed);
        const displaced = annularVolume(well, upperMd) - annularVolume(well, Math.max(0, upperMd - shift));
        const liquid = extract(result, Math.min(displaced, ahead.volume), true);
        result.push(batch, ...liquid);
      } else result.push(batch);
    } else result.push(batch);
    traversed += batch.volume;
  }
  well.annulus = result.reverse();
}

/** Coalesce neighbouring gas at this model's spatial resolution. Keep displaced liquid. */
function coalesceGas(batches: Batch[]) {
  const result: Batch[] = [];
  for (const batch of batches) {
    const pocket = result.at(-2);
    const gap = result.at(-1);
    if (batch.gasAtSurfaceM3 !== undefined && pocket?.gasAtSurfaceM3 !== undefined && gap?.influx === 0
      && gap.volume < .20 && pocket.volume + batch.volume <= .45
      && Math.abs(pocket.density - batch.density) < .006) {
      const volume = pocket.volume + batch.volume;
      result.pop();
      result.pop();
      append(result, gap);
      append(result, { ...batch, volume, gasAtSurfaceM3: pocket.gasAtSurfaceM3 + batch.gasAtSurfaceM3,
        density: (pocket.density * pocket.volume + batch.density * batch.volume) / volume });
    } else append(result, batch);
  }
  return result;
}

/** Bring known gas packets from saves made before pressure-dependent expansion. */
export function migrateSavedFormationVolumes(well: WellHydraulics, tvdAt: Outlet['tvdAt'], pressureHead: (md: number, tvd: number) => number) {
  if (well.formationVolumes !== undefined || !well.annulus.some(batch => batch.fluid)) return;
  for (const { topMd, bottomMd, batch } of circulationProfile(well, well.toolMd).annulus) {
    if (batch.fluid === 'gas' && batch.gasAtSurfaceM3 === undefined) {
      const md = (topMd + bottomMd) / 2;
      batch.gasAtSurfaceM3 = batch.volume * (atmosphericMpa + pressureHead(md, tvdAt(md))) / atmosphericMpa;
      batch.density = gasDensityAtSurface * batch.gasAtSurfaceM3 / batch.volume;
    }
    recordFormationVolume(well, batch, 'entered');
  }
}

function displaceThroughOutlet(well: WellHydraulics, capacity: number, seconds: number, outlet: Outlet) {
  let liquidVolume = 0;
  const gas: { batch: Batch; headMpa: number }[] = [];
  let offset = Math.max(0, capacity - totalVolume(well.annulus));
  for (let index = well.annulus.length - 1; index >= 0; index--) {
    const batch = well.annulus[index];
    if (batch.gasAtSurfaceM3 === undefined) liquidVolume += batch.volume;
    else {
      const md = mdAtAnnularVolume(well, offset + batch.volume / 2);
      gas.push({ batch, headMpa: atmosphericMpa + Math.max(0, outlet.pressureHeadAt(md)) });
    }
    offset += batch.volume;
  }
  const volumeAt = ({ batch, headMpa }: typeof gas[number], pressure: number) => batch.gasAtSurfaceM3! * atmosphericMpa / (headMpa + pressure);
  const compliance = .01 + capacity * .0006; // m³/MPa of liquid and wellbore storage
  const flowAt = (pressure: number) => outlet.chokeOpening * chokeCapacity * Math.sqrt(pressure);
  const excessAt = (pressure: number) => liquidVolume - capacity - compliance * pressure - seconds * flowAt(pressure)
    + gas.reduce((volume, entry) => volume + volumeAt(entry, pressure), 0);
  let pressure = 0;
  if (outlet.bopClosed && excessAt(0) > volumeTolerance) {
    let high = Math.max(.1, (liquidVolume - capacity + gas.reduce((sum, entry) => sum + volumeAt(entry, 0), 0)) / compliance);
    for (let step = 0; step < 24; step++) {
      const middle = (high + pressure) / 2;
      if (excessAt(middle) > 0) pressure = middle;
      else high = middle;
    }
    pressure = (high + pressure) / 2;
  }
  for (const entry of gas) {
    entry.batch.volume = volumeAt(entry, pressure);
    entry.batch.density = gasDensityAtSurface * entry.batch.gasAtSurfaceM3! / entry.batch.volume;
  }
  well.annularPressureMpa = pressure;
  const outVolume = outlet.bopClosed ? seconds * flowAt(pressure) : Math.max(0, totalVolume(well.annulus) - capacity);
  const returned = extract(well.annulus, outVolume, true);
  if (!outlet.bopClosed) {
    const atSurface = well.annulus.at(-1);
    if (atSurface?.gasAtSurfaceM3 !== undefined) {
      const freeSurface = mdAtAnnularVolume(well, Math.max(0, capacity - totalVolume(well.annulus)));
      if (freeSurface <= migrationSpeed * seconds) returned.push(...extract(well.annulus,
        Math.min(atSurface.volume, annularVolume(well, migrationSpeed * seconds - freeSurface)), true));
    }
  }
  return returned;
}

export function circulate(well: WellHydraulics, md: number, seconds: number, requestedFlow: number,
  pressures: PressureResult, outlet: Outlet) {
  const pumped = draw(well.active, requestedFlow * seconds / 1000);
  const pumpedVolume = pumped.volume;
  const capacity = annularVolume(well, md);
  if (pumpedVolume > volumeTolerance) well.pipe.unshift(pumped);
  const throughBit = extract(well.pipe, Math.max(0, totalVolume(well.pipe) - md * pipeArea), true);
  well.annulus.unshift(...throughBit);
  const loss = pressures.loss;
  if (loss) {
    const at = extract(well.annulus, loss.volumeFromBit);
    const rate = (loss.pressure - loss.limit) / (gravity * loss.tvd) * 60 * loss.response / 3600;
    const lost = extract(well.annulus, rate * seconds);
    for (const batch of lost) recordFormationVolume(well, batch, 'formation');
    const amount = totalVolume(lost);
    well.lostM3 += amount;
    well.annulus.unshift(...at);
  }
  const influx = pressures.influx;
  let entered = 0;
  if (influx?.fluid && influx.fluid !== 'none' && influx.limit - influx.pressure > .035) {
    const at = extract(well.annulus, influx.volumeFromBit);
    const volume = (influx.limit - influx.pressure) * .0012 * influx.response * seconds;
    entered = volume;
    well.influxM3 += volume;
    const gasAtSurfaceM3 = influx.fluid === 'gas' ? volume * (influx.pressure + atmosphericMpa) / atmosphericMpa : undefined;
    const density = influx.fluid === 'gas' ? gasDensityAtSurface * gasAtSurfaceM3! / volume : liquidInfluxDensities[influx.fluid];
    const batch = { ...makeBatch(volume, density, 0, 1), fluid: influx.fluid, gasAtSurfaceM3 };
    recordFormationVolume(well, batch, 'entered');
    well.annulus.unshift(...at, batch);
  }
  const containsGas = well.annulus.some(batch => batch.gasAtSurfaceM3 !== undefined);
  if (containsGas) {
    migrateGas(well, capacity, seconds, outlet.tvdAt);
    well.annulus = coalesceGas(well.annulus);
  }
  const returned = displaceThroughOutlet(well, capacity, seconds, outlet);
  const returnedVolume = returned.reduce((sum, batch) => sum + (batch.gasAtSurfaceM3 ?? batch.volume), 0);
  const returnedGas = returnMud(well, returned, outlet.bopClosed ? 'chokeReturn' : 'openReturn');
  well.returnGasFraction = returnedVolume > volumeTolerance ? Math.min(1, returnedGas / returnedVolume) : 0;
  well.pipe = compact(well.pipe);
  well.annulus = compact(well.annulus);
  well.actualFlow = pumpedVolume * 1000 / seconds;
  well.returnFlow = returnedVolume * 1000 / seconds;
  well.surfaceHydrocarbonLps = outlet.bopClosed ? 0 : (returnedGas + returned.reduce((sum, batch) => sum + (batch.fluid === 'oil' ? batch.volume * batch.influx : 0), 0)) * 1000 / seconds;
  if (well.surfaceHydrocarbonLps > (well.peakOpenHydrocarbonLps ?? 0)) well.peakOpenHydrocarbonLps = well.surfaceHydrocarbonLps;
  well.influxRateM3h = entered * 3600 / seconds;
  well.circulatedM3 += pumpedVolume;
}

export function cementCasing(well: WellHydraulics, casing: CasingSize, tip: Station) {
  well.casing.push({ ...casing, md: tip.md, tvd: tip.tvd });
  returnMud(well, extract(well.annulus, Math.max(0, totalVolume(well.annulus) - annularVolume(well, tip.md)), true), 'openReturn');
}

export function mudReplaced(well: WellHydraulics) {
  const atGoal = (density: number) => Math.abs(density - well.densityGoal) < .005;
  return annularDeficit(well) < .005 && atGoal(tankDensity(well.active)) && atGoal(well.returns.volume > volumeTolerance ? tankDensity(well.returns) : well.returnDensity)
    && well.pipe.every(batch => atGoal(batch.density)) && well.annulus.every(batch => atGoal(batch.density));
}
