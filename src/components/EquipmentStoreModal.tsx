import { t, tx } from "../i18n/index.ts";
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { GAME_FEATURES } from '../config/features';
import { EquipmentState, Financials } from '../types/drilling';
import { X, Check, Zap, Gauge, Compass, ShieldCheck, Droplets, Layers } from 'lucide-react';

interface EquipmentStoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  equipment: EquipmentState;
  financials: Financials;
  onPurchase: (item: string, cost: number) => void;
}

export const EquipmentStoreModal: React.FC<EquipmentStoreModalProps> = ({
  isOpen,
  onClose,
  equipment,
  financials,
  onPurchase,
}) => {
  if (!isOpen) return null;

  const budgetRemaining = financials.budget - financials.totalCost;

  const items = [
    {
      id: 'topDrive',
      name: t("Система верхнего привода (TDS / СВП)"),
      category: t("Оборудование буровой"),
      description: t("Повышает предел момента с 28 до 38 кН·м и даёт множитель ROP ×1.15. Шанс освобождения при расхаживании прихваченной колонны — 45% вместо 25%."),
      cost: 380000,
      owned: equipment.topDrive,
      icon: Zap,
    },
    {
      id: 'lwd',
      name: t("Комплекс LWD (Гамма-каротаж онлайн)"),
      category: t("Телеметрия и каротаж"),
      description: t("Отображает естественную радиоактивность пластов в реальном времени. Критически необходим для точной геонавигации в продуктивном пласте."),
      cost: 240000,
      owned: equipment.lwd,
      icon: Gauge,
    },
    {
      id: 'rss',
      name: t("Роторная управляемая система (РУС / RSS)"),
      category: t("КНБК наклонного бурения"),
      description: t("Управление углом до 110° при вращении колонны. После покупки установите РУС вместо ВЗД через СПО. Вращение улучшает передачу нагрузки, но требует момента на трение колонны."),
      cost: 580000,
      owned: equipment.rss,
      icon: Compass,
    },
    {
      id: 'bitPremium',
      name: t("Премиальное PDC-долото с резцами повышенной стойкости"),
      category: t("Породоразрушающий инструмент"),
      description: t("Множитель соответствия долота породе — ×1.25 при совпадении с рекомендуемым типом, иначе ×1.20. Отдельного снижения износа в текущей модели нет."),
      cost: 55000,
      owned: equipment.bitType === 'PDC_PREMIUM',
      icon: ShieldCheck,
    },
    {
      id: 'oilBasedMud',
      name: t("Раствор на углеводородной основе (РУО)"),
      category: t("Буровые растворы"),
      description: t("Снижает коэффициент трения о стенки на 38%: улучшает передачу нагрузки и уменьшает момент сопротивления. Вес колонны, разрушение породы и граница обвалов рассчитываются отдельно."),
      cost: 140000,
      owned: equipment.mudSystem === 'OIL_BASED',
      icon: Droplets,
    },
    {
      id: 'barite5t',
      name: t("Партия утяжелителя: Микробарит (+5 000 кг)"),
      category: t("Химреагенты"),
      description: t("Пополнение запаса барита на буровой для экстренного утяжеления раствора при угрозе ГНВП."),
      cost: 8500,
      owned: false, // consumable
      icon: Layers,
    },
  ];

  return (
    <div className="dm-modal-backdrop fixed inset-0 z-50 flex items-center justify-center">
      <div role="dialog" aria-modal="true" aria-label={t("Магазин оборудования")} className="dm-modal dm-medium w-full overflow-hidden flex flex-col">
        {/* Header */}
        <div className="dm-modal-header">
          <div>
            <h2 className="text-base font-bold text-slate-100 font-mono tracking-tight">{t("Магазин технологий и оборудования")}</h2>
            <p className="text-xs text-slate-400 mt-0.5">{t("Модернизация буровой установки · игра на паузе")}</p>
          </div>
          <button
            aria-label={t("Закрыть магазин")}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Budget Ribbon */}
        <div className="px-4 py-2.5 bg-slate-950 border-b border-slate-800/80 flex items-center justify-between text-xs font-mono">
          <span className="text-slate-400">{t("Доступный бюджет скважины:")}</span>
          <span
            className={`font-bold tabular-nums text-sm w-[140px] text-right shrink-0 ${
              budgetRemaining < 300000 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            ${tx(Math.round(budgetRemaining).toLocaleString('en-US'))}
          </span>
        </div>

        {/* Items List */}
        <div className="dm-modal-body p-5 space-y-3">
          {tx(items.filter(item => item.id !== 'lwd' || GAME_FEATURES.gammaLog).map((item) => {
            const Icon = item.icon;
            const canAfford = budgetRemaining >= item.cost;
            return (
              <div
                key={item.id}
                className="p-3.5 rounded-xl bg-slate-850/80 border border-slate-800 flex items-start justify-between gap-4 transition-colors hover:border-slate-700"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="p-2.5 rounded-lg bg-slate-800 text-amber-400 shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-slate-100">{tx(item.name)}</span>
                      <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wide">
                        {tx(item.category)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      {tx(item.description)}
                    </p>
                    <div className="mt-2 text-xs font-mono font-semibold text-amber-400 tabular-nums">
                      ${tx(Math.round(item.cost).toLocaleString('en-US'))}
                    </div>
                  </div>
                </div>

                <div className="shrink-0 self-center">
                  {tx(item.owned ? (
                    <span className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold font-mono">
                      <Check className="w-3.5 h-3.5" /> {tx(item.id === 'rss' && equipment.installedBha !== 'RSS' ? t("ПРИОБРЕТЕНО") : t("УСТАНОВЛЕНО"))}
                    </span>
                  ) : (
                    <button
                      disabled={!canAfford}
                      onClick={() => onPurchase(item.id, item.cost)}
                      className={`px-4 py-2 rounded-lg text-xs font-bold font-mono transition-colors cursor-pointer ${
                        canAfford
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {tx(canAfford ? t("ПРИОБРЕСТИ") : t("НЕДОСТАТОЧНО СРЕДСТВ"))}
                    </button>
                  ))}
                </div>
              </div>
            );
          }))}
        </div>
      </div>
    </div>
  );
};
