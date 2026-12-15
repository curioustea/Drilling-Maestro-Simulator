import type { LocationScenario } from '../types/drilling';
import { YUGRA_SCENARIO } from './scenarios/yugra.ts';
import { TATARSTAN_SCENARIO } from './scenarios/tatarstan.ts';
import { YAMAL_SCENARIO } from './scenarios/yamal.ts';
import { EAST_SIBERIA_SCENARIO } from './scenarios/eastSiberia.ts';
import { YAMAL_COAST_SCENARIO } from './scenarios/yamalCoast.ts';
import { TAYMYR_SCENARIO } from './scenarios/taymyr.ts';

export const DRILLING_SCENARIOS: LocationScenario[] = [YUGRA_SCENARIO, TATARSTAN_SCENARIO,
  YAMAL_SCENARIO, EAST_SIBERIA_SCENARIO, YAMAL_COAST_SCENARIO, TAYMYR_SCENARIO];
