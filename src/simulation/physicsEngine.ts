import { validateData, validateShape } from './saveValidation.ts';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { generateWellProject, nextRandom } from './wellProject.ts';
import { createCoreState, newCoreRun, advanceCoreRun } from './coring.ts';
import type { ProjectOptions, CoreState } from '../types/drilling.ts';
import { samplePressureProfile } from './pressureProfile.ts';
import type {
  DrillingControls,
  DrillingTelemetry,
  EquipmentState,
  Financials,
  IncidentType,
  KpiProgress,
  Layer,
  LocationScenario,
  TrajectoryPoint,
  WellTargetSpec,
  FirstEntryRecord,
  TripOptions,
} from '../types/drilling';
import { ResistanceModel, ResistancePath } from './resistanceModel.ts';
import type { ResistanceInput } from './resistanceModel.ts';
import { STRING_DATA } from './drillString.ts';
import { createRunStatistics, getExpenses } from './reporting.ts';
import type { WellReport } from './reporting.ts';
import { getLayerFlowResponse, realizeGeology } from './pressureModel.ts';
import { getLayerBounds } from './layerGeometry.ts';
import { getReefFactor, getReservoirSection } from './reefGeometry.ts';
import type { ReservoirBounds } from '../types/drilling.ts';
import {
  annularDeficit, calculatePressure, cementCasing, circulate, createHydraulics, depthLookup, gasAtSurfaceInWell, holeDiameter, influxInWell, influxWashoutVolume,
  migrateSavedFormationVolumes, openVolumeBelowShoe, pipeFriction, pipeHydrostatic, recommendedChoke, shoePressureMargin,
  prepareMud, refillMud, tankDensity, wellCapacities, workingTankDelta,
  CONTROLLED_CIRCULATION_FLOW_LIMIT, hydraulicFlowRange, estimateCasingOperation,
} from './wellHydraulics.ts';
import type { HydraulicsDisplay, PressureResult, WellHydraulics } from './wellHydraulics.ts';
import { CASING_TRAINING } from './scenarios/casingTraining.ts';

const washoutWarningLeadSeconds = 120;
export interface WellControlStatus {
  remainingInfluxM3: number;
  staticEquivalentDensity: number;
  poreMargin: PressureResult['poreMargin'];
  issue?: 'influx' | 'underbalance' | 'unfilled' | 'loss' | 'instability' | 'trappedPressure';
  limitingInterval?: { md: number; formation: string };
}

export class DrillingPhysicsEngine {
  public readonly wellSeed: number;
  public readonly projectOptions: ProjectOptions;
  private randomState: number;
  public core: CoreState = createCoreState();
  public scenario: LocationScenario;
  public readonly projectScenario: LocationScenario;
  public readonly displayScenario: LocationScenario;
  public targetSpec: WellTargetSpec;
  public trajectory: TrajectoryPoint[] = [];
  public currentPoint: TrajectoryPoint;
  public controls: DrillingControls;
  public equipment: EquipmentState;
  public telemetry: DrillingTelemetry;
  public financials: Financials;
  public hydraulics?: WellHydraulics;
  public hydraulicsDisplay?: HydraulicsDisplay;
  private readonly hydraulicBoundaries?: number[];
  public readonly runStatistics = createRunStatistics();

  public activeIncident: IncidentType = 'NONE';
  public incidentSeverity: number = 0;
  public incidentTimer: number = 0;
  private legacyKickActive?: boolean;
  private cavingActive?: boolean;
  private lossActive?: boolean;
  public bopClosed: boolean = false;
  public stickingRisk: number = 0;
  public slideDistanceWithoutRotation: number = 0;
  private stickingContactSeconds = 0;
  private stickingContactLayerId?: string;
  public signedInclination: number = 0.2; // Знаковый зенитный угол (+ восток, - запад)

  // Tortuosity, wall friction & fatigue tracking
  public cumulativeBendAngle: number = 0;
  public directionReversals: number = 0;
  private lastMajorBendSign: number = 0;
  private reversalArc: number = 0;
  public fatigueRevolutions: number = 0;
  public readonly resistancePath = new ResistancePath();
  public readonly resistanceModel = new ResistanceModel();
  private readonly resistanceInput: ResistanceInput = {
    wob: 10, mudDensity: 1.1, mudSystem: 'WATER_BASED', rotaryRpm: 95, bha: 'MOTOR',
  };

  // Floating AVPd depth offset for extreme scenarios

  // First entry and effective pay zone tracking
  public firstEntryRecord: FirstEntryRecord;
  public totalDrilledAfterFirstEntry: number = 0;
  public effectivePayLength: number = 0;
  public incidentCounts = {
    kick: 0,
    sticking: 0,
    caving: 0,
    mudLoss: 0,
    pipeBreak: 0,
  };

  constructor(scenario: LocationScenario, customSeed?: number, options?: ProjectOptions) {
    this.wellSeed = customSeed ?? Math.floor(Math.random() * 0x100000000);
    this.randomState = (this.wellSeed ^ 0x9e3779b9) >>> 0;
    this.projectScenario = scenario;
    this.scenario = realizeGeology(scenario, this.wellSeed);
    scenario = this.scenario;

    this.targetSpec = generateWellProject(scenario,this.wellSeed,options,east=>this.getReservoirBounds(east));
    if (scenario.reef) {
      scenario.reef = {...scenario.reef,centerEast:this.targetSpec.targetEast+.15*scenario.reef.widthMeters};
      this.targetSpec = generateWellProject(scenario,this.wellSeed,options,east=>this.getReservoirBounds(east));
    }
    this.projectOptions = options ?? {purpose:'DEVELOPMENT',profile:this.targetSpec.profileType!};
    this.displayScenario = scenario.reef ? {...this.projectScenario,reef:scenario.reef} : this.projectScenario;

    // First entry tracking
    this.firstEntryRecord = {
      isRecorded: false,
      md: 0,
      tvd: 0,
      east: 0,
      inclination: 0,
      distanceToTargetCenter: 999,
      deviationFromCircle: 999,
      targetHit: false,
      landingAngleHit: false,
    };

    this.totalDrilledAfterFirstEntry = 0;
    this.effectivePayLength = 0;
    this.incidentCounts = {
      kick: 0,
      sticking: 0,
      caving: 0,
      mudLoss: 0,
      pipeBreak: 0,
    };

    // 3. Initial controls
    const firstLayer = scenario.layers[0];
    this.controls = {
      wob: 10,
      rpm: 95,
      flowRate: 40,
      mudDensity: parseFloat((firstLayer.collapseGrad + 0.06).toFixed(2)),
      steeringMode: 'ROTARY',
      deflectorDirection: 'NONE', // Neutral vertical initially (won't veer until user chooses direction!)
      toolfaceAngle: 0, // 0 = Build (Набор угла)
      bentSubAngle: 1.5,
      rssTargetInc: this.targetSpec.minLandingInclination,
      pumpsRunning: true,
      rotaryRunning: true,
    };

    // 4. Initial equipment
    this.equipment = {
      topDrive: scenario.initialEquipment.topDrive,
      lwd: scenario.initialEquipment.lwd,
      rss: scenario.initialEquipment.rss,
      installedBha: scenario.initialEquipment.rss ? 'RSS' : 'MOTOR',
      bitType: 'PDC_STANDARD',
      mudSystem: 'WATER_BASED',
      bariteInventoryKg: scenario.initialEquipment.bariteInventoryKg ?? 6000,
    };

    // 5. Initial starting point (surface casing shoe at 100m)
    const hydraulicProgram = scenario.hydraulics;
    this.hydraulicBoundaries = hydraulicProgram
      ? [...new Set([...scenario.layers.map(l => l.topDepth), ...(scenario.pressureProfile?.points.map(p => p.depthTVD) ?? [])])]
      : undefined;
    const initialTvd = hydraulicProgram?.startingDepth ?? STRING_DATA.casingShoeMd;
    if (hydraulicProgram) {
      this.hydraulics = createHydraulics(hydraulicProgram);
      this.hydraulicsDisplay = { bottomEcd: hydraulicProgram.initialDensity, lowFlow: false, shutInMpa: 0, pressureBlocked: false };
      this.controls.mudDensity = hydraulicProgram.initialDensity;
      this.controls.flowRate = hydraulicProgram.initialFlow;
      this.signedInclination = 0;
      this.resistancePath.reset([{ md: 0, angle: 0 }, { md: initialTvd, angle: 0 }]);
    }
    const initialLayer = this.getLayerAtDepth(initialTvd, 0);

    this.currentPoint = {
      md: initialTvd,
      tvd: initialTvd,
      east: 0,
      inclination: this.signedInclination,
      signedInclination: this.signedInclination,
      sector: hydraulicProgram ? 'VERTICAL' : 'EAST',
      azimuth: 0,
      dogleg: 0,
      gamma: initialLayer?.baseGamma || 50,
      lithology: initialLayer?.name || 'Песчано-глинистая толща',
      inPayZone: false,
    };

    if (initialTvd > STRING_DATA.casingShoeMd) {
      this.trajectory.push({ ...this.currentPoint, md: STRING_DATA.casingShoeMd, tvd: STRING_DATA.casingShoeMd });
    }
    this.trajectory.push({ ...this.currentPoint });

    this.telemetry = {
      rop: 0,
      spp: hydraulicProgram ? 0 : 12.5,
      torque: 7.8,
      hookLoad: 80,
      effectiveDownholeWob: this.controls.wob,
      bitWear: 2,
      bitTemp: 60,
      pitVolumeDelta: 0,
      flowOutPercent: hydraulicProgram ? 0 : 100,
      gasUnits: hydraulicProgram ? 0 : 0.8,
      gammaRay: this.currentPoint.gamma,
      annularVelocity: 1.15,
      holeCleaningEfficiency: 95,
      cavingSeverity: 0,
      mudLossRate: 0,
      vibration: 'NORMAL',
      vibrationScore: 12,
      differentialPressure: 0.4,
      isCompleted: false,
      endedEarly: false,
      resistanceState: 'NONE',
      axialDrag: 0,
      wallTorque: 0,
      bitTorqueRequired: 0,
      availableBitTorque: 0,
      motorStalled: false,
      resistanceSegmentCount: 0,
      rigCapacityExceeded: false,
      sector: 'EAST',
      signedInclination: 0.2,
      wallFrictionDrag: 0,
      maxTorqueLimit: scenario.initialEquipment.topDrive ? 38.0 : 28.0,
      torqueOverload: false,
      isPipeBuckling: false,
      fatigueRevolutions: 0,
      fatigueRevolutionsLimit: 5000,
      tortuosityIndex: 0,
    };

    this.financials = {
      budget: scenario.budget,
      totalCost: 140000,
      rigTimeHours: 10,
      meterCost: 1400,
      materialsCost: 20000,
      tripCosts: 0,
      incidentsCost: 0,
      payZoneLength: 0,
      netToGross: 0,
      isBudgetFrozen: false,
    };
  }

  public getReservoirBounds(east: number, checkTvd?: number): ReservoirBounds {
    const bounds = getReservoirSection(this.scenario, east);
    const tvdToTest = checkTvd !== undefined ? checkTvd : (this.currentPoint?.tvd ?? 0);
    return { ...bounds, isWithin: bounds.exists !== false && tvdToTest >= bounds.top && tvdToTest <= bounds.bottom };
  }

  public getOperationalLayer(tvd: number, east: number): Layer {
    const actual = this.getLayerAtDepth(tvd, east);
    const envelope = this.projectScenario.layers.find(layer => layer.uncertainInterbed && tvd >= layer.topDepth && tvd < layer.bottomDepth);
    return envelope ? { ...actual, pressurePrognosis: envelope.pressurePrognosis } : actual;
  }

  public getLayerAtDepth(tvd: number, east: number): Layer {
    const layer = this.getLithologyAtDepth(tvd, east);
    if (!this.scenario.pressureProfile) return layer;
    const actual = samplePressureProfile(this.scenario.pressureProfile, tvd);
    const pressurePrognosis = samplePressureProfile(this.projectScenario.pressureProfile!, tvd);
    return { ...layer, porePressureGrad: actual.porePressureGrad, fracGrad: actual.fracGrad,
      collapseGrad: actual.collapseGrad, lossOnsetGrad: actual.lossOnsetGrad, pressurePrognosis };
  }

  private getLithologyAtDepth(tvd: number, east: number): Layer {
    const resLayer = this.scenario.layers.find((l) => l.isReservoir);
    const section = this.getReservoirBounds(east, tvd);
    const reef = this.scenario.reef;
    if (reef && getReefFactor(reef, east) === 0 && tvd >= section.grossTop! && tvd < section.grossBottom!) return reef.interReefLayer;
    if (resLayer) {
      const bounds = section;
      if (bounds.isWithin) {
        return resLayer;
      }
    }

    // Shared contacts keep lithology aligned with the drawn target.
    for (const l of this.scenario.layers) {
      if (resLayer?.pressurePrognosis && l.id === resLayer.id) continue;
      const bounds = getLayerBounds(l, resLayer?.pressurePrognosis ? resLayer : undefined, section, reef);
      const top = bounds.top;
      const bot = bounds.bottom;
      if (tvd >= top && tvd < bot) {
        return l;
      }
    }
    return this.scenario.layers[this.scenario.layers.length - 1];
  }

  /**
   * Main simulation tick.
   * Returns true when the game should slow down near the end of a washout.
   */
  public update(totalDtSeconds: number, warnNearWashoutEnd = false) {
    if (totalDtSeconds <= 0 || this.telemetry.isCompleted) return;
    if (warnNearWashoutEnd && this.checkWashoutWarning()) return true;

    // Sub-step for numerical stability at extreme speeds (up to 5000x)
    const gasOrChoke = this.hydraulics && (this.bopClosed || gasAtSurfaceInWell(this.hydraulics) > 0);
    const maxSubStep = gasOrChoke ? 4 : this.hydraulics ? 8 : 2;
    const numSteps = Math.min(gasOrChoke ? 160 : 60, Math.ceil(totalDtSeconds / maxSubStep));
    const dt = totalDtSeconds / numSteps;
    const targetTvd = this.scenario.hydraulics?.verticalTarget;
    const approachingTarget = targetTvd !== undefined && this.currentPoint.tvd < targetTvd - 1e-7;

    for (let step = 0; step < numSteps; step++) {
      this.singleStep(dt);
      if (warnNearWashoutEnd && this.checkWashoutWarning()) return true;
      if (this.telemetry.isCompleted || this.core.needsAttention
        || (approachingTarget && this.currentPoint.tvd >= targetTvd - 1e-7)
        || (!this.hydraulics && (this.activeIncident !== 'NONE' || this.bopClosed))) {
        break;
      }
    }
  }

  private checkWashoutWarning() {
    const well = this.hydraulics;
    if (!this.bopClosed || !well?.controlledCirculation || well.kickCleared || (well.chokeOpening ?? 0) <= 0 ||
      well.washoutWarningIssued || !this.controls.pumpsRunning ||
      this.controls.flowRate <= 0 || well.active.volume <= 0) return false;
    const flow = Math.min(this.controls.flowRate, CONTROLLED_CIRCULATION_FLOW_LIMIT);
    const forecastFlow = well.returnFlow > 0 ? Math.min(flow, well.returnFlow) : flow;
    const remaining = influxWashoutVolume(well, this.currentPoint.md);
    if (remaining <= 0 || remaining > forecastFlow * washoutWarningLeadSeconds / 1000) return false;
    well.washoutWarningIssued = true;
    return true;
  }

  private singleStep(dtSeconds: number) {
    if (this.telemetry.isCompleted) return;

    const layer = this.getLayerAtDepth(this.currentPoint.tvd, this.currentPoint.east);
    const inReservoir = layer.isReservoir || false;
    const hydraulics = this.hydraulics;
    const verticalTarget = this.scenario.hydraulics?.verticalTarget;
    const availableFlow = !this.controls.pumpsRunning ? 0 : hydraulics
      ? Math.min(this.controls.flowRate, hydraulics.active.volume * 1000 / dtSeconds) : this.controls.flowRate;

    // 1. Check BOP closed status (ликвидация ГНВП)
    if (this.bopClosed) {
      this.telemetry.rop = 0;
      if (hydraulics) {
        const flow = hydraulics.controlledCirculation && this.activeIncident !== 'PIPE_BREAK'
          ? Math.min(availableFlow, CONTROLLED_CIRCULATION_FLOW_LIMIT) : 0;
        this.advanceHydraulics(dtSeconds, flow, 0);
      } else if (this.controls.pumpsRunning && this.controls.flowRate > 0) {
        this.telemetry.gasUnits = Math.max(0.5, this.telemetry.gasUnits - 0.08 * dtSeconds);
        this.telemetry.pitVolumeDelta = Math.max(0, this.telemetry.pitVolumeDelta - 0.04 * dtSeconds);
      }
      if (!hydraulics) this.telemetry.flowOutPercent = 0;

      if (!this.financials.isBudgetFrozen) {
        this.financials.totalCost += (this.scenario.dayRate / 24 / 3600) * dtSeconds * 1.5;
        this.financials.incidentsCost += (this.scenario.dayRate / 24 / 3600) * dtSeconds * 0.5;
        this.financials.rigTimeHours += dtSeconds / 3600;
      }

      if (!hydraulics && this.controls.pumpsRunning && this.controls.flowRate > 0 && this.hasUnresolvedKick()
        && this.telemetry.pitVolumeDelta <= 0.02 && this.controls.mudDensity >= layer.porePressureGrad) {
        // Successful well kill!
        this.legacyKickActive = false;
        this.refreshFluidIncident();
      }
      return;
    }

    // 2. Incident handling: Pipe Break (Усталостный слом колонны)
    if (this.activeIncident === 'PIPE_BREAK') {
      if (hydraulics) this.advanceHydraulics(dtSeconds, 0, 0);
      this.telemetry.rop = 0;
      this.telemetry.torque = 0;
      this.telemetry.effectiveDownholeWob = 0;
      if (!this.financials.isBudgetFrozen) {
        this.financials.totalCost += (this.scenario.dayRate / 24 / 3600) * dtSeconds * 1.5;
        this.financials.incidentsCost += (this.scenario.dayRate / 24 / 3600) * dtSeconds * 0.5;
        this.financials.rigTimeHours += dtSeconds / 3600;
      }
      return;
    }

    // Incident handling: Sticking or Severe Caving
    if (this.activeIncident === 'STICKING') {
      if (hydraulics) this.advanceHydraulics(dtSeconds, availableFlow, 0);
      this.telemetry.rop = 0;
      this.telemetry.torque = 26;
      if (!this.financials.isBudgetFrozen) {
        this.financials.totalCost += (this.scenario.dayRate / 24 / 3600) * dtSeconds * 2.0;
        // Classify only the extra amount actually charged; total cost is unchanged.
        this.financials.incidentsCost += (this.scenario.dayRate / 24 / 3600) * dtSeconds;
        this.financials.rigTimeHours += dtSeconds / 3600;
      }
      return;
    }

    // 3. Quasi-static force transfer through the actual drilled geometry.
    const flow = availableFlow;
    const pumpsOn = flow > 5;
    const [minimumFlow, maxFlow] = hydraulicFlowRange(this.equipment.installedBha);
    const workingFlow = !hydraulics || flow >= minimumFlow && flow <= maxFlow;
    if (this.hydraulicsDisplay) this.hydraulicsDisplay.lowFlow = pumpsOn && !workingFlow;
    const isRotating = this.controls.steeringMode !== 'SLIDE' && this.controls.rotaryRunning && this.controls.rpm > 0;
    const input = this.resistanceInput;
    input.wob = this.controls.wob;
    input.mudDensity = hydraulics ? Math.max(1, tankDensity(hydraulics.active)) : this.controls.mudDensity;
    input.mudSystem = this.equipment.mudSystem;
    input.rotaryRpm = isRotating ? this.controls.rpm : 0;
    input.bha = this.equipment.installedBha;
    if (hydraulics) {
      input.casedMd = hydraulics.casing.at(-1)!.md;
      input.bitDiameter = holeDiameter(hydraulics);
    }
    const resistance = this.resistanceModel.solve(this.resistancePath, input);
    const effectiveWob = resistance.effectiveWob;
    this.telemetry.effectiveDownholeWob = parseFloat(effectiveWob.toFixed(1));
    this.telemetry.wallFrictionDrag = this.controls.wob > 0 ? Math.round((1 - effectiveWob / this.controls.wob) * 100) : 0;
    this.telemetry.tortuosityIndex = Math.round(this.cumulativeBendAngle);
    this.telemetry.axialDrag = Number(resistance.axialDrag.toFixed(2));
    this.telemetry.wallTorque = Number(resistance.wallTorque.toFixed(2));
    this.telemetry.hookLoad = Number(resistance.hookLoad.toFixed(1));
    this.telemetry.resistanceSegmentCount = resistance.segmentCount;

    // Required torque and available torque use the same peak multiplier, so a
    // displayed overload cannot disagree with the stop condition.
    const opt = layer.optimalParams;
    const vibBase = effectiveWob > opt.optimalWob[1] ? (effectiveWob - opt.optimalWob[1]) * 10 : 8;
    const totalVib = Math.min(100, vibBase + layer.hardness * 5
      + (this.controls.steeringMode === 'SLIDE' ? 12 : 0) + (this.controls.wob > 25 && pumpsOn ? 18 : 0));
    const maxTorqueLimit = this.equipment.topDrive ? 38.0 : 28.0;
    this.telemetry.maxTorqueLimit = maxTorqueLimit;
    const bitTorque = (pumpsOn || isRotating)
      ? (effectiveWob / 14) * 6 * (0.75 + layer.hardness * 0.25) * (totalVib > 65 ? 1.15 : 1) : 0;
    const cavingTorque = isRotating ? (this.telemetry.cavingSeverity / 100) * 8 : 0;
    const availableBitTorque = this.controls.steeringMode === 'SLIDE'
      ? (pumpsOn ? STRING_DATA.motorMaxTorque : 0)
      : (isRotating ? Math.max(0, maxTorqueLimit - resistance.wallTorque - cavingTorque) : 0);
    const displayTorque = isRotating ? resistance.wallTorque + cavingTorque + bitTorque
      : (this.controls.steeringMode === 'SLIDE' && pumpsOn ? bitTorque : 0);
    this.telemetry.torque = parseFloat(displayTorque.toFixed(1));
    this.telemetry.bitTorqueRequired = Number(bitTorque.toFixed(2));
    this.telemetry.availableBitTorque = Number(availableBitTorque.toFixed(2));
    const torqueOverload = isRotating && displayTorque > maxTorqueLimit;
    const motorStalled = this.controls.steeringMode === 'SLIDE' && pumpsOn && bitTorque > availableBitTorque;
    this.telemetry.torqueOverload = torqueOverload;
    this.telemetry.motorStalled = motorStalled;
    this.telemetry.resistanceState = torqueOverload ? 'ROTARY_STALL' : motorStalled ? 'MOTOR_STALL'
      : this.controls.wob > 0.5 && effectiveWob <= 0.5 ? 'AXIAL_STALL'
      : resistance.weightShortfall > 0.1 ? 'WEIGHT_LIMIT' : 'NONE';
    if (pumpsOn && this.controls.wob > .5) {
      if (this.telemetry.resistanceState === 'AXIAL_STALL') this.runStatistics.stallSeconds.axial += dtSeconds;
      if (torqueOverload) this.runStatistics.stallSeconds.rotary += dtSeconds;
      if (motorStalled) this.runStatistics.stallSeconds.motor += dtSeconds;
    }

    // Drillstring Buckling (> 25t surface WOB) & Fatigue Twist-Off (5000 rotor revs)
    const isBuckling = this.controls.wob > 25 && pumpsOn && !torqueOverload;
    this.telemetry.isPipeBuckling = isBuckling;

    if (isBuckling && isRotating) {
      // Rotor revolutions = RPM * time in minutes
      this.fatigueRevolutions += this.controls.rpm * (dtSeconds / 60);
      this.telemetry.fatigueRevolutions = Math.min(5000, Math.round(this.fatigueRevolutions));

      if (this.fatigueRevolutions >= 5000) {
        this.activeIncident = 'PIPE_BREAK';
        this.incidentSeverity = 100;
        this.incidentCounts.pipeBreak++;
        this.telemetry.rop = 0;
        this.telemetry.torque = 0;
        this.telemetry.fatigueRevolutions = 5000;
        return;
      }
    } else {
      this.telemetry.fatigueRevolutions = Math.round(this.fatigueRevolutions);
    }

    // 4. Compute ROP based on rock-specific optimal envelope
    let rop = 0;
    const effectiveRPM = this.controls.steeringMode === 'SLIDE'
      ? (pumpsOn ? hydraulics ? flow * 2.3 : 65 : 0)
      : (this.controls.rotaryRunning ? this.controls.rpm : 0);

    if (!this.hasActiveCaving() && !this.hasUnresolvedKick() && pumpsOn && workingFlow
        && (verticalTarget === undefined || this.currentPoint.tvd < verticalTarget - 1e-7)
        && effectiveRPM > 0 && effectiveWob > 0.5 && this.telemetry.bitWear < 100 && !torqueOverload && !motorStalled) {
      // A. WOB factor relative to rock's optimal window
      let wobScore = 1.0;
      if (effectiveWob < opt.optimalWob[0]) {
        wobScore = Math.max(0.15, effectiveWob / opt.optimalWob[0]);
      } else if (effectiveWob > opt.optimalWob[1]) {
        // Excessive load: stick-slip, vibration, tooth chipping
        const overWob = effectiveWob - opt.optimalWob[1];
        wobScore = Math.max(0.4, 1.0 - overWob * 0.06);
      }

      // B. RPM factor
      let rpmScore = 1.0;
      if (effectiveRPM < opt.optimalRpm[0]) {
        rpmScore = Math.max(0.3, effectiveRPM / opt.optimalRpm[0]);
      } else if (effectiveRPM > opt.optimalRpm[1]) {
        const overRpm = effectiveRPM - opt.optimalRpm[1];
        rpmScore = Math.max(0.5, 1.0 - overRpm * 0.015);
      }

      // C. Flow & Hole Cleaning
      let flowScore = 1.0;
      if (flow < opt.optimalFlow[0]) {
        flowScore = Math.max(0.25, flow / opt.optimalFlow[0]);
      }

      // D. Steering Mode effect:
      // Axial sliding losses are already in effectiveWob: no second 0.52 penalty.
      const steerFactor = this.controls.steeringMode === 'RSS' ? 0.96 : 1.0;

      // E. Bit Wear & Equipment bonuses
      const bitWearFactor = Math.max(0.12, 1.0 - (this.telemetry.bitWear / 100) * 0.8);
      const topDriveBonus = this.equipment.topDrive ? 1.15 : 1.0;
      const bitMatchBonus = this.equipment.bitType === opt.preferredBit
        ? 1.25
        : (this.equipment.bitType === 'PDC_PREMIUM' ? 1.2 : 0.85);

      // Base rock drillability
      const rockDrillability = 26.0 / Math.pow(layer.hardness, 0.8);

      rop = rockDrillability * wobScore * rpmScore * flowScore * steerFactor * bitWearFactor * topDriveBonus * bitMatchBonus;
      rop = Math.max(0.4, Math.min(75, rop));
      if (hydraulics) rop *= .35 + .65 * hydraulics.cleaning;
    }

    const program = this.targetSpec.coreProgram;
    if (program) {
      if (this.currentPoint.tvd >= program.topTVD - .0001 && (this.core.phase !== 'DRILLING' || !this.equipment.coreBarrel)) {
        rop=0; this.core.needsAttention=true;
        if(this.core.phase==='IDLE')this.core.notice=this.equipment.coreBarrel?'Начните новый рейс отбора керна.':'Достигнут интервал керна. Установите керноотборную компоновку через СПО.';
      }
      if (this.core.phase==='DRILLING') {
        rop*=.45;
        if (Math.abs(this.signedInclination)>15) {rop=0;this.core.needsAttention=true;this.core.notice='Для отбора керна верните угол к вертикали (не более 15°).';}
      }
    }
    this.telemetry.rop = rop;

    // Rig capacity safety limit (6000m MD)
    if (this.currentPoint.md >= 6000) {
      this.telemetry.rop = 0;
      this.telemetry.rigCapacityExceeded = true;
      this.telemetry.rigCapacityMessage = 'Превышена грузоподъёмность буровой установки, дальнейшее бурение невозможно';
      return;
    }

    // 5. Trajectory 2D Steering Integration
    let deltaMD = (rop / 3600) * dtSeconds;
    if (verticalTarget !== undefined) deltaMD = Math.min(deltaMD, Math.max(0, verticalTarget - this.currentPoint.tvd));
    if (program) {
      const cosine=Math.max(.01,Math.cos(this.signedInclination*Math.PI/180));
      if (this.currentPoint.tvd < program.topTVD && this.core.phase!=='DRILLING')
        deltaMD=Math.min(deltaMD,Math.max(0,program.topTVD-this.currentPoint.tvd)/cosine);
      if (this.core.phase==='DRILLING' && this.core.run)
        deltaMD=Math.min(deltaMD,Math.max(0,this.core.capacity-this.core.run.drilled),Math.max(0,program.bottomTVD-this.currentPoint.tvd)/cosine);
    }
    let doglegPer10m = 0;
    let currentSignedInc = this.signedInclination;

    // Check max inclination limits:
    // PDM / Slide: up to 100°
    // RSS: up to 110°
    const maxAllowedInc = this.equipment.installedBha === 'RSS' ? 110 : 100;
    const bentPower = this.controls.bentSubAngle * 1.85; // deg / 10m

    if (this.controls.steeringMode === 'SLIDE') {
      const deflector = this.controls.deflectorDirection;

      if (deflector === 'NONE') {
        // Neutral deflector: drills along current inclination without veering
        doglegPer10m = 0;
      } else if (deflector === 'LEFT_WEST') {
        const isBuild = Math.abs(this.controls.toolfaceAngle) <= 45; // 0° = Build
        if (isBuild) {
          // Bends to the West (decreases signed angle)
          doglegPer10m = -bentPower;
          currentSignedInc += (doglegPer10m * (deltaMD / 10));
        } else {
          // Drop angle (bends towards vertical / East)
          doglegPer10m = bentPower;
          currentSignedInc += (doglegPer10m * (deltaMD / 10));

          // When dropping angle in West sector and crossing 0° vertical to East:
          // Automatically switch direction to RIGHT_EAST and switch mode to Build (Набор угла)!
          if (currentSignedInc >= 0) {
            this.controls.deflectorDirection = 'RIGHT_EAST';
            this.controls.toolfaceAngle = 0; // Automatically switch to build in new sector!
          }
        }
      } else if (deflector === 'RIGHT_EAST') {
        const isBuild = Math.abs(this.controls.toolfaceAngle) <= 45; // 0° = Build
        if (isBuild) {
          // Bends to the East (increases signed angle)
          doglegPer10m = bentPower;
          currentSignedInc += (doglegPer10m * (deltaMD / 10));
        } else {
          // Drop angle (bends towards vertical / West)
          doglegPer10m = -bentPower;
          currentSignedInc += (doglegPer10m * (deltaMD / 10));

          // When dropping angle in East sector and crossing 0° vertical to West:
          // Automatically switch direction to LEFT_WEST and switch mode to Build (Набор угла)!
          if (currentSignedInc <= 0) {
            this.controls.deflectorDirection = 'LEFT_WEST';
            this.controls.toolfaceAngle = 0; // Automatically switch to build in new sector!
          }
        }
      }
      this.slideDistanceWithoutRotation += deltaMD;
    } else if (this.controls.steeringMode === 'RSS') {
      // A neutral RSS holds the current tangent until the player chooses a sector.
      const targetSigned = this.controls.deflectorDirection === 'NONE' ? currentSignedInc
        : this.controls.deflectorDirection === 'LEFT_WEST' ? -this.controls.rssTargetInc : this.controls.rssTargetInc;
      const diff = targetSigned - currentSignedInc;
      const maxDls = 3.6;
      const dls = Math.sign(diff) * Math.min(maxDls, Math.abs(diff) * 0.45);
      doglegPer10m = dls;
      currentSignedInc += (dls * (deltaMD / 10));
      this.slideDistanceWithoutRotation = 0;
    } else {
      // ROTARY mode: pendulum gravity effect gently returns wellbore towards 0°
      if (Math.abs(currentSignedInc) > 0.05) {
        doglegPer10m = currentSignedInc > 0 ? -0.04 : 0.04;
        currentSignedInc += (doglegPer10m * (deltaMD / 10));
      } else {
        doglegPer10m = 0;
      }
      this.slideDistanceWithoutRotation = 0;
    }

    // Clamp signed angle to maxAllowedInc
    const prevSignedInc = this.signedInclination;
    // A replacement BHA cannot change the existing borehole angle. Above its
    // steering limit, allow holding/dropping, but no further increase.
    const stepLimit = Math.max(maxAllowedInc, Math.abs(prevSignedInc));
    currentSignedInc = Math.max(-stepLimit, Math.min(stepLimit, currentSignedInc));
    this.signedInclination = currentSignedInc;
    if (deltaMD > 0) {
      this.runStatistics.maxInclination = Math.max(this.runStatistics.maxInclination, Math.abs(currentSignedInc));
      this.runStatistics.maxRop = Math.max(this.runStatistics.maxRop, rop);
      this.runStatistics.drilledByMode[this.controls.steeringMode] += deltaMD;
    }
    if (deltaMD > 0) this.resistancePath.append(this.currentPoint.md + deltaMD, currentSignedInc);

    // Track cumulative bend & directional reversals (multi-directional curvature creates wall friction)
    const signedDelta = currentSignedInc - prevSignedInc;
    // Keep every drilled angular increment: a per-step cutoff would discard
    // real curvature at low time warps or high frame rates. The reversal
    // filters below use curvature per metre and accumulated degrees instead.
    if (deltaMD > 0 && signedDelta !== 0) {
      this.cumulativeBendAngle += Math.abs(signedDelta);
      if (Math.abs(doglegPer10m) > 0.15) {
        const curSign = Math.sign(signedDelta);
        if (this.lastMajorBendSign === 0) {
          this.lastMajorBendSign = curSign;
        } else if (curSign !== this.lastMajorBendSign) {
          this.reversalArc += Math.abs(signedDelta);
          if (this.reversalArc >= 2.0) {
            this.directionReversals++;
            this.lastMajorBendSign = curSign;
            this.reversalArc = 0;
          }
        } else {
          this.reversalArc = 0;
        }
      }
    }

    const targetInc = Math.abs(currentSignedInc);
    const sector: 'EAST' | 'WEST' | 'VERTICAL' =
      currentSignedInc > 0.1 ? 'EAST' : (currentSignedInc < -0.1 ? 'WEST' : 'VERTICAL');

    // 2D Minimum curvature delta integration:
    // When signed angle is negative, sin(incRad) is negative -> deltaEast is negative (moving West)!
    const incRad = (currentSignedInc * Math.PI) / 180;
    const deltaTVD = deltaMD * Math.cos(incRad);
    const deltaEast = deltaMD * Math.sin(incRad);

    const newMD = this.currentPoint.md + deltaMD;
    const newTVD = this.currentPoint.tvd + deltaTVD;
    const newEast = this.currentPoint.east + deltaEast;

    // LWD Gamma Ray reading
    const bounds = this.getReservoirBounds(newEast, newTVD);
    const inPay = inReservoir && bounds.isWithin;

    // Detect first entry into the reservoir target layer strictly once!
    if (inReservoir && bounds.exists !== false && !this.firstEntryRecord.isRecorded && newTVD >= bounds.top - 0.2) {
      const dx = newEast - this.targetSpec.targetEast;
      const dy = newTVD - this.targetSpec.targetTVD;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const radius = this.targetSpec.targetDiameter / 2;
      const deviation = Math.max(0, dist - radius);
      const hit = dist <= radius;
      const entryInclination = parseFloat(targetInc.toFixed(1));
      const angleHit = entryInclination >= this.targetSpec.minLandingInclination;

      this.firstEntryRecord = {
        isRecorded: true,
        md: parseFloat(newMD.toFixed(1)),
        tvd: parseFloat(newTVD.toFixed(1)),
        east: parseFloat(newEast.toFixed(1)),
        inclination: entryInclination,
        distanceToTargetCenter: parseFloat(dist.toFixed(1)),
        deviationFromCircle: parseFloat(deviation.toFixed(1)),
        targetHit: hit,
        landingAngleHit: this.targetSpec.purpose==='EXPLORATION' ? entryInclination<=5 : angleHit && currentSignedInc>0,
        directionHit: currentSignedInc>=0,
      };
    }

    let baseGamma = layer.baseGamma;
    if (inPay) {
      baseGamma = 26 + Math.sin(newMD * 0.2) * 5;
    } else if (Math.abs(newTVD - bounds.top) < 2.0 || Math.abs(newTVD - bounds.bottom) < 2.0) {
      baseGamma = 85 + this.random() * 15;
    }
    const currentGamma = Math.round(baseGamma + (this.random() * 4 - 2));

    this.currentPoint = {
      md: newMD,
      tvd: newTVD,
      east: newEast,
      inclination: parseFloat(targetInc.toFixed(1)),
      signedInclination: parseFloat(currentSignedInc.toFixed(1)),
      sector: sector,
      azimuth: sector === 'WEST' ? 270 : (sector === 'EAST' ? 90 : 0),
      dogleg: parseFloat(Math.abs(doglegPer10m).toFixed(2)),
      gamma: currentGamma,
      lithology: layer.name,
      inPayZone: inPay,
    };

    if (program) {
      if (this.currentPoint.tvd < program.topTVD && deltaMD>0)
        this.core.approachMeters=Math.abs(currentSignedInc)<=program.maxInclination && this.runStatistics.maxInclination>=15 ? this.core.approachMeters+deltaMD : 0;
      advanceCoreRun(this.core,program,newTVD-deltaTVD,newTVD,deltaMD,layer,this.controls,effectiveWob,inPay);
      if(this.core.phase==='FULL' || this.core.phase==='JAMMED')this.telemetry.rop=0;
    }
    this.telemetry.sector = sector;
    this.telemetry.signedInclination = parseFloat(currentSignedInc.toFixed(1));

    // Record trajectory stations
    const lastStation = this.trajectory[this.trajectory.length - 1];
    if (newMD - lastStation.md >= 2.0 || inPay !== lastStation.inPayZone) {
      this.trajectory.push({ ...this.currentPoint });
      if (this.trajectory.length > 3500) {
        this.trajectory = [this.trajectory[0], ...this.trajectory.filter((_, idx) => idx > 1500 || idx % 2 === 0)];
      }
    }

    // 6. Hydraulics, Stability & Pressure Balance
    const advancedPressure = hydraulics ? this.advanceHydraulics(dtSeconds, flow, rop) : undefined;
    const p_hyd = this.controls.mudDensity * 0.00981 * newTVD;
    const pressureLayer = this.scenario.pressureProfile ? this.getLayerAtDepth(newTVD, newEast) : layer;
    const p_pore = pressureLayer.porePressureGrad * 0.00981 * newTVD;
    const diffP = advancedPressure?.bottomOverbalance ?? p_hyd - p_pore;
    const flowResponse = getLayerFlowResponse(layer, newEast);
    this.telemetry.differentialPressure = parseFloat(diffP.toFixed(2));

    // Standpipe pressure (SPP)
    const flowLoss = Math.pow(flow / 35, 1.8) * 11.5;
    const mudLoss = (this.controls.mudDensity / 1.15) * 2.2;
    const depthLoss = (newMD / 1500) * 3.5;
    let spp = advancedPressure
      ? this.telemetry.spp
      : pumpsOn ? flowLoss + mudLoss + depthLoss : 0;

    // Base flow return
    let flowOut = hydraulics ? this.telemetry.flowOutPercent : pumpsOn ? 100 : 0;

    // A. Wellbore Caving (Осыпи и обвалы ствола)
    const cavingBefore = this.hasActiveCaving();
    // Occurs when mud density is below rock's collapse gradient
    const unstable = advancedPressure?.instability;
    const cavingDelta = (advancedPressure ? unstable ? (unstable.limit - unstable.pressure) / (.00981 * unstable.tvd) : 0
      : pressureLayer.collapseGrad - this.controls.mudDensity) * 100;
    if (cavingDelta > 0) {
      this.telemetry.cavingSeverity = Math.min(100, this.telemetry.cavingSeverity + cavingDelta * dtSeconds * 0.1);
      if (pumpsOn) spp += (this.telemetry.cavingSeverity / 100) * 4.5; // Choking annulus

      if (this.telemetry.cavingSeverity > 75) {
        if (!cavingBefore) this.incidentCounts.caving++;
        this.cavingActive = true;
      }
    } else {
      const cleaningRate = pumpsOn && flow >= opt.optimalFlow[0] ? (isRotating ? .4 : .15) : 0;
      this.telemetry.cavingSeverity = Math.max(0, this.telemetry.cavingSeverity - dtSeconds * cleaningRate);
      this.cavingActive = cavingBefore && this.telemetry.cavingSeverity > .01;
    }

    // B. Loss of Circulation (Поглощение раствора)
    // Occurs when mud density exceeds fracture gradient
    const lossThreshold = pressureLayer.lossOnsetGrad ?? pressureLayer.fracGrad;
    if (!hydraulics && this.controls.mudDensity > lossThreshold) {
      const overFrac = this.controls.mudDensity - lossThreshold;
      const lossRateM3h = overFrac * 60 * flowResponse; // м³/ч
      this.telemetry.mudLossRate = parseFloat(lossRateM3h.toFixed(1));
      const lossStep = (lossRateM3h / 3600) * dtSeconds;
      this.telemetry.pitVolumeDelta -= lossStep;
      flowOut = Math.max(30, 100 - overFrac * 180 * flowResponse);

      this.setFluidLoss(true);
    } else {
      if (!hydraulics) {
        this.telemetry.mudLossRate = 0;
        this.setFluidLoss(false);
      }
    }

    // C. Gas Kick (ГНВП)
    if (!hydraulics && diffP < -0.15 && layer.fluidType && layer.fluidType !== 'none') {
      const influxRate = Math.abs(diffP) * 0.08 * flowResponse;
      const influxVolume = influxRate * dtSeconds;
      this.telemetry.pitVolumeDelta += influxVolume;
      this.telemetry.gasUnits = Math.min(98, this.telemetry.gasUnits + influxVolume * 12);
      flowOut = Math.min(180, (pumpsOn ? 100 : 0) + influxRate * 140);

      if (this.telemetry.pitVolumeDelta > 0.35) {
        if (!this.hasUnresolvedKick()) this.incidentCounts.kick++;
        this.legacyKickActive = true;
      }
    } else if (!hydraulics && !this.hasFluidLoss()) {
      if (this.telemetry.pitVolumeDelta > 0) {
        this.telemetry.pitVolumeDelta = Math.max(0, this.telemetry.pitVolumeDelta - 0.01 * dtSeconds);
      }
      // A gas-bearing transit bed also has background gas, without earning target credit.
      this.telemetry.gasUnits = inPay || layer.fluidType === 'gas' ? 4.0 + this.random() : 0.8 + this.random() * 0.4;
    }
    this.refreshFluidIncident();

    this.telemetry.flowOutPercent = Math.round(flowOut);
    this.telemetry.spp = parseFloat(spp.toFixed(1));

    // Torque & Vibration
    this.telemetry.vibrationScore = Math.round(totalVib);
    this.telemetry.vibration = totalVib > 65 ? 'CRITICAL' : (totalVib > 38 ? 'ELEVATED' : 'NORMAL');

    // D. Differential Sticking
    const isSand = layer.pattern === 'sand' || layer.pattern === 'oil' || layer.pattern === 'gas'
      || (layer.pattern === 'carbonate' && (layer.isReservoir || layer.fluidType === 'oil' || layer.fluidType === 'gas'));
    if (isSand && diffP > 1.2 && !isRotating) {
      // Exposure starts in the current permeable layer, not at the start of a
      // slide in overlying clay. Game calibration: two minutes before buildup,
      // then gradual growth with overbalance; this is not a measured field law.
      if (this.stickingContactLayerId !== layer.id) this.stickingContactSeconds = 0;
      this.stickingContactLayerId = layer.id;
      const previousExposure = this.stickingContactSeconds;
      this.stickingContactSeconds += dtSeconds;
      const exposedSeconds = Math.max(0, this.stickingContactSeconds - 120) - Math.max(0, previousExposure - 120);
      const riskIncrement = (diffP - 1.2) * .01 * exposedSeconds;
      this.stickingRisk = Math.min(100, this.stickingRisk + riskIncrement);

      if (this.stickingRisk >= 85) {
        if ((this.activeIncident as IncidentType) !== 'STICKING') this.incidentCounts.sticking++;
        this.activeIncident = 'STICKING';
        this.incidentSeverity = 100;
      }
    } else {
      this.stickingContactSeconds = 0;
      this.stickingContactLayerId = undefined;
      this.stickingRisk = Math.max(0, this.stickingRisk - 0.25 * dtSeconds);
    }

    // Bit Wear Accumulation
    const wearRate = (deltaMD / 160) * Math.pow(layer.hardness, 1.4) * (this.telemetry.vibrationScore > 65 ? 2.5 : 1.0);
    this.telemetry.bitWear = Math.min(100, this.telemetry.bitWear + wearRate);

    // 7. Economics & Financials
    if (!this.financials.isBudgetFrozen) {
      const hours = dtSeconds / 3600;
      this.financials.rigTimeHours += hours;
      const rigCost = (this.scenario.dayRate / 24) * hours;
      const mudCost = (hydraulics ? flow * 0.05 : this.controls.flowRate * 0.05 + (this.controls.mudDensity - 1.1) * 220) * hours;
      this.financials.totalCost += rigCost + mudCost;
      this.financials.meterCost = Math.round(this.financials.totalCost / Math.max(1, newMD));

      // Effective pay zone tracking: begins once first entry is registered!
      if (this.firstEntryRecord.isRecorded) {
        this.totalDrilledAfterFirstEntry += deltaMD;
        if (inPay) {
          this.effectivePayLength += deltaMD;
        }
      } else if (inPay) {
        this.effectivePayLength += deltaMD;
      }
      this.financials.payZoneLength = parseFloat(this.effectivePayLength.toFixed(1));

      const totalTracked = Math.max(0.1, this.totalDrilledAfterFirstEntry);
      this.financials.netToGross = this.firstEntryRecord.isRecorded
        ? Math.round((this.effectivePayLength / totalTracked) * 100)
        : (inPay ? 100 : 0);

      const reachedTarget = verticalTarget !== undefined && newTVD >= verticalTarget - 1e-7;
      if (reachedTarget) this.telemetry.rop = 0;
      if (verticalTarget !== undefined ? reachedTarget && !this.hydraulicCompletionIssue()
        : this.targetSpec.purpose!=='EXPLORATION' && this.totalDrilledAfterFirstEntry >= this.targetSpec.targetHorizontalMD) {
        this.telemetry.isCompleted = true;
        this.telemetry.rop = 0;
        this.financials.isBudgetFrozen = true; // Stop costs!
      }
    }
  }

  // Calculate live KPI scores
  public getKpiProgress(): KpiProgress {
    const verticalTarget = this.scenario.hydraulics?.verticalTarget;
    if (verticalTarget !== undefined) {
      const start = this.scenario.hydraulics!.startingDepth;
      const drilled = this.currentPoint.tvd - start;
      const progress = Math.max(0, Math.min(1, drilled / (verticalTarget - start)));
      const depthScore = Math.round(progress * 50);
      const casingScore = this.hydraulics!.casing.length > 1 ? 25 : 0;
      const budgetScore = this.financials.totalCost <= this.financials.budget ? 10 : 0;
      const kickScore = Math.max(0, 5 - this.incidentCounts.kick * 2.5);
      const stickingScore = Math.max(0, 5 - (this.incidentCounts.sticking + this.incidentCounts.pipeBreak) * 2.5);
      const cavingLossScore = Math.max(0, 5 - (this.incidentCounts.caving + this.incidentCounts.mudLoss) * 1.5);
      const costScore = budgetScore + kickScore + stickingScore + cavingLossScore;
      const totalScore = Math.round(depthScore + casingScore + costScore);
      return {
        targetHitScore: casingScore, targetHit: casingScore > 0, distanceToTarget: Math.max(0, verticalTarget - this.currentPoint.tvd),
        deviationFromCircle: 0, landingAngleScore: 0, landingAngleHit: true, entryAngle: this.currentPoint.inclination,
        payZoneScore: depthScore, effectivePayLength: drilled, payEfficiencyPercent: progress * 100,
        totalDrilledInReservoirWindow: drilled, currentPayZoneLength: drilled, costScore,
        safetyBreakdown: { budgetScore, kickScore, stickingScore, cavingLossScore, totalSafetyScore: costScore },
        totalScore, overallScore: totalScore,
      };
    }
    const radius = this.targetSpec.targetDiameter / 2;
    let targetHitScore = 0;
    let distanceToTarget = 0;
    let deviationFromCircle = 0;
    let targetHit = false;

    // 1. Target Hit Scoring (0 - 25)
    // Evaluated strictly at the point of first entry!
    if (this.firstEntryRecord.isRecorded) {
      distanceToTarget = this.firstEntryRecord.distanceToTargetCenter;
      deviationFromCircle = this.firstEntryRecord.deviationFromCircle;
      targetHit = this.firstEntryRecord.targetHit;

      if (targetHit) {
        targetHitScore = 25;
      } else {
        // Non-linear penalty curve:
        // dev = 5m -> -5%, dev = 10m -> -15%, dev = 20m -> -40%, dev >= 40m -> -100%
        const dev = deviationFromCircle;
        const penaltyRatio = Math.min(1.0, 0.01 * dev + 0.0005 * dev * dev);
        targetHitScore = Math.max(0, Math.round(25 * (1 - penaltyRatio)));
      }
    } else {
      const dx = this.currentPoint.east - this.targetSpec.targetEast;
      const dy = this.currentPoint.tvd - this.targetSpec.targetTVD;
      distanceToTarget = Math.sqrt(dx * dx + dy * dy);
      deviationFromCircle = Math.max(0, distanceToTarget - radius);
      targetHit = distanceToTarget <= radius;
      if (targetHit) {
        targetHitScore = 25;
      } else {
        const penaltyRatio = Math.min(1.0, 0.01 * deviationFromCircle + 0.0005 * deviationFromCircle * deviationFromCircle);
        targetHitScore = Math.max(0, Math.round(25 * (1 - penaltyRatio)));
      }
    }

    // 2. Landing angle score (0 - 15) evaluated strictly at first entry
    let landingAngleScore = 0;
    let landingAngleHit = false;
    let entryAngle = this.currentPoint.inclination;

    if (this.firstEntryRecord.isRecorded) {
      entryAngle = this.firstEntryRecord.inclination;
      landingAngleHit = entryAngle >= this.targetSpec.minLandingInclination;
      if (entryAngle >= this.targetSpec.minLandingInclination) {
        landingAngleScore = 15;
      } else if (entryAngle >= 70) {
        const ratio = (entryAngle - 70) / Math.max(1, this.targetSpec.minLandingInclination - 70);
        landingAngleScore = Math.min(14, Math.round(10 + ratio * 5));
      } else if (entryAngle >= 60) {
        landingAngleScore = 5;
      } else {
        landingAngleScore = 0;
      }
    } else {
      entryAngle = this.currentPoint.inclination;
      landingAngleHit = entryAngle >= this.targetSpec.minLandingInclination;
      if (entryAngle >= this.targetSpec.minLandingInclination) landingAngleScore = 15;
      else if (entryAngle >= 70) landingAngleScore = 10;
    }

    if (this.telemetry.endedEarly && !this.firstEntryRecord.isRecorded) {
      targetHitScore = 0;
      targetHit = false;
      landingAngleScore = 0;
      landingAngleHit = false;
    }

    // 3. Effective pay zone length score (0 - 35)
    let effectivePayLength = parseFloat(this.effectivePayLength.toFixed(1));
    let totalDrilledInReservoirWindow = parseFloat(this.totalDrilledAfterFirstEntry.toFixed(1));
    const targetTotal = this.targetSpec.targetHorizontalMD;
    let payZoneScore = Math.min(35, Math.round((effectivePayLength / targetTotal) * 35));
    let payEfficiencyPercent = totalDrilledInReservoirWindow > 0.1
      ? Math.round((effectivePayLength / totalDrilledInReservoirWindow) * 100)
      : (this.currentPoint.inPayZone ? 100 : 0);

    // 4. Safety & Incident-free Score (0 - 25) with transparent breakdown
    const budgetSaved = this.financials.budget - this.financials.totalCost;
    let budgetScore = 10;
    if (budgetSaved < 0) {
      const overspendRatio = Math.abs(budgetSaved) / this.financials.budget;
      budgetScore = Math.max(0, Math.round(10 - overspendRatio * 25));
    }

    const kickScore = Math.max(0, 5 - this.incidentCounts.kick * 2.5);
    const stickingScore = Math.max(0, 5 - this.incidentCounts.sticking * 2.5 - this.incidentCounts.pipeBreak * 2.5);
    const cavingLossScore = Math.max(0, 5 - this.incidentCounts.caving * 1.5 - this.incidentCounts.mudLoss * 1.5);
    const totalSafetyScore = budgetScore + kickScore + stickingScore + cavingLossScore;

    if (this.targetSpec.purpose==='EXPLORATION' && this.targetSpec.coreProgram) {
      const program=this.targetSpec.coreProgram, length=program.bottomTVD-program.topTVD;
      const vertical=!!this.firstEntryRecord.isRecorded && entryAngle<=program.maxInclination;
      const shape=this.runStatistics.maxInclination>=15 && this.core.approachMeters>=program.verticalApproach;
      landingAngleHit=vertical && shape;
      landingAngleScore=(vertical?10:0)+(shape?5:0);
      const quality=this.core.runs.reduce((sum,r)=>sum+r.quality*r.recovered,0)/Math.max(.001,this.core.recovered);
      payZoneScore=Math.round(10*Math.min(1,this.core.covered/length)+15*Math.min(1,this.core.recovered/(length*.8))+10*Math.min(1,quality/90));
      effectivePayLength=this.core.recovered; totalDrilledInReservoirWindow=this.core.covered;
      payEfficiencyPercent=this.core.covered>0?Math.round(this.core.recovered/this.core.covered*100):0;
    } else if (this.firstEntryRecord.directionHit===false) {landingAngleScore=Math.min(10,landingAngleScore);landingAngleHit=false;}
    const totalScore = Math.min(100, Math.round(targetHitScore + landingAngleScore + payZoneScore + totalSafetyScore));

    return {
      targetHitScore,
      distanceToTarget: parseFloat(distanceToTarget.toFixed(1)),
      deviationFromCircle: parseFloat(deviationFromCircle.toFixed(1)),
      targetHit,
      landingAngleScore,
      landingAngleHit,
      entryAngle: parseFloat(entryAngle.toFixed(1)),
      payZoneScore,
      effectivePayLength,
      totalDrilledInReservoirWindow,
      payEfficiencyPercent,
      currentPayZoneLength: effectivePayLength,
      costScore: totalSafetyScore,
      safetyBreakdown: {
        budgetScore,
        kickScore,
        stickingScore,
        cavingLossScore,
        totalSafetyScore,
      },
      totalScore,
      overallScore: totalScore,
      firstEntry: this.firstEntryRecord.isRecorded ? this.firstEntryRecord : undefined,
    };
  }

  private pressureAtFlow(flow: number, backPressure = 0, tripFactor = 0, checkPoreMargin = false,
    onSample?: (md: number, equivalentDensity: number, pressureMpa: number) => void) {
    const oil = this.equipment.mudSystem === 'OIL_BASED';
    return calculatePressure(this.hydraulics!, this.trajectory, this.currentPoint, flow, oil,
      (tvd, east) => this.getLayerAtDepth(tvd, east), backPressure, tripFactor, this.hydraulicBoundaries, onSample, checkPoreMargin);
  }

  public getKillPlan() {
    const well = this.hydraulics;
    if (!well || !this.bopClosed) return undefined;
    const staticPressure = this.pressureAtFlow(0, 0, 0, true);
    const nominalFlow = Math.min(this.controls.flowRate || CONTROLLED_CIRCULATION_FLOW_LIMIT, CONTROLLED_CIRCULATION_FLOW_LIMIT);
    const flow = well.controlledCirculation && this.controls.pumpsRunning ? well.actualFlow : nominalFlow;
    const circulating = flow > 0 ? this.pressureAtFlow(flow, 0, 0, true) : staticPressure;
    const maasp = shoePressureMargin(well, staticPressure)?.mpa;
    const shoe = shoePressureMargin(well, circulating);
    const openHole = circulating.lossMargin;
    const upper = shoe && (!openHole || shoe.mpa < openHole.mpa) ? shoe : openHole;
    const lower = Math.max(0, -(circulating.poreMargin?.mpa ?? 0));
    const tvdAt = depthLookup(this.trajectory, this.currentPoint);
    const killDensity = staticPressure.poreMargin?.density;
    const support = staticPressure.instability;
    const supportDensity = support && support.tvd > 0 ? support.limit / (.00981 * support.tvd) : undefined;
    const targetSpp = Math.max(0, circulating.bottomEcd * .00981 * this.currentPoint.tvd + lower - pipeHydrostatic(well, tvdAt)) + pipeFriction(flow);
    return { maasp, upper, lower, flow, killDensity, supportDensity, targetSpp, capacities: wellCapacities(well), washoutVolume: influxWashoutVolume(well, this.currentPoint.md),
      staticSpp: Math.max(0, staticPressure.bottomEcd * .00981 * this.currentPoint.tvd + (well.annularPressureMpa ?? 0) - pipeHydrostatic(well, tvdAt)),
      chokeOpening: well.chokeOpening ?? recommendedChoke(nominalFlow, Math.max(lower, well.annularPressureMpa ?? 0)),
      washout: influxInWell(well) > .005 || gasAtSurfaceInWell(well) > .05 };
  }

  private hasUnresolvedKick() {
    const well = this.hydraulics;
    return well ? well.kickOccurred && !well.kickCleared : this.legacyKickActive ?? this.activeIncident === 'KICK';
  }

  private hasActiveCaving() { return this.cavingActive ?? this.activeIncident === 'CAVING'; }

  private hasFluidLoss() { return this.lossActive ?? this.activeIncident === 'MUD_LOSS'; }

  public getFluidIncidents() {
    return { kick: this.hasUnresolvedKick(), caving: this.hasActiveCaving(), loss: this.hasFluidLoss() };
  }

  private setFluidLoss(active: boolean) {
    if (active && !this.hasFluidLoss()) this.incidentCounts.mudLoss++;
    this.lossActive = active;
  }

  private refreshFluidIncident() {
    if (this.activeIncident === 'STICKING' || this.activeIncident === 'PIPE_BREAK' || this.activeIncident === 'BIT_BURNOUT') return;
    const { kick, caving, loss } = this.getFluidIncidents();
    this.cavingActive = caving;
    this.activeIncident = kick ? 'KICK' : caving ? 'CAVING' : loss ? 'MUD_LOSS' : 'NONE';
    this.incidentSeverity = kick ? Math.max(5, Math.min(100, (this.hydraulics ? influxInWell(this.hydraulics) : this.telemetry.pitVolumeDelta) * 40))
      : caving ? this.telemetry.cavingSeverity : loss ? Math.min(100, this.telemetry.mudLossRate * 5) : 0;
  }

  public getWellControlStatus(): WellControlStatus | undefined {
    if (!this.hydraulics || !this.bopClosed) return undefined;
    return this.readWellControl();
  }

  private readWellControl(): WellControlStatus {
    const well = this.hydraulics!;
    const stopped = this.pressureAtFlow(0, 0, 0, true);
    const remainingInfluxM3 = influxInWell(well);
    const status: WellControlStatus = { remainingInfluxM3, staticEquivalentDensity: stopped.bottomEcd, poreMargin: stopped.poreMargin };
    if (remainingInfluxM3 > .005 || gasAtSurfaceInWell(well) > .05) status.issue = 'influx';
    else if (stopped.poreMargin && stopped.poreMargin.mpa < -1e-7) {
      status.issue = 'underbalance';
      status.limitingInterval = stopped.poreMargin;
    } else if (annularDeficit(well) > .005) status.issue = 'unfilled';
    else if (well.kickOccurred) {
      const limit = stopped.loss ?? stopped.instability;
      if (limit) {
        status.issue = stopped.loss ? 'loss' : 'instability';
        status.limitingInterval = { md: limit.md, formation: limit.name };
      }
    }
    if (!status.issue && (well.annularPressureMpa ?? 0) > .05) status.issue = 'trappedPressure';
    return status;
  }

  private stopHydraulicCirculation() {
    const well = this.hydraulics!;
    const display = this.hydraulicsDisplay!;
    const status = this.getWellControlStatus()!;
    const shutIn = well.annularPressureMpa ?? 0;
    well.actualFlow = 0;
    well.returnFlow = 0;
    well.returnGasFraction = 0;
    well.influxRateM3h = 0;
    this.telemetry.gasUnits = 0;
    this.telemetry.flowOutPercent = 0;
    this.telemetry.annularVelocity = 0;
    this.telemetry.spp = Math.max(0, status.staticEquivalentDensity * .00981 * this.currentPoint.tvd + shutIn
      - pipeHydrostatic(well, depthLookup(this.trajectory, this.currentPoint)));
    display.shutInMpa = shutIn;
    display.bottomEcd = status.staticEquivalentDensity + (this.currentPoint.tvd > 0 ? shutIn / (.00981 * this.currentPoint.tvd) : 0);
    display.pressureBlocked = !!status.issue;
  }

  private advanceHydraulics(seconds: number, flow: number, rop: number): PressureResult {
    const well = this.hydraulics!;
    const display = this.hydraulicsDisplay!;
    well.toolMd = this.currentPoint.md;
    const previousPressure = this.bopClosed ? well.annularPressureMpa ?? 0 : 0;
    const hasGas = gasAtSurfaceInWell(well) > 0;
    const tvdAt = depthLookup(this.trajectory, this.currentPoint);
    const head: { md: number; mpa: number }[] = [{ md: 0, mpa: 0 }];
    let pressure = this.pressureAtFlow(flow, previousPressure, 0, this.bopClosed, hasGas
      ? (md, _equivalentDensity, pressureMpa) => head.push({ md, mpa: pressureMpa - previousPressure }) : undefined);
    const fallbackHead = (pressure.bottomEcd * .00981 * this.currentPoint.tvd - previousPressure) / Math.max(1, this.currentPoint.tvd);
    const shoeLimit = this.bopClosed ? shoePressureMargin(well, pressure) : undefined;
    if (shoeLimit && shoeLimit.mpa < 0 && (!pressure.loss || -shoeLimit.mpa > pressure.loss.pressure - pressure.loss.limit)) {
      const shoe = well.casing.at(-1)!;
      pressure.loss = { md: shoe.md, tvd: shoe.tvd, name: shoeLimit.formation, pressure: pressure.shoePressure!,
        limit: pressure.shoePressure! + shoeLimit.mpa, volumeFromBit: openVolumeBelowShoe(well), fluid: undefined, response: 1 };
    }
    const lostBefore = well.lostM3;
    const chokeOpening = well.controlledCirculation && this.activeIncident !== 'PIPE_BREAK' ? well.chokeOpening ?? 0 : 0;
    circulate(well, this.currentPoint.md, seconds, flow, pressure, { bopClosed: this.bopClosed, chokeOpening, tvdAt,
      pressureHeadAt: md => {
        if (!hasGas) return fallbackHead * tvdAt(md);
        let low = 0;
        let high = head.length - 1;
        while (high - low > 1) {
          const middle = (high + low) >>> 1;
          if (head[middle].md < md) low = middle;
          else high = middle;
        }
        const a = head[low], b = head[high];
        return a.mpa + (b.mpa - a.mpa) * Math.max(0, Math.min(1, (md - a.md) / Math.max(1e-8, b.md - a.md)));
      } });
    const shutIn = well.annularPressureMpa ?? 0;
    if (this.bopClosed || hasGas || gasAtSurfaceInWell(well) > 0) {
      const initialLoss = pressure.loss;
      pressure = this.pressureAtFlow(flow, shutIn);
      if (initialLoss) pressure.loss = initialLoss;
    }
    const preparation = prepareMud(well, this.scenario.hydraulics!, seconds, this.equipment.bariteInventoryKg);
    this.equipment.bariteInventoryKg = Math.max(0, this.equipment.bariteInventoryKg - preparation.bariteKg);
    // Stock purchases are booked in the store. Only included stock and base
    // fluid used for dilution are charged here.
    const includedKg = this.scenario.initialEquipment.bariteInventoryKg ?? 6000;
    const includedConsumed = Math.max(0, Math.min(preparation.bariteKg, includedKg - well.mixedBariteKg + preparation.bariteKg));
    const materialCost = includedConsumed * .65 + preparation.dilutionM3 * 115;
    this.financials.materialsCost += materialCost;
    this.financials.totalCost += materialCost;

    const losses = (well.lostM3 - lostBefore) * 3600 / seconds;
    this.telemetry.mudLossRate = Math.round(losses * 10) / 10;
    this.telemetry.pitVolumeDelta = workingTankDelta(well, this.scenario.hydraulics!);
    this.telemetry.flowOutPercent = well.actualFlow > 0 ? Math.round(100 * well.returnFlow / well.actualFlow) : 0;
    this.telemetry.spp = Math.max(0, pressure.bottomEcd * .00981 * this.currentPoint.tvd - pipeHydrostatic(well, tvdAt)) + pipeFriction(flow);
    this.telemetry.annularVelocity = pressure.annularVelocity;
    const solidsDemand = .30 + .30 * Math.abs(Math.sin(this.signedInclination * Math.PI / 180)) + rop * .009;
    const cleaningTarget = Math.min(1, pressure.annularVelocity / solidsDemand);
    well.cleaning += (cleaningTarget - well.cleaning) * (1 - Math.exp(-seconds / 400));
    this.telemetry.holeCleaningEfficiency = Math.round(well.cleaning * 100);
    display.lossDepth = pressure.loss?.md;
    display.lossFormation = pressure.loss?.name;
    display.bottomEcd = pressure.bottomEcd;
    display.shutInMpa = shutIn;
    const influx = influxInWell(well);
    this.telemetry.gasUnits = (well.returnGasFraction ?? 0) * 100;
    if ((influx >= .30 || gasAtSurfaceInWell(well) >= 2) && (!well.kickOccurred || well.kickCleared)) {
      well.kickOccurred = true;
      well.kickCleared = false;
      this.incidentCounts.kick++;
    }
    const controlStatus = this.bopClosed || (well.kickOccurred && !well.kickCleared && influx <= .005) ? this.readWellControl() : undefined;
    display.pressureBlocked = this.bopClosed && !!controlStatus?.issue;
    if (well.kickOccurred && !well.kickCleared && controlStatus) {
      well.kickCleared = controlStatus.issue !== 'influx' && controlStatus.issue !== 'underbalance';
    }
    this.setFluidLoss(losses > .015);
    this.refreshFluidIncident();
    return pressure;
  }

  public replenishDrillingMud() {
    if (!this.hydraulics || this.telemetry.isCompleted) return false;
    const result = refillMud(this.hydraulics, this.scenario.hydraulics!, 15);
    this.telemetry.pitVolumeDelta = workingTankDelta(this.hydraulics, this.scenario.hydraulics!);
    const cost = result.made * 115;
    this.financials.materialsCost += cost;
    this.financials.totalCost += cost;
    return result.added > 0;
  }

  public setControlledCirculation(enabled: boolean) {
    if (!this.hydraulics || !this.bopClosed || this.telemetry.isCompleted) return false;
    if (enabled && this.activeIncident === 'PIPE_BREAK') return false;
    if (enabled && this.hydraulics.chokeOpening === undefined) this.hydraulics.chokeOpening = this.getKillPlan()?.chokeOpening ?? 0;
    this.hydraulics.controlledCirculation = enabled;
    if (!enabled) this.stopHydraulicCirculation();
    return true;
  }

  public setChokeOpening(opening: number) {
    if (!this.bopClosed || !this.hydraulics || this.telemetry.isCompleted || !Number.isFinite(opening)) return false;
    this.hydraulics.chokeOpening = Math.max(0, Math.min(1, opening));
    return true;
  }

  public hydraulicTripIssue() {
    if (!this.hydraulics) return undefined;
    if (influxInWell(this.hydraulics) > .005) return 'Перед СПО удалите остаточный пластовый флюид из затрубного пространства.';
    if (annularDeficit(this.hydraulics) > .005) return 'Перед СПО восстановите заполнение затрубья.';
    const lift = this.pressureAtFlow(0, 0, -1);
    const run = this.pressureAtFlow(0, 0, 1);
    const shallow = lift.influx ?? lift.instability;
    const loss = run.loss;
    if (shallow && loss) return `Штатное СПО недоступно при текущем режиме. При подъёме недостаточно давления на ${Math.round(shallow.md)} м MD, при спуске возможны потери на ${Math.round(loss.md)} м MD.`;
    if (shallow) return `При подъёме недостаточно давления на ${Math.round(shallow.md)} м MD. Восстановите плотность по контуру.`;
    if (loss) return `При спуске возможны потери на ${Math.round(loss.md)} м MD. Скорректируйте давление в открытом стволе.`;
    return undefined;
  }

  public hydraulicCompletionIssue() {
    const well = this.hydraulics;
    const program = this.scenario.hydraulics;
    if (!well || program?.verticalTarget === undefined || this.currentPoint.tvd < program.verticalTarget - 1e-7 || this.telemetry.isCompleted) return;
    if (well.casing.length - 1 < program.casing.length) return 'По программе ещё требуется обсадная колонна.';
    if (this.bopClosed) return 'ПВО закрыто.';
    if (this.hasUnresolvedKick() || influxInWell(well) > .005) return 'Сохраняются признаки ГНВП.';
    if (this.hasFluidLoss()) return 'Продолжается поглощение раствора.';
    if (annularDeficit(well) > .005) return 'Затрубье заполнено не полностью.';
    if (this.activeIncident !== 'NONE') return 'Требуется устранить текущее осложнение.';
    const stopped = this.pressureAtFlow(0, 0, 0, true);
    const limit = stopped.poreMargin && stopped.poreMargin.mpa < -1e-7 ? stopped.poreMargin.md
      : (stopped.loss ?? stopped.instability)?.md;
    if (limit !== undefined) return `Статическое давление выходит за рабочее окно на ${Math.round(limit)} м MD.`;
    return undefined;
  }

  public getCasingOperation() {
    const well = this.hydraulics;
    const casing = this.scenario.hydraulics?.casing[(well?.casing.length ?? 1) - 1];
    if (!well || !casing) return undefined;
    const smallestDrift = Math.min(...well.casing.map(column => column.driftM));
    let reason: string | undefined;
    if (this.telemetry.isCompleted) reason = 'Результат скважины уже зафиксирован.';
    else if (this.bopClosed) reason = 'Для штатного спуска требуется открытое ПВО.';
    else if (this.hasUnresolvedKick() || influxInWell(well) > .005) reason = 'Спуск заблокирован до стабилизации скважины после притока.';
    else if (this.activeIncident === 'STICKING' || this.activeIncident === 'PIPE_BREAK') reason = 'Сначала восстановите возможность подъёма бурильной колонны.';
    else if (this.core.run) reason = 'Сначала завершите рейс отбора керна.';
    else if (this.currentPoint.md <= well.casing.at(-1)!.md + 1 || casing.outsideM >= Math.min(smallestDrift, holeDiameter(well))
      || casing.nextBitM >= Math.min(smallestDrift, casing.driftM)) reason = 'Диаметры или глубина несовместимы с программой крепления.';
    else reason = this.hydraulicTripIssue() ?? (this.hasFluidLoss() ? 'Сначала остановите поглощение раствора.'
      : this.hasActiveCaving() ? 'Сначала очистите ствол от осыпей.' : undefined);
    return { casing, reason, ...estimateCasingOperation(casing, this.currentPoint.md, this.scenario.dayRate) };
  }

  public runCasing() {
    const operation = this.getCasingOperation();
    if (!this.hydraulics || !operation || operation.reason) return false;
    cementCasing(this.hydraulics, operation.casing, this.currentPoint);
    this.financials.rigTimeHours += operation.hours;
    this.financials.totalCost += operation.cost;
    this.financials.tripCosts += operation.cost;
    this.runStatistics.tripCount++;
    this.controls.wob = 0;
    this.telemetry.rop = 0;
    this.telemetry.bitWear = 0;
    this.advanceHydraulics(1, 0, 0);
    return true;
  }

  public closeBop() {
    const changed = !this.bopClosed;
    this.bopClosed = true;
    this.controls.wob = 0;
    if (changed && this.hydraulics) this.stopHydraulicCirculation();
  }

  public openBop() {
    if (this.hydraulics) {
      const status = this.getWellControlStatus();
      if (!status) return true;
      if (status.issue) return false;
      this.hydraulics.controlledCirculation = false;
      this.hydraulics.kickOccurred = false;
      this.hydraulics.kickCleared = false;
      this.hydraulics.annularPressureMpa = 0;
      delete this.hydraulics.chokeOpening;
      delete this.hydraulics.washoutWarningIssued;
      this.refreshFluidIncident();
      if (this.hydraulicsDisplay) {
        this.hydraulicsDisplay.pressureBlocked = false;
        if (this.currentPoint.tvd > 0) this.hydraulicsDisplay.bottomEcd -= this.hydraulicsDisplay.shutInMpa / (.00981 * this.currentPoint.tvd);
        this.hydraulicsDisplay.shutInMpa = 0;
      }
    }
    else if (this.bopClosed && this.hasUnresolvedKick()) return false;
    this.bopClosed = false;
    return true;
  }

  public addBarite(kg: number) {
    if (this.telemetry.isCompleted) return false;
    if (this.hydraulics) {
      this.updateControls({ mudDensity: Math.min(2.20, this.controls.mudDensity + kg / 1000 * .04) });
      return true;
    }
    if (this.equipment.bariteInventoryKg < kg) return false;
    this.equipment.bariteInventoryKg -= kg;
    this.controls.mudDensity = parseFloat((this.controls.mudDensity + (kg / 1000) * 0.04).toFixed(2));
    this.financials.materialsCost += kg * 0.65;
    this.financials.totalCost += kg * 0.65;
    return true;
  }

  public workString() {
    if (this.telemetry.isCompleted || this.bopClosed) return false;
    const preventive = this.activeIncident === 'NONE' && this.stickingRisk > 0;
    if (this.activeIncident === 'CAVING' || preventive) {
      const layer = this.getLayerAtDepth(this.currentPoint.tvd, this.currentPoint.east);
      if (!this.controls.pumpsRunning || this.controls.flowRate < layer.optimalParams.optimalFlow[0]) return false;
      const resumeControls = { ...this.controls };
      // Ten minutes of unloaded rotation and circulation; the actual pressure
      // and cleaning model decide whether instability can be cleared.
      this.updateControls({ wob: 0, steeringMode: 'ROTARY', rpm: Math.max(60, this.controls.rpm) });
      for (let step = 0; step < 300; step++) {
        this.singleStep(2);
        if (this.activeIncident !== 'CAVING' && this.activeIncident !== 'NONE') return false;
      }
      if (preventive && this.activeIncident === 'NONE') Object.assign(this.controls, resumeControls);
      return (this.activeIncident as IncidentType) === 'NONE';
    }
    if (this.activeIncident === 'STICKING') {
      // A bounded, visible recovery sequence replaces unlimited random retries.
      const hours = .25;
      const rigCost = this.scenario.dayRate / 24 * hours;
      this.financials.rigTimeHours += hours;
      this.financials.totalCost += rigCost * 2;
      this.financials.incidentsCost += rigCost;
      this.controls.wob = 0;
      this.incidentSeverity = Math.max(0, (this.incidentSeverity || 100) - (this.equipment.topDrive ? 40 : 25));
      if (this.incidentSeverity > 0) return false;
      this.releaseSticking();
      return true;
    }
    return false;
  }

  private releaseSticking() {
    this.activeIncident = 'NONE';
    this.incidentSeverity = 0;
    this.stickingRisk = 0;
    this.stickingContactSeconds = 0;
    this.stickingContactLayerId = undefined;
    this.slideDistanceWithoutRotation = 0;
    this.updateControls({ wob: 0, steeringMode: 'ROTARY', rpm: Math.max(60, this.controls.rpm) });
    this.telemetry.rop = 0;
    this.refreshFluidIncident();
  }

  public spotOilPill() {
    if (this.telemetry.isCompleted || this.bopClosed || this.activeIncident !== 'STICKING') return false;
    this.financials.totalCost += 18000;
    this.financials.incidentsCost += 18000;
    this.financials.rigTimeHours += 6;
    this.releaseSticking();
    return true;
  }

  public performFishingJob() {
    if (this.telemetry.isCompleted) return false;
    if (this.activeIncident !== 'PIPE_BREAK') return false;
    const fishingCost = 250000;
    this.financials.totalCost += fishingCost;
    this.financials.incidentsCost += fishingCost;
    this.financials.rigTimeHours += 24;
    this.activeIncident = 'NONE';
    this.incidentSeverity = 0;
    this.fatigueRevolutions = 0;
    this.telemetry.fatigueRevolutions = 0;
    this.telemetry.isPipeBuckling = false;
    this.controls.wob = Math.min(this.controls.wob, 22);
    this.refreshFluidIncident();
    return true;
  }

  /** Ownership is distinct from installation; all assembly changes use a trip. */
  public updateControls(changes: Partial<DrillingControls>) {
    if (this.telemetry.isCompleted) return;
    const { steeringMode, bentSubAngle: _bendAtSurfaceOnly, ...runningChanges } = changes;
    Object.assign(this.controls, runningChanges);
    if (this.hydraulics && changes.mudDensity !== undefined && this.hydraulics.densityGoal !== changes.mudDensity) {
      this.hydraulics.densityGoal = changes.mudDensity;
      this.hydraulics.circulatedM3 = 0;
    }
    if (this.scenario.hydraulics?.verticalTarget !== undefined && steeringMode && steeringMode !== 'ROTARY') return;
    if (this.equipment.coreBarrel && steeringMode && steeringMode!=='ROTARY') return;
    if (steeringMode && (steeringMode === 'ROTARY'
      || (steeringMode === 'SLIDE' && this.equipment.installedBha === 'MOTOR')
      || (steeringMode === 'RSS' && this.equipment.installedBha === 'RSS'))) {
      this.controls.steeringMode = steeringMode;
      this.controls.rotaryRunning = steeringMode !== 'SLIDE';
    }
  }

  public getTripEstimate(options: TripOptions) {
    const tripHours = (this.currentPoint.md / 250) * 1.5;
    const assemblyChanged = options.bha !== this.equipment.installedBha
      || (options.bha === 'MOTOR' && options.bentSubAngle !== this.controls.bentSubAngle);
    const coreChanged=(options.coreBarrel ?? this.equipment.coreBarrel ?? false)!==!!this.equipment.coreBarrel;
    const hours = tripHours + (assemblyChanged ? 1 : 0)+(coreChanged?1.5:0);
    const bitCost = options.replaceBit ? (this.equipment.bitType === 'PDC_PREMIUM' ? 35000 : 18000) : 0;
    return { hours, cost: (this.scenario.dayRate / 24) * hours + bitCost + (coreChanged && options.coreBarrel ? 35000:0) };
  }

  public tripPipe(options: TripOptions = {
    bha: this.equipment.installedBha, bentSubAngle: this.controls.bentSubAngle, replaceBit: true,
  }) {
    if (this.telemetry.isCompleted || this.bopClosed || this.activeIncident !== 'NONE'
      || this.core.run!==null || (options.coreBarrel && this.targetSpec.purpose!=='EXPLORATION')
      || (options.bha !== 'MOTOR' && options.bha !== 'RSS')
      || (options.bha === 'RSS' && !this.equipment.rss)
      || !Number.isFinite(options.bentSubAngle) || options.bentSubAngle < 1 || options.bentSubAngle > 2.5) return false;
    if (this.hydraulicTripIssue()) return false;
    const { hours, cost } = this.getTripEstimate(options);
    this.financials.rigTimeHours += hours;
    this.financials.tripCosts += cost;
    this.financials.totalCost += cost;
    this.runStatistics.tripCount++;
    const assemblyChanged = options.bha !== this.equipment.installedBha;
    this.equipment.installedBha = options.bha;
    this.equipment.coreBarrel=options.coreBarrel ?? this.equipment.coreBarrel ?? false;
    this.controls.bentSubAngle = options.bentSubAngle;
    if (assemblyChanged) this.controls.steeringMode = options.bha === 'RSS' && this.scenario.hydraulics?.verticalTarget === undefined ? 'RSS' : 'ROTARY';
    if (this.equipment.coreBarrel) this.controls.steeringMode='ROTARY';
    this.controls.rotaryRunning = this.controls.steeringMode !== 'SLIDE';
    this.controls.wob = 0; // require a deliberate load setting after returning to bottom
    if (options.replaceBit) {
      this.telemetry.bitWear = 0;
      this.telemetry.bitTemp = 40;
    }
    this.slideDistanceWithoutRotation = 0;
    this.stickingContactSeconds = 0;
    this.stickingContactLayerId = undefined;
    this.stickingRisk = 0;
    this.telemetry.rop = 0;
    this.telemetry.torque = 0;
    this.telemetry.effectiveDownholeWob = 0;
    this.telemetry.wallFrictionDrag = 0;
    this.telemetry.axialDrag = 0;
    this.telemetry.wallTorque = 0;
    this.telemetry.bitTorqueRequired = 0;
    this.telemetry.availableBitTorque = 0;
    this.telemetry.hookLoad = 0;
    this.telemetry.resistanceSegmentCount = 0;
    this.telemetry.resistanceState = 'NONE';
    this.telemetry.torqueOverload = false;
    this.telemetry.motorStalled = false;
    return hours;
  }

  public endWellEarly() {
    if (this.telemetry.isCompleted) return;
    this.telemetry.endedEarly = true;
    this.telemetry.isCompleted = true;
    this.telemetry.rop = 0;
    this.financials.isBudgetFrozen = true;
  }

  public recordPurchase(id: string, cost: number) {
    if (this.telemetry.isCompleted || !Number.isFinite(cost) || cost < 0) return false;
    this.financials.totalCost += cost;
    this.financials.materialsCost += cost;
    this.runStatistics.purchases.push({ id, cost });
    return true;
  }

  public captureReport(): WellReport {
    const trajectory = this.trajectory.map(point => ({ ...point }));
    if (trajectory[trajectory.length - 1]?.md !== this.currentPoint.md) trajectory.push({ ...this.currentPoint });
    const statistics = {
      ...this.runStatistics, drilledByMode: { ...this.runStatistics.drilledByMode },
      stallSeconds: { ...this.runStatistics.stallSeconds }, purchases: this.runStatistics.purchases.map(p => ({ ...p })),
    };
    const kpi = this.getKpiProgress();
    return {
      core: structuredClone(this.core), scenario: this.scenario, target: { ...this.targetSpec }, point: { ...this.currentPoint }, trajectory,
      mud: this.hydraulics && structuredClone({
        casing: this.hydraulics.casing, circulatedM3: this.hydraulics.circulatedM3,
        mixedBariteKg: this.hydraulics.mixedBariteKg, lostM3: this.hydraulics.lostM3, madeUpM3: this.hydraulics.madeUpM3,
        formationVolumes: this.hydraulics.formationVolumes, peakOpenHydrocarbonLps: this.hydraulics.peakOpenHydrocarbonLps,
      }),
      financials: { ...this.financials, meterCost: Math.round(this.financials.totalCost / Math.max(1, this.currentPoint.md)) }, equipment: { ...this.equipment },
      kpi: { ...kpi, firstEntry: kpi.firstEntry ? { ...kpi.firstEntry } : undefined, safetyBreakdown: { ...kpi.safetyBreakdown } }, statistics,
      incidents: { ...this.incidentCounts }, bitWear: this.telemetry.bitWear, fatigueRevolutions: this.fatigueRevolutions,
      reversals: this.directionReversals, completed: this.telemetry.isCompleted, endedEarly: this.telemetry.endedEarly,
      expenses: getExpenses(this.financials, statistics),
    };
  }
  private random() { this.randomState=nextRandom(this.randomState);return this.randomState/0x100000000; }

  public startCoreRun(capacity:1|3|6) {
    const program=this.targetSpec.coreProgram;
    if (!program || ![1,3,6].includes(capacity) || this.telemetry.isCompleted || !this.equipment.coreBarrel || this.core.run
      || this.activeIncident!=='NONE' || this.bopClosed || this.currentPoint.tvd<program.topTVD-.02
      || this.currentPoint.tvd>=program.bottomTVD || Math.abs(this.signedInclination)>15) return false;
    this.core.capacity=capacity; this.core.run=newCoreRun(this.currentPoint.tvd); this.core.phase='DRILLING';
    this.core.needsAttention=false;this.core.notice='';return true;
  }

  public retrieveCoreRun() {
    if (!this.core.run || this.activeIncident!=='NONE' || this.bopClosed || this.telemetry.isCompleted) return false;
    if(this.core.run.drilled<=0){this.core.run=null;this.core.phase='IDLE';this.core.needsAttention=false;this.core.notice='Пустой рейс отменён.';return true;}
    const run=this.core.run;this.core.run=null;this.core.phase='IDLE';
    this.tripPipe({bha:this.equipment.installedBha,bentSubAngle:this.controls.bentSubAngle,replaceBit:false,coreBarrel:true});
    this.financials.totalCost+=1800;this.financials.materialsCost+=1800;
    this.core.runs.push({...run});this.core.covered+=run.covered;this.core.recovered+=run.recovered;
    this.core.needsAttention=true;this.core.notice='Керн извлечён. Выберите длину следующего рейса.';
    const p=this.targetSpec.coreProgram!;
    if(this.currentPoint.tvd>=p.bottomTVD-.02 && this.core.covered<p.bottomTVD-p.topTVD-.02)
      this.core.notice='Часть интервала пройдена вне целевого пласта. Программа не выполнена полностью; результат можно зафиксировать досрочно в отчёте.';
    if (this.core.covered>=p.bottomTVD-p.topTVD-.02) {
      this.telemetry.isCompleted=true;this.telemetry.rop=0;this.financials.isBudgetFrozen=true;
      this.core.needsAttention=false;this.core.notice='Программа отбора керна завершена.';
    }
    return true;
  }

  public exportState(): {format:1;state:Record<string,unknown>;path:ReturnType<ResistancePath['exportState']>;cache:ReturnType<ResistanceModel['exportCache']>} {
    const excluded=['resistancePath','resistanceModel','resistanceInput'];
    return JSON.parse(JSON.stringify({format:1,state:Object.fromEntries(Object.entries(this).filter(([key])=>!excluded.includes(key))),
      path:this.resistancePath.exportState(),cache:this.resistanceModel.exportCache()}));
  }

  public static restoreState(value:unknown):DrillingPhysicsEngine {
    validateData(value);
    const data=value as ReturnType<DrillingPhysicsEngine['exportState']>;
    if (!data || data.format!==1 || !data.state || !data.path || !data.cache) throw new Error('Неподдерживаемое сохранение');
    const state=data.state as unknown as DrillingPhysicsEngine;
    if (!state.projectScenario?.layers?.length || !Number.isInteger(state.wellSeed) || !state.projectOptions
      || !['DEVELOPMENT','EXPLORATION'].includes(state.projectOptions.purpose)
      || !['J_SHAPE','TURN_BACK','S_SHAPE'].includes(state.projectOptions.profile)) throw new Error('Повреждён проект');
    const e=new DrillingPhysicsEngine(state.projectScenario,state.wellSeed,state.projectOptions);
    const template=e.exportState();validateShape(template.state,data.state);
    validateShape(template.cache,data.cache);
    // With useDefineForClassFields=false, optional fields without an initializer
    // do not exist on a freshly constructed JS instance. They can legitimately
    // appear after drilling; accepting them must not depend on the TS runtime.
    const allowed=new Set([...Object.keys(e),'stickingContactLayerId','legacyKickActive','cavingActive','lossActive']);
    for (const key of Object.keys(data.state)) if (!allowed.has(key) || ['resistancePath','resistanceModel','resistanceInput'].includes(key)) throw new Error('Неизвестное поле сохранения');
    if (!['ROTARY','SLIDE','RSS'].includes(state.controls.steeringMode) || !['MOTOR','RSS'].includes(state.equipment.installedBha)
      || !['NONE','KICK','STICKING','CAVING','MUD_LOSS','BIT_BURNOUT','PIPE_BREAK'].includes(state.activeIncident)
      || [state.legacyKickActive, state.cavingActive, state.lossActive].some(flag => flag !== undefined && typeof flag !== 'boolean')
      || (state.stickingContactLayerId !== undefined && typeof state.stickingContactLayerId !== 'string')
      || !['IDLE','DRILLING','FULL','JAMMED'].includes(state.core.phase) || ![1,3,6].includes(state.core.capacity)
      || state.currentPoint.md<100 || state.currentPoint.md>20000 || !state.trajectory.length
      || state.controls.mudDensity<.5 || state.controls.mudDensity>3 || state.controls.wob<0 || state.controls.wob>30
      || state.controls.rpm<0 || state.controls.rpm>160 || state.controls.flowRate<0 || state.controls.flowRate>55) throw new Error('Некорректное состояние скважины');
    for (const run of [...state.core.runs,...(state.core.run?[state.core.run]:[])]) validateShape(newCoreRun(0),run);
    if (state.hydraulics) {
      const well = state.hydraulics;
      if ((well.washoutWarningIssued !== undefined && typeof well.washoutWarningIssued !== 'boolean')
        || (well.returnGasFraction !== undefined && (typeof well.returnGasFraction !== 'number' || well.returnGasFraction < 0 || well.returnGasFraction > 1))
        || (well.influxRateM3h !== undefined && (typeof well.influxRateM3h !== 'number' || well.influxRateM3h < 0))
        || (well.annularPressureMpa !== undefined && (typeof well.annularPressureMpa !== 'number' || well.annularPressureMpa < 0))
        || (well.chokeOpening !== undefined && (typeof well.chokeOpening !== 'number' || well.chokeOpening < 0 || well.chokeOpening > 1))
        || !well.casing.length || well.toolMd < 0 || well.toolMd > state.currentPoint.md + .1
        || well.casing.some((column, index) => column.md < 0 || column.md > state.currentPoint.md
          || (index > 0 && column.md <= well.casing[index - 1].md)
          || column.insideM <= .127 || column.driftM <= .127 || column.nextBitM <= .127)
        || [well.active, well.returns, well.reserve].some(tank => tank.volume < 0 || tank.mass < 0)
        || [...well.pipe, ...well.annulus].some(batch => batch.volume <= 0 || batch.density <= 0
          || (batch.gasAtSurfaceM3 !== undefined && (batch.fluid !== 'gas' || typeof batch.gasAtSurfaceM3 !== 'number' || batch.gasAtSurfaceM3 <= 0))
          || (batch.fluid !== undefined && !['water', 'oil', 'gas'].includes(batch.fluid)))) {
        throw new Error('Повреждено состояние циркуляции');
      }
    }
    if(state.core.run && (!state.targetSpec.coreProgram || !state.equipment.coreBarrel || state.core.phase==='IDLE'))throw new Error('Несовместимое состояние керноотбора');
    if(data.cache.result) {
      for(const key of ['effectiveWob','axialDrag','wallTorque','hookLoad','freeHookLoad','buoyedWeight','weightShortfall','segmentCount'] as const)
        if(typeof data.cache.result[key]!=='number' || !Number.isFinite(data.cache.result[key]))throw new Error('Повреждён расчёт сопротивлений');
    }
    validateShape(template.path,data.path);
    for (const point of data.path.stations) if (!Number.isFinite(point.md)||!Number.isFinite(point.angle)) throw new Error('Повреждена геометрия');
    e.resistancePath.restoreState(data.path);
    if (Math.abs(data.path.tip.md-state.currentPoint.md)>.1) throw new Error('Истории ствола не совпадают');
    Object.assign(e,structuredClone(data.state));
    if (e.hydraulics) {
      const well = e.hydraulics;
      if (e.scenario.id === CASING_TRAINING.id || e.scenario.id === 'gas-training') {
        const defaults = CASING_TRAINING.hydraulics!;
        for (const { hydraulics: program } of [e.scenario, e.projectScenario, e.displayScenario]) {
          if (!program) continue;
          program.surfaceCasing.shoeIntegrityDensity ??= defaults.surfaceCasing.shoeIntegrityDensity;
          program.casing.forEach((column, index) => { column.shoeIntegrityDensity ??= defaults.casing[index]?.shoeIntegrityDensity; });
        }
        well.casing.forEach((column, index) => {
          column.shoeIntegrityDensity ??= (index === 0 ? defaults.surfaceCasing : defaults.casing[index - 1])?.shoeIntegrityDensity;
        });
      }
      migrateSavedFormationVolumes(well, depthLookup(e.trajectory, e.currentPoint), (_md, tvd) => Math.max(0, e.hydraulicsDisplay!.bottomEcd * .00981 * tvd));
      if (well.controlledCirculation && well.chokeOpening === undefined) well.chokeOpening = e.getKillPlan()?.chokeOpening;
    }
    if (e.hydraulics && e.hydraulics.returnGasFraction === undefined) {
      e.telemetry.gasUnits = 0;
      e.telemetry.pitVolumeDelta = workingTankDelta(e.hydraulics, e.scenario.hydraulics!);
    }
    e.resistanceModel.restoreCache(structuredClone(data.cache),e.resistancePath);
    return e;
  }

}
