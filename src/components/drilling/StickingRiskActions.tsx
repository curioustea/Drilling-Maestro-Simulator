import { t } from "../../i18n/index.ts";
import React from 'react';
import type { DrillingConsoleProps } from './drillingProps';

type RiskProps = Pick<DrillingConsoleProps, 'currentLayer' | 'scenario' | 'controls' | 'telemetry' | 'bopClosed' | 'activeIncident' | 'onWorkString' | 'onUpdateControls'>;

export function StickingRiskActions({ p, onContinue }: { p: RiskProps; onContinue: () => void }) {
  const layer = p.currentLayer ?? p.scenario.layers[0];
  const canWork = !p.telemetry.isCompleted && !p.bopClosed && p.activeIncident === 'NONE'
    && p.controls.pumpsRunning && p.controls.flowRate >= layer.optimalParams.optimalFlow[0];
  const buttonClass = 'px-2 py-1 rounded border border-slate-600 bg-slate-800 text-slate-100 text-xs cursor-pointer disabled:opacity-40';
  return <>
    <p>{t("Слайд можно продолжить, принимая риск прихвата. После закрытия предупреждения ускорение выбираете вы; процент риска остаётся на пульте.")}</p>
    <p>{t("Профилактическая проработка — 10 минут вращения с промывкой без углубления. Затем восстанавливаются прежние режим, нагрузка и направление. Нужны включённые насосы и рекомендуемый расход.")}</p>
    <div className="drill-actions flex flex-wrap gap-2">
      <button className={buttonClass} onClick={onContinue}>{t("Продолжить с риском")}</button>
      <button className={buttonClass} disabled={!canWork} onClick={() => { p.onWorkString(); onContinue(); }}>{t("Проработка · 10 мин")}</button>
      <button className={buttonClass} onClick={() => { p.onUpdateControls({ steeringMode: 'ROTARY', rpm: Math.max(60, p.controls.rpm) }); onContinue(); }}>{t("Перейти на ротор")}</button>
    </div>
  </>;
}
