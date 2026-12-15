import { t, tx } from "../i18n/index.ts";
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import type { ViewMode } from '../types/drilling';
import { drawDrillingScene, createSceneCache } from './drilling/drillingScene';
import type { CuttingParticle, DrillingScene } from './drilling/drillingScene';
import { advanceAnimation, createAnimationState, getDrillingMotion, GRAPHICS_PRESETS } from './drilling/drillingAnimation';
import type { GraphicsQuality } from './drilling/drillingAnimation';

export interface DrillingCanvas2DProps {
  readScene: () => DrillingScene | null;
  paused: boolean;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  expanded?: boolean;
  onToggleExpand?: () => void;
  showOpenHole?: boolean;
  plannedShoeMd?: number;
  quality: GraphicsQuality;
  onChangeQuality: (quality: GraphicsQuality) => void;
}

export function DrillingCanvas2D({ readScene, paused, viewMode, onChangeViewMode, expanded,
  onToggleExpand, showOpenHole, plannedShoeMd,quality,onChangeQuality }: DrillingCanvas2DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ readScene, paused, viewMode, quality, showOpenHole, plannedShoeMd, revision: 0 });
  // The animation loop survives React updates and reads the current engine directly.
  useLayoutEffect(() => {
    latest.current = { readScene, paused, viewMode, quality, showOpenHole, plannedShoeMd, revision: latest.current.revision + 1 };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let frame = 0, lastTime = 0, drawnRevision = -1;
    let width = canvas.clientWidth, height = canvas.clientHeight, resized = true;
    let lastTarget: DrillingScene['targetSpec'] | undefined;
    let animation = createAnimationState();
    const sceneCache = createSceneCache();
    const particles: CuttingParticle[] = [];
    let emitted = 0, carry = 0;
    // Visual variation never consumes the simulation's random source.
    const noise = (n: number) => ((Math.imul(n + 17, 2654435761) >>> 0) % 1000) / 1000;
    const observer = new ResizeObserver(() => {
      width = canvas.clientWidth; height = canvas.clientHeight; resized = true;
    });
    observer.observe(canvas);
    const render = (now: number) => {
      frame = requestAnimationFrame(render);
      if (document.hidden || width <= 0 || height <= 0) { lastTime = 0; return; }
      const current = latest.current, preset = GRAPHICS_PRESETS[current.quality];
      if (lastTime && now - lastTime < 1000 / preset.fps - .5) return;
      const dt = lastTime ? Math.min(.1, (now - lastTime) / 1000) : 0;
      lastTime = now;
      const scene = current.readScene();
      if (!scene) return;
      const ratio = Math.min(window.devicePixelRatio || 1, preset.pixelRatio);
      const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth; canvas.height = pixelHeight; resized = true;
      }
      if (lastTarget !== scene.targetSpec) {
        lastTarget = scene.targetSpec; animation = createAnimationState(); particles.length = 0; carry = 0; resized = true;
      }
      if (current.paused && !resized && drawnRevision === current.revision) return;
      const motion = getDrillingMotion(scene.controls, scene.telemetry, current.paused, scene.activeIncident, scene.bopClosed, scene.actualFlow);
      advanceAnimation(animation, motion, dt);
      if (!current.paused && !scene.telemetry.isCompleted) {
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i]; p.life += dt;
          p.x -= p.speed * dt * (motion.circulation > 0 ? motion.circulation : .15);
          p.y = p.side * (7.1 + Math.sin(p.life * 3) * .35);
          if (p.life >= 2.4) particles.splice(i, 1);
        }
        carry = motion.cutting ? carry + dt * (current.quality === 'DETAILED' ? 32 : 10) : 0;
        while (carry >= 1) {
          carry--; emitted++;
          if (particles.length < preset.particles) particles.push({ x: -6, y: (emitted % 2 ? -1 : 1) * 7.1, side: emitted % 2 ? -1 : 1, life: 0, speed: 28 + noise(emitted + 3) * 24, size: .9 + noise(emitted + 11) * .9 });
        }
      }
      if (particles.length > preset.particles) particles.length = preset.particles;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawDrillingScene(ctx, width, height, { ...scene, showOpenHole: current.showOpenHole, plannedShoeMd: current.plannedShoeMd },
        current.viewMode, animation, motion, particles, preset.textures, sceneCache);
      drawnRevision = current.revision; resized = false;
    };
    frame = requestAnimationFrame(render);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, []);

  return <div className="relative w-full h-full overflow-hidden bg-slate-950">
    <canvas ref={canvasRef} className="w-full h-full block cursor-crosshair" aria-label={t("Геологический разрез и траектория скважины")}/>
    <div className="drill-view-switch absolute top-3 left-3 flex flex-wrap items-center gap-1 p-1 bg-slate-950/90 rounded-lg border border-slate-700/70 z-10 shadow-lg font-mono text-[11px]" role="group" aria-label={t("Вид разреза")}>
      {tx(([['OVERVIEW', t("Разрез"), t("Общий разрез")], ['APPROACH_ZOOM', t("К цели"), t("Зум к цели")], ['GEOSTEERING', t("Геонавигация"), t("Геонавигация")]] as const).map(([value, label, description]) =>
        <button key={value} onClick={() => onChangeViewMode(value)} aria-pressed={viewMode === value} aria-label={tx(description)} title={tx(description)}
          className={'px-2.5 py-1 rounded transition-colors cursor-pointer ' + (viewMode === value ? 'bg-amber-400 text-slate-950 font-bold shadow-sm' : 'text-slate-300 hover:text-white')}>{tx(label)}</button>))}
      {tx(onToggleExpand && viewMode === 'OVERVIEW' && <button onClick={onToggleExpand} aria-expanded={expanded}
        title={tx(expanded ? t("Вернуть пульт бурения") : t("Развернуть общий разрез на всю ширину"))}>
        {tx(expanded ? t("Вернуть пульт") : t("Развернуть"))}
      </button>)}
    </div>
    <label className="drill-graphics-control absolute bottom-1 left-3 flex items-center gap-2" title={t("Детализация геологического разреза и анимации")}>{t("Графика")}<select aria-label={t("Детализация графики")} value={quality} onChange={e => onChangeQuality(e.target.value as GraphicsQuality)} className="bg-slate-900 text-slate-200 rounded px-1 py-0.5 cursor-pointer">
        <option value="DETAILED">{t("Детально")}</option><option value="ECONOMY">{t("Экономно")}</option>
      </select>
    </label>
  </div>;
}
