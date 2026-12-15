import { t, tx } from "../i18n/index.ts";
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect } from 'react';
import { TrajectoryPoint } from '../types/drilling';

interface LwdGammaTrackProps {
  trajectory: TrajectoryPoint[];
  currentPoint: TrajectoryPoint;
  isLwdActive: boolean;
  onActivateLwd?: () => void;
}

export const LwdGammaTrack: React.FC<LwdGammaTrackProps> = ({
  trajectory,
  currentPoint,
  isLwdActive,
  onActivateLwd,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    // Clear background
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, width, height);

    if (!isLwdActive) {
      // Offline prompt
      ctx.fillStyle = '#64748b';
      ctx.font = '11px Consolas, Liberation Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(tx(t("МОДУЛЬ LWD НЕ УСТАНОВЛЕН")), width / 2, height / 2 - 10);
      ctx.fillStyle = '#f59e0b';
      ctx.fillText(tx(t("Установите LWD в магазине")), width / 2, height / 2 + 10);
      return;
    }

    // Grid: API scale 0 to 150 API
    // Width represents 0 to 150 API
    // Height represents the latest 100 meters of MD or entire well interval
    const minMD = Math.max(0, currentPoint.md - 120);
    const maxMD = Math.max(120, currentPoint.md + 10);

    const apiToX = (api: number) => {
      const clamped = Math.max(0, Math.min(150, api));
      return 35 + (clamped / 150) * (width - 45);
    };

    const mdToY = (md: number) => {
      return 25 + ((md - minMD) / (maxMD - minMD)) * (height - 35);
    };

    // Draw track grid lines
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;

    // API vertical grid lines: 0, 30, 60, 90, 120, 150
    const apiSteps = [0, 30, 60, 90, 120, 150];
    apiSteps.forEach((api) => {
      const x = apiToX(api);
      ctx.beginPath();
      ctx.moveTo(x, 25);
      ctx.lineTo(x, height - 10);
      ctx.stroke();

      // Label at top
      ctx.fillStyle = api === 30 || api === 60 ? '#f59e0b' : '#64748b';
      ctx.font = '9px Consolas, Liberation Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(tx(`${api}`), x, 18);
    });

    // Pay Zone Golden Band: 20 to 50 API
    const xLow = apiToX(20);
    const xHigh = apiToX(50);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
    ctx.fillRect(xLow, 25, xHigh - xLow, height - 35);

    // Horizontal MD depth grid lines every 20 meters
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'right';
    const firstGridMD = Math.ceil(minMD / 20) * 20;
    for (let md = firstGridMD; md <= maxMD; md += 20) {
      const y = mdToY(md);
      ctx.beginPath();
      ctx.strokeStyle = '#1e293b';
      ctx.moveTo(35, y);
      ctx.lineTo(width - 10, y);
      ctx.stroke();

      ctx.fillText(tx(`${md}m`), 30, y + 3);
    }

    // Filter points in view window
    const visiblePoints = trajectory.filter((p) => p.md >= minMD - 10 && p.md <= maxMD);

    if (visiblePoints.length > 1) {
      // Draw Gamma Ray shaded area (shale shading vs clean sand shading)
      ctx.beginPath();
      ctx.moveTo(apiToX(visiblePoints[0].gamma), mdToY(visiblePoints[0].md));

      for (let i = 1; i < visiblePoints.length; i++) {
        const pt = visiblePoints[i];
        ctx.lineTo(apiToX(pt.gamma), mdToY(pt.md));
      }
      // Line to current point
      ctx.lineTo(apiToX(currentPoint.gamma), mdToY(currentPoint.md));

      ctx.strokeStyle = '#10b981'; // Green Gamma curve
      ctx.lineWidth = 2;
      ctx.stroke();

      // Current bit depth marker
      const curY = mdToY(currentPoint.md);
      ctx.strokeStyle = '#f43f5e';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(35, curY);
      ctx.lineTo(width - 10, curY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Bit cursor dot
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(apiToX(currentPoint.gamma), curY, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Header label
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px Consolas, Liberation Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(tx(t("ГК, LWD [API]")), 35, 10);

    // Realtime badge
    ctx.fillStyle = currentPoint.inPayZone ? '#f59e0b' : '#38bdf8';
    ctx.textAlign = 'right';
    ctx.fillText(tx(`${currentPoint.gamma} API`), width - 10, 10);
  }, [trajectory, currentPoint, isLwdActive]);

  return (
    <div className="flex flex-col bg-slate-900/90 rounded-xl border border-slate-800 p-2 overflow-hidden shadow-lg">
      <div className="flex items-center justify-between pb-1.5 border-b border-slate-800/80 px-1">
        <span className="text-[11px] font-semibold text-slate-300 tracking-wide font-mono">{t("ГАММА-КАРОТАЖ (ГК, LWD)")}</span>
        {tx(isLwdActive ? (
          <span className="text-[10px] text-emerald-400 font-mono">ONLINE</span>
        ) : (
          <button
            onClick={onActivateLwd}
            className="text-[10px] text-amber-400 hover:text-amber-300 underline cursor-pointer"
          >{t("ПОДКЛЮЧИТЬ")}</button>
        ))}
      </div>

      <div className="relative w-full h-[180px] mt-1">
        <canvas
          ref={canvasRef}
          width={240}
          height={180}
          className="w-full h-full rounded bg-slate-950 block"
        />
      </div>

      <div className="mt-1 flex items-center justify-between text-[9px] text-slate-400 px-1 font-mono">
        <span className="text-amber-400">{t("■ 20-50: Коллектор")}</span>
        <span className="text-slate-400">{t("■ >75: Глина")}</span>
      </div>
    </div>
  );
};
