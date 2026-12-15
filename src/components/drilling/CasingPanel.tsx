import { t, tx, numberLocale } from "../../i18n/index.ts";
import React from 'react';
import { estimateCasingOperation, holeDiameter } from '../../simulation/wellHydraulics';
import type { DrillingConsoleProps } from './drillingProps';

type CasingOperation = ReturnType<NonNullable<DrillingConsoleProps['getCasingOperation']>>;
const format = (value: number, digits = 0) => value.toLocaleString(numberLocale(), {
  minimumFractionDigits: digits, maximumFractionDigits: digits,
});
const diameter = (metres: number) => 'Ø' + format(metres * 1000, 1) + t(" мм");

export function CasingPanel({ p, operation, prepared, onPrepare, onCancel, onConfirm, previewMd, onOpenPlanner, onOpenReport }: {
  p: DrillingConsoleProps;
  operation: CasingOperation;
  prepared: boolean;
  onPrepare: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  previewMd?: number;
  onOpenPlanner?: () => void;
  onOpenReport?: () => void;
}) {
  const well = p.hydraulics!;
  const shoe = well.casing.at(-1)!;
  const depth = p.currentPoint.md;
  const comparisonMd = previewMd ?? depth;
  const estimate = operation && previewMd !== undefined ?
    estimateCasingOperation(operation.casing, previewMd, p.scenario.dayRate) : undefined;
  const actionBlocked = !!operation?.reason || !p.onRunCasing;
  return <div className="drill-casing">
    {tx(onOpenPlanner && <div className="drill-casing-plan-access">
      <button onClick={onOpenPlanner} aria-pressed={previewMd !== undefined}>{t("График давлений")}</button>
      {tx(p.plannedCasingMd !== undefined && <small>{t("План · ")}{tx(format(p.plannedCasingMd))}{t(" м MD")}</small>)}
    </div>)}
    <div className="drill-casing-comparison">
      <section className="drill-casing-card">
        <h2>{t("Сейчас")}</h2>
        <div className="drill-casing-depth"><b>{tx(format(shoe.md))}</b> <small>{t("м MD")}</small></div>
        <p>{t("Башмак ")}{tx(diameter(shoe.outsideM))}</p>
        <dl>
          <div><dt>{t("Открытый ствол")}</dt><dd>{tx(depth > shoe.md ? format(shoe.md) + '–' + format(depth) + t(" м MD") : t("0 м"))}</dd></div>
          <div><dt>{t("Долото")}</dt><dd>{tx(diameter(holeDiameter(well)))}</dd></div>
        </dl>
      </section>
      {tx(operation && <section className="drill-casing-card is-planned">
        <h2>{t("После спуска")}</h2>
        <div className="drill-casing-depth"><b>{tx(format(comparisonMd))}</b> <small>{t("м MD")}</small></div>
        <p>{t("Башмак ")}{tx(diameter(operation.casing.outsideM))}</p>
        <dl>
          <div><dt>{t("Следующий интервал бурения")}</dt><dd>{t("Ниже ")}{tx(format(comparisonMd))}{t(" м MD")}</dd></div>
          <div><dt>{t("Долото")}</dt><dd>{tx(diameter(operation.casing.nextBitM))}</dd></div>
          {tx(estimate && <div><dt>{t("Оценка спуска")}</dt><dd>{tx(format(estimate.hours, 1))}{t(" ч · $")}{tx(format(Math.round(estimate.cost)))}</dd></div>)}
        </dl>
      </section>)}
    </div>
    {tx(operation ? <section className="drill-casing-operation" aria-label={t("Спуск и цементирование")}>
      {tx(previewMd !== undefined && <h2>{t("Операция на забое ")}{tx(format(depth, 1))}{t(" м MD")}</h2>)}
      <dl className="drill-casing-estimate">
        <div><dt>{t("Время операции")}</dt><dd><b>{tx(format(operation.hours, 1))}</b>{t(" ч")}</dd></div>
        <div><dt>{t("Стоимость")}</dt><dd><b>${tx(format(Math.round(operation.cost)))}</b></dd></div>
      </dl>
      {tx(operation.reason ? <p className="drill-operation-alert">{tx(operation.reason)}</p> :
        <small>{tx(prepared ? t("После подъёма инструмента колонна будет спущена на забой и зацементирована.") :
          t("Глубина спуска соответствует текущему забою."))}</small>)}
      <div className="drill-casing-actions">
        <button className="drill-primary-action" disabled={actionBlocked} onClick={prepared ? onConfirm : onPrepare}>
          {tx(prepared ? t("Подтвердить спуск и цементирование") : t("Подготовить спуск на ") + format(depth) + t(" м"))}
        </button>
        {tx(prepared && <button onClick={onCancel}>{t("Отмена")}</button>)}
        {tx(operation.reason && !p.completionIssue && !p.telemetry.isCompleted && onOpenReport && <button onClick={onOpenReport}>{t("Открыть отчёт")}</button>)}
      </div>
    </section> : <p className="drill-casing-empty">{t("Все колонны по программе спущены.")}</p>)}
    <section className="drill-casing-installed">
      <h2>{t("Спущенные обсадные колонны")}</h2>
      <ul>{tx(well.casing.map(column => <li key={column.md}>
        <span>{tx(diameter(column.outsideM))}</span><b>{tx(format(column.md))}{t(" м MD")}</b>
      </li>))}</ul>
    </section>
  </div>;
}
