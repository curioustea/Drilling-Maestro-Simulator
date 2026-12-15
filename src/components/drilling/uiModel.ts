import { t } from "../../i18n/index.ts";
import type { BhaType, KpiProgress, Layer, SteeringMode, WellTargetSpec } from '../../types/drilling';
import { getProjectPressure } from '../../simulation/pressureModel.ts';

export function getPayProgress(kpi: KpiProgress | undefined, target: WellTargetSpec | undefined, fallbackTarget: number) {
  const planned = Math.max(1, target?.targetHorizontalMD ?? fallbackTarget);
  const total = Math.max(0, kpi?.totalDrilledInReservoirWindow ?? 0);
  const saturated = Math.max(0, kpi?.effectivePayLength ?? 0);
  return { planned, total, saturated, percent: Math.min(100, saturated / planned * 100) };
}

export function getMudWindow(layer: Layer) {
  return getProjectPressure(layer) ?? { lower: Math.max(layer.collapseGrad, layer.porePressureGrad), upper: layer.fracGrad };
}

export function getSteeringEquipment(mode: SteeringMode, bha: BhaType) {
  const installed = mode === 'SLIDE' ? bha === 'MOTOR' : mode === 'RSS' && bha === 'RSS';
  const label = mode === 'SLIDE' ? t("Слайд") : mode === 'RSS' ? t("РУС") : t("Ротор");
  const equipment = bha === 'MOTOR' ? t("ВЗД") : t("РУС");
  return { installed, label, title: installed ? t("{0} — в КНБК: {1}", label, equipment) : mode === 'ROTARY' ? t("Ротор — вращение всей колонны") : t("{0} — для смены КНБК потребуется СПО", label) };
}
