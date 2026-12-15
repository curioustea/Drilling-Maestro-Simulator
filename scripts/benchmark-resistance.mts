import { performance } from 'node:perf_hooks';
import os from 'node:os';
import { DrillingPhysicsEngine } from '../src/simulation/physicsEngine.ts';
import { DRILLING_SCENARIOS } from '../src/simulation/locations.ts';
import { ResistanceModel } from '../src/simulation/resistanceModel.ts';
import { jProfile } from '../tests/resistanceFixtures.ts';

// Isolate physics from random incidents, reservoir completion and rendering.
const scenario = structuredClone(DRILLING_SCENARIOS[0]);
scenario.layers = [{ ...scenario.layers[0], bottomDepth: 10000, isReservoir: false, fluidType: 'none' }];
scenario.reservoirWaveAmplitude = 0;
scenario.reservoirWaveFrequency = 0;
const percentile = (samples: number[], p: number) => {
  const sorted = [...samples].sort((a, b) => a - b);
  return +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))].toFixed(3);
};

function engineCase(warp: number, deep: boolean) {
  const samples: number[] = [];
  let maxSolves = 0, segments = 0, endMd = 0;
  for (let round = 0; round < 3; round++) {
    const engine = new DrillingPhysicsEngine(scenario);
    engine.equipment.topDrive = true;
    engine.equipment.mudSystem = 'OIL_BASED';
    engine.updateControls({ wob: deep ? 18 : 10 });
    if (deep) {
      const path = jProfile(3600);
      engine.resistancePath.reset(path.stations);
      engine.currentPoint.md = path.tip.md;
      engine.currentPoint.tvd = 500;
      engine.currentPoint.inclination = 90;
      engine.signedInclination = 90;
    }
    engine.update(warp / 60); // warm caches outside measured frames
    const startSolves = engine.resistanceModel.solveCount;
    for (let frame = 0; frame < 600; frame++) {
      const start = performance.now();
      engine.update(warp / 60);
      samples.push(performance.now() - start);
    }
    if (engine.activeIncident !== 'NONE' || engine.telemetry.isCompleted || engine.telemetry.rop <= 0) {
      throw new Error(`Inactive benchmark: ${engine.activeIncident}, ${engine.telemetry.resistanceState}`);
    }
    maxSolves = Math.max(maxSolves, engine.resistanceModel.solveCount - startSolves);
    segments = engine.telemetry.resistanceSegmentCount;
    endMd = engine.currentPoint.md;
  }
  return { warp, deep, frames: samples.length, medianMs: percentile(samples, .5), p95Ms: percentile(samples, .95),
    p99Ms: percentile(samples, .99), fullSolvesPer600Frames: maxSolves, segments, endMd: +endMd.toFixed(1) };
}

const fullPath = jProfile(6000 - jProfile(0).tip.md);
const fullSolver = new ResistanceModel(0);
const input = { wob: 20, mudDensity: 1.2, mudSystem: 'OIL_BASED' as const, rotaryRpm: 95, bha: 'MOTOR' as const };
for (let i = 0; i < 50; i++) fullSolver.solve(fullPath, input);
const fullSamples: number[] = [];
for (let i = 0; i < 300; i++) {
  const start = performance.now();
  fullSolver.solve(fullPath, input);
  fullSamples.push(performance.now() - start);
}
console.log(JSON.stringify({
  cpu: os.cpus()[0]?.model, logicalCpus: os.cpus().length, memoryGiB: +(os.totalmem() / 2 ** 30).toFixed(2),
  node: process.version, note: 'CPU only; no GPU/UI/FPS measurement; power limit not independently verified',
  fullSolve6km: { segments: fullSolver.solve(fullPath, input).segmentCount, iterations: fullSamples.length,
    medianMs: percentile(fullSamples, .5), p95Ms: percentile(fullSamples, .95) },
  frames: [engineCase(1, false), engineCase(100, false), engineCase(5000, false), engineCase(5000, true)],
}, null, 2));
