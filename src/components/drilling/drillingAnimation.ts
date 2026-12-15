import type { DrillingControls, DrillingTelemetry, IncidentType } from '../../types/drilling.ts';

export type GraphicsQuality = 'DETAILED' | 'ECONOMY';
export const DRILLING_COLORS = { mud: '#64c9f4', cuttings: '#c3cbd0', pay: '#eeb84e' } as const;
export const GRAPHICS_PRESETS = {
  DETAILED: { fps: 60, pixelRatio: 2, particles: 90, textures: true },
  ECONOMY: { fps: 30, pixelRatio: 1, particles: 24, textures: false },
} as const;

export interface DrillingMotion {
  bitRpm: number;
  stringRpm: number;
  circulation: number;
  cutting: boolean;
  advancing: boolean;
}

/** Screen motion uses real seconds: acceleration must not turn the bit into a strobe. */
export function getDrillingMotion(
  controls: DrillingControls, telemetry: DrillingTelemetry,
  paused: boolean, incident: IncidentType, bopClosed: boolean, actualFlow?: number,
): DrillingMotion {
  const stopped = paused || telemetry.isCompleted;
  const broken = incident === 'PIPE_BREAK';
  const blocked = broken || incident === 'STICKING' || bopClosed;
  const flow = actualFlow ?? (!bopClosed && controls.pumpsRunning && controls.flowRate > 5 ? controls.flowRate : 0);
  const circulation = !stopped && !broken && controls.pumpsRunning ? Math.min(1, flow / 55) : 0;
  const stringRpm = !stopped && !blocked && controls.steeringMode !== 'SLIDE'
    && controls.rotaryRunning && !telemetry.torqueOverload ? controls.rpm : 0;
  const bitRpm = controls.steeringMode === 'SLIDE'
    ? (!blocked && circulation > 0 && !telemetry.motorStalled ? 65 : 0) : stringRpm;
  return { bitRpm, stringRpm, circulation,
    cutting: !stopped && !blocked && bitRpm > 0 && circulation > 0 && telemetry.rop > 0,
    advancing: !stopped && !blocked && telemetry.rop > 0 };
}

export interface AnimationState { bitAngle: number; stringAngle: number; flow: number; hoist: number }
export const createAnimationState = (): AnimationState => ({ bitAngle: 0, stringAngle: 0, flow: 0, hoist: 0 });

export function advanceAnimation(state: AnimationState, motion: DrillingMotion, seconds: number) {
  const dt = Math.max(0, Math.min(.1, seconds));
  const turn = Math.PI * 2;
  state.bitAngle = (state.bitAngle + motion.bitRpm / 60 * turn * dt) % turn;
  state.stringAngle = (state.stringAngle + motion.stringRpm / 60 * turn * dt) % turn;
  state.flow = (state.flow + motion.circulation * dt * 30) % 24;
  state.hoist = (state.hoist + (motion.advancing ? dt : 0)) % turn;
}
