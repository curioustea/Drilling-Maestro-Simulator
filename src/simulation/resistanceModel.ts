import type { BhaType, EquipmentState } from '../types/drilling';
import { BHA_SECTIONS, getStringSection, STRING_DATA } from './drillString.ts';

export interface ResistanceStation { md: number; angle: number } // signed degrees

/** Physical survey history, independent of display station thinning/rounding. */
export class ResistancePath {
  public readonly stations: ResistanceStation[] = [];
  public tip: ResistanceStation;
  public generation = 0;
  private curvatureSign = 0;

  public exportState() { return { stations:this.stations.map(p=>({...p})),tip:{...this.tip},generation:this.generation,curvatureSign:this.curvatureSign }; }
  public restoreState(state: ReturnType<ResistancePath['exportState']>) {
    this.reset(state.stations);
    if (state.tip.md < this.stations.at(-1)!.md) throw new Error('Invalid survey tip');
    this.tip={...state.tip};this.generation=state.generation;this.curvatureSign=state.curvatureSign;
  }

  constructor(md = 100, angle = 0.2) {
    this.tip = { md, angle };
    this.reset([{ md: 0, angle }, { md, angle }]);
  }

  public reset(stations: readonly ResistanceStation[]) {
    if (stations.length < 2 || stations[0].md !== 0) throw new Error('Survey must start at MD 0');
    for (let i = 0; i < stations.length; i++) {
      if (!Number.isFinite(stations[i].md) || !Number.isFinite(stations[i].angle)
        || (i > 0 && stations[i].md <= stations[i - 1].md)) throw new Error('Invalid resistance survey');
    }
    this.stations.splice(0, this.stations.length, ...stations.map(p => ({ ...p })));
    this.tip = { ...stations[stations.length - 1] };
    this.curvatureSign = 0;
    this.generation++;
  }

  public append(md: number, angle: number) {
    const previous = this.tip;
    if (md <= previous.md) return;
    const sign = Math.sign(angle - previous.angle);
    // Preserve actual reversals/flat transitions even between 5 m stations.
    if (sign !== this.curvatureSign) {
      const last = this.stations[this.stations.length - 1];
      if (previous.md > last.md) this.stations.push({ ...previous });
      this.curvatureSign = sign;
    }
    for (let boundary = (Math.floor(previous.md / 5) + 1) * 5; boundary <= md; boundary += 5) {
      this.stations.push({ md: boundary,
        angle: previous.angle + (angle - previous.angle) * (boundary - previous.md) / (md - previous.md) });
    }
    this.tip = { md, angle };
  }

  public angleAt(md: number): number {
    let low = 0, high = this.stations.length;
    while (low + 1 < high) {
      const mid = (low + high) >>> 1;
      if (this.stations[mid].md <= md) low = mid;
      else high = mid;
    }
    const a = this.stations[low];
    const b = this.stations[low + 1] ?? this.tip;
    if (b.md <= a.md) return a.angle;
    return a.angle + (b.angle - a.angle) * Math.max(0, Math.min(1, (md - a.md) / (b.md - a.md)));
  }
}

export interface ResistanceInput {
  wob: number; // tf: slack-off from friction-free suspended hook load
  mudDensity: number; // g/cm3
  mudSystem: EquipmentState['mudSystem'];
  rotaryRpm: number; // zero for a stationary motor assembly in slide
  bha: BhaType;
  casedMd?: number;
  bitDiameter?: number;
}

export interface ResistanceResult {
  effectiveWob: number;
  axialDrag: number; // tf, mobilized resistance at the solved/breakaway load
  wallTorque: number; // kN m, rotating wall friction only
  hookLoad: number; // tf
  freeHookLoad: number; // tf, signed sum of buoyed axial weight components
  buoyedWeight: number; // tf, scalar weight, useful independently of inclination
  weightShortfall: number; // tf, requested slack-off exceeding available suspended weight
  segmentCount: number;
}

/** Quasi-static 2D soft-string balance. No stiffness, buckling or jar solver. */
export class ResistanceModel {
  public exportCache() { return {generation:this.generation,bucket:this.bucket,input:this.input,result:this.result}; }
  public restoreCache(state:ReturnType<ResistanceModel['exportCache']>,path:ResistancePath) {
    this.lastPath=path;this.generation=state.generation;this.bucket=state.bucket;this.input=state.input;this.result=state.result;
  }
  private lastPath?: ResistancePath;
  private generation = -1;
  private bucket = -1;
  private input?: ResistanceInput;
  private result?: ResistanceResult;
  private count = 0;
  private capacity = 0;
  private gravityAxial = new Float64Array();
  private gravityNormal = new Float64Array();
  private deltaAngle = new Float64Array();
  private muAxial = new Float64Array();
  private muTorqueRadius = new Float64Array();
  private finalDrag = 0;
  private finalTorque = 0;
  public solveCount = 0;

  // Cache distance, not wall-clock time: acceleration/FPS do not select another
  // physical model. Controls invalidate immediately; geometry lags by < 1 m.
  private readonly cacheDistance: number;
  private readonly frictionScale: number;

  constructor(cacheDistance = 1, frictionScale = 1) {
    this.cacheDistance = cacheDistance;
    this.frictionScale = frictionScale;
  }

  public solve(path: ResistancePath, input: ResistanceInput): ResistanceResult {
    const bucket = this.cacheDistance > 0 ? Math.floor(path.tip.md / this.cacheDistance) : path.tip.md;
    const last = this.input;
    if (this.cacheDistance > 0 && this.result && this.lastPath === path && this.generation === path.generation
      && this.bucket === bucket && last?.wob === input.wob && last.mudDensity === input.mudDensity
      && last.mudSystem === input.mudSystem && last.rotaryRpm === input.rotaryRpm && last.bha === input.bha
      && last.casedMd === input.casedMd && last.bitDiameter === input.bitDiameter) return this.result;
    if (![input.wob, input.mudDensity, input.rotaryRpm].every(Number.isFinite)
      || input.wob < 0 || input.mudDensity <= 0 || input.mudDensity >= 7.85 || input.rotaryRpm < 0) {
      throw new Error('Invalid resistance controls');
    }

    const md = this.cacheDistance > 0 ? bucket * this.cacheDistance : path.tip.md;
    const { freeWeight, buoyedWeight } = this.build(path, md, input);
    const availableFeed = Math.min(input.wob, Math.max(0, freeWeight));
    const hookLoad = Math.max(0, freeWeight - availableFeed);
    let low = 0, high = availableFeed;
    // If incipient downward friction already consumes all slack-off, the bit
    // receives no compressive load. It is a feed stall, not a sticking incident.
    if (this.surfaceTension(0, false) >= hookLoad && availableFeed > 0) {
      for (let iteration = 0; iteration < 12; iteration++) {
        const mid = (low + high) / 2;
        if (this.surfaceTension(mid, false) > hookLoad) low = mid;
        else high = mid;
      }
    } else high = 0;
    const effectiveWob = (low + high) / 2;
    this.surfaceTension(effectiveWob, true);
    this.result = {
      effectiveWob, axialDrag: this.finalDrag, wallTorque: this.finalTorque,
      hookLoad, freeHookLoad: freeWeight, buoyedWeight,
      weightShortfall: input.wob - availableFeed, segmentCount: this.count,
    };
    this.lastPath = path;
    this.generation = path.generation;
    this.bucket = bucket;
    this.input = { ...input };
    this.solveCount++;
    return this.result;
  }

  private reserve(required: number) {
    if (required <= this.capacity) return;
    this.capacity = Math.max(2048, required * 2);
    for (const key of ['gravityAxial', 'gravityNormal', 'deltaAngle', 'muAxial', 'muTorqueRadius'] as const) {
      const next = new Float64Array(this.capacity);
      next.set(this[key]);
      this[key] = next;
    }
  }

  private build(path: ResistancePath, md: number, input: ResistanceInput) {
    const casedMd = input.casedMd ?? STRING_DATA.casingShoeMd;
    const boundaries = [0, md, Math.min(md, casedMd)];
    let offset = 0;
    for (const section of BHA_SECTIONS[input.bha]) {
      offset += section.length;
      if (offset < md) boundaries.push(md - offset);
    }
    boundaries.sort((a, b) => a - b);
    const mudMult = input.mudSystem === 'OIL_BASED' ? 0.62 : input.mudSystem === 'POLYMER' ? 0.85 : 1;
    const buoyancy = 1 - input.mudDensity * 1000 / STRING_DATA.steelDensity;
    let current = 0, stationIndex = 0, boundaryIndex = 0, freeWeight = 0, buoyedWeight = 0;
    this.count = 0;
    while (current < md - 1e-9) {
      while (stationIndex < path.stations.length && path.stations[stationIndex].md <= current + 1e-9) stationIndex++;
      while (boundaryIndex < boundaries.length && boundaries[boundaryIndex] <= current + 1e-9) boundaryIndex++;
      const end = Math.min(md, current + 5, path.stations[stationIndex]?.md ?? md, boundaries[boundaryIndex] ?? md);
      const startAngle = path.angleAt(current) * Math.PI / 180;
      const endAngle = path.angleAt(end) * Math.PI / 180;
      const angle = (startAngle + endAngle) / 2;
      const offsetFromBit = md - (current + end) / 2;
      const section = getStringSection(offsetFromBit, input.bha);
      const weight = section.massPerMeter * (end - current) / 1000 * buoyancy;
      const radius = (offsetFromBit < BHA_SECTIONS[input.bha][0].length ? input.bitDiameter ?? section.contactDiameter : section.contactDiameter) / 2;
      const circumferentialSpeed = input.rotaryRpm * Math.PI * 2 / 60 * radius;
      // Representative incipient feed of 0.01 m/s. Residual axial contact under
      // rotation is an explicit game calibration, preserving the friction vector.
      const axialFraction = Math.max(0.12, 0.01 / Math.hypot(0.01, circumferentialSpeed));
      const rotaryFraction = Math.sqrt(Math.max(0, 1 - axialFraction * axialFraction));
      const mu = ((current + end) / 2 < casedMd ? 0.18 : 0.28) * mudMult * this.frictionScale;
      this.reserve(this.count + 1);
      const index = this.count++;
      this.gravityAxial[index] = weight * Math.cos(angle);
      this.gravityNormal[index] = weight * Math.sin(angle);
      this.deltaAngle[index] = endAngle - startAngle;
      this.muAxial[index] = mu * axialFraction;
      this.muTorqueRadius[index] = mu * rotaryFraction * radius * 9.80665;
      freeWeight += this.gravityAxial[index];
      buoyedWeight += weight;
      current = end;
    }
    return { freeWeight, buoyedWeight };
  }

  private surfaceTension(bitWob: number, collect: boolean): number {
    let tension = -bitWob, drag = 0, torque = 0;
    for (let i = this.count - 1; i >= 0; i--) {
      const middleTension = tension + this.gravityAxial[i] / 2;
      let normal = Math.abs(middleTension * this.deltaAngle[i] - this.gravityNormal[i]);
      // Midpoint correction for friction's contribution to local axial force.
      normal = Math.abs((middleTension - this.muAxial[i] * normal / 2) * this.deltaAngle[i] - this.gravityNormal[i]);
      const axial = this.muAxial[i] * normal;
      tension += this.gravityAxial[i] - axial;
      if (collect) { drag += axial; torque += this.muTorqueRadius[i] * normal; }
    }
    if (collect) { this.finalDrag = drag; this.finalTorque = torque; }
    return tension;
  }
}
