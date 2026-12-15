/** Temporarily unavailable features. Preserve their code for later iterations. */
export const GAME_FEATURES = {
  gammaLog: false, // Visual geology currently provides everything needed for steering.
  audio: false, // Sound design is postponed; do not create an AudioContext yet.
} as const;
