import { DrillingPhysicsEngine } from './physicsEngine.ts';
import { GAS_TRAINING } from './scenarios/casingTraining.ts';

// Shared by the manual and the guided demonstration. Always an independent well.
export function practiceWell(mode: 'open'|'closed'|'choke', seconds = 100) {
  const program = GAS_TRAINING.hydraulics!;
  const layers = GAS_TRAINING.layers.map(layer => ({ ...layer,
    porePressureGrad: layer.fluidType === 'gas' ? 1.55 : layer.porePressureGrad,
    pressurePrognosis: { ...layer.pressurePrognosis!, porePressureGrad: layer.fluidType === 'gas' ? 1.55 : layer.porePressureGrad, fracGrad: 2.28 },
    collapseGrad: Math.min(layer.collapseGrad, 1.45), lossOnsetGrad: 2.20,
  }));
  const scenario = { ...GAS_TRAINING, layers, hydraulics: { ...program, startingDepth: 1205, initialDensity: 1.52,
    surfaceCasing: { ...program.surfaceCasing, shoeIntegrityDensity: 2.20 } } };
  const engine = new DrillingPhysicsEngine(scenario, 42, { purpose: 'DEVELOPMENT', profile: 'J_SHAPE' });
  engine.updateControls({ wob: 0, pumpsRunning: false, flowRate: 15 });
  engine.update(seconds);
  if (mode !== 'open') {
    engine.closeBop();
    engine.update(220);
  }
  if (mode === 'choke') {
    engine.setControlledCirculation(true);
    engine.updateControls({ pumpsRunning: true });
  }
  return engine;
}
