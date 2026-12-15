import type { BhaType, LocationScenario } from '../types/drilling.ts';
import { forecastVerticalPressure, hydraulicFlowRange } from './wellHydraulics.ts';
import type { InstalledCasing, PressureResult } from './wellHydraulics.ts';

export interface CasingPlanInput {
  scenario: LocationScenario;
  installed: InstalledCasing[];
  currentMd: number;
  bha: BhaType;
  oil: boolean;
  currentDensity: number;
  currentFlow: number;
  nextDensity: number;
  nextFlow: number;
}

export function casingPlanLimits(scenario: LocationScenario, installed: readonly InstalledCasing[]) {
  const program = scenario.hydraulics;
  const next = program?.casing[installed.length - 1];
  if (!['casing-training', 'gas-training'].includes(scenario.id) || !program || !next || program.verticalTarget === undefined) return undefined;
  const min = Math.max(Math.floor(installed.at(-1)!.md + 1) + 1, Math.ceil(program.startingDepth));
  const max = Math.floor(program.verticalTarget - 1);
  return min <= max ? { min, max, endMd: program.verticalTarget, next, program } : undefined;
}

export interface PressureSample { md: number; density: number }
type PressureMode = 'static' | 'circulating';
type PlanIssue = {
  kind: 'loss' | 'influx' | 'instability';
  mode: PressureMode;
  md: number;
  formation: string;
} | { kind: 'flow' };

export function calculateCasingPlan(input: CasingPlanInput, selectedMd: number, includeCurves = true) {
  const { scenario, installed, oil, bha, currentMd, currentDensity, currentFlow, nextDensity, nextFlow } = input;
  const limits = casingPlanLimits(scenario, installed);
  if (!limits) return undefined;
  const { min, max, next, program, endMd } = limits;
  const shoeMd = Math.max(min, Math.min(max, Math.round(selectedMd)));
  const boundaries = scenario.layers.map(layer => layer.topDepth);
  const lookup = (tvd: number) => scenario.layers.find(layer => tvd >= layer.topDepth && tvd < layer.bottomDepth)
    ?? scenario.layers.at(-1)!;
  const [minFlow, maxFlow] = hydraulicFlowRange(bha);
  const assess = (casing: InstalledCasing[], depth: number, density: number, flow: number) => {
    const staticCurve: PressureSample[] = [];
    const circulatingCurve: PressureSample[] = [];
    const solve = (rate: number, curve: PressureSample[]) => forecastVerticalPressure(program, casing, depth,
      density, rate, oil, lookup, boundaries, includeCurves ? (md, value) => curve.push({ md, density: value }) : undefined);
    const stat = solve(0, staticCurve);
    const dynamic = solve(flow, circulatingCurve);
    const issues: PlanIssue[] = [];
    if (flow < minFlow || flow > maxFlow) issues.push({ kind: 'flow' });
    const checks: [PressureMode, PressureResult][] = [['circulating', dynamic], ['static', stat]];
    for (const kind of ['loss', 'influx', 'instability'] as const) {
      for (const [mode, result] of checks) {
        const problem = result[kind];
        if (problem) issues.push({ kind, mode, md: problem.md, formation: problem.name });
      }
    }
    return { staticCurve, circulatingCurve, issues };
  };
  const before = assess(installed, shoeMd, currentDensity, currentFlow);
  const after = assess([...installed, { ...next, md: shoeMd, tvd: shoeMd }], endMd, nextDensity, nextFlow);
  return { shoeMd, endMd, before, after, passed: shoeMd < currentMd - 1e-7 };
}

export function findCasingPlanRanges(input: CasingPlanInput) {
  const limits = casingPlanLimits(input.scenario, input.installed);
  if (!limits) return [];
  const start = Math.max(limits.min, Math.ceil(input.currentMd - 1e-7));
  const ranges: { min: number; max: number }[] = [];
  for (let md = start; md <= limits.max; md++) {
    const plan = calculateCasingPlan(input, md, false)!;
    if (plan.before.issues.length || plan.after.issues.length) continue;
    const last = ranges.at(-1);
    if (last?.max === md - 1) last.max = md;
    else ranges.push({ min: md, max: md });
  }
  return ranges;
}
