import type { IncidentType, ResistanceState, TimeWarp } from '../../types/drilling.ts';

export interface StickingWarningState { issued: boolean; open: boolean }

export const createStickingWarning = (): StickingWarningState => ({ issued: false, open: false });
export const dismissStickingWarning = (state: StickingWarningState): StickingWarningState => ({ ...state, open: false });

/** One advisory per well; actual incidents retain their separate stop handling. */
export function advanceDrillingWarnings(state: StickingWarningState, input: {
  risk: number; incident: IncidentType; resistance: ResistanceState; completed: boolean; timeWarp: TimeWarp;
  controlledWashout?: boolean;
}) {
  if (input.completed) return { state: dismissStickingWarning(state), timeWarp: input.timeWarp };
  if (input.controlledWashout && (input.incident === 'KICK' || input.incident === 'CAVING' || input.incident === 'MUD_LOSS' || input.incident === 'NONE')) {
    return { state: dismissStickingWarning(state), timeWarp: input.timeWarp };
  }
  const stopped = input.incident !== 'NONE' || ['AXIAL_STALL', 'ROTARY_STALL', 'MOTOR_STALL'].includes(input.resistance);
  if (stopped) return { state: dismissStickingWarning(state), timeWarp: input.timeWarp > 10 ? 1 as TimeWarp : input.timeWarp };
  if (!state.issued && input.risk >= 40) {
    return { state: { issued: true, open: true }, timeWarp: input.timeWarp > 10 ? 10 as TimeWarp : input.timeWarp };
  }
  return { state: input.risk < 40 ? dismissStickingWarning(state) : state, timeWarp: input.timeWarp };
}
