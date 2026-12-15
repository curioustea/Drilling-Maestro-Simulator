import { t, tx } from "../i18n/index.ts";
import type { TrajectoryPoint } from '../types/drilling';
import type { WellReport } from './reporting';

/** Equal horizontal and vertical scales; margins are 10% of each image dimension. */
export function getProfileViewport(points: Pick<TrajectoryPoint, 'east' | 'tvd'>[]) {
  const valid = [{ east: 0, tvd: 0 }, ...points.filter(p => Number.isFinite(p.east) && Number.isFinite(p.tvd))];
  const minEast = Math.min(...valid.map(p => p.east)), maxEast = Math.max(...valid.map(p => p.east));
  const minTvd = Math.min(...valid.map(p => p.tvd)), maxTvd = Math.max(...valid.map(p => p.tvd));
  const worldWidth = Math.max(20, maxEast - minEast), worldHeight = Math.max(20, maxTvd - minTvd);
  const aspect = Math.max(.48, Math.min(2, worldWidth / worldHeight));
  const width = aspect >= 1 ? 1600 : Math.round(1600 * aspect);
  const height = aspect >= 1 ? Math.round(1600 / aspect) : 1600;
  const scale = Math.min(width * .8 / worldWidth, height * .8 / worldHeight);
  const originX = width / 2 - (minEast + maxEast) / 2 * scale;
  const originY = height / 2 - (minTvd + maxTvd) / 2 * scale;
  return { width, height, scale, originX, originY, minEast, maxEast, minTvd, maxTvd };
}

export function createProfileImage(report: WellReport): string {
  const v = getProfileViewport(report.trajectory);
  const canvas = document.createElement('canvas'); canvas.width = v.width; canvas.height = v.height;
  const ctx = canvas.getContext('2d'); if (!ctx) return '';
  const x = (east: number) => v.originX + east * v.scale, y = (tvd: number) => v.originY + tvd * v.scale;
  ctx.fillStyle = '#080e1a'; ctx.fillRect(0, 0, v.width, v.height);
  ctx.save(); ctx.beginPath(); ctx.rect(v.width * .08, v.height * .08, v.width * .86, v.height * .84); ctx.clip();
  for (const layer of report.scenario.layers) {
    ctx.globalAlpha = .2; ctx.fillStyle = layer.color;
    ctx.fillRect(v.width * .08, y(layer.topDepth), v.width * .86, (layer.bottomDepth - layer.topDepth) * v.scale);
    const labelY = Math.max(v.height * .08 + 20, y(layer.topDepth) + 20);
    if (y(layer.bottomDepth) > v.height * .08 && labelY < v.height * .92) {
      ctx.globalAlpha = .85; ctx.fillStyle = '#a9b8ce'; ctx.font = '13px sans-serif';
      ctx.fillText(tx(layer.name), v.width * .1, labelY, v.width * .76);
    }
  }
  ctx.restore();
  ctx.font = '15px sans-serif'; ctx.textAlign = 'left';
  const gridStep = Math.max(50, Math.ceil((v.maxTvd - v.minTvd) / 8 / 50) * 50);
  ctx.lineWidth = 1;
  for (let depth = Math.ceil(v.minTvd / gridStep) * gridStep; depth <= v.maxTvd; depth += gridStep) {
    ctx.strokeStyle = '#26354b'; ctx.beginPath(); ctx.moveTo(v.width * .08, y(depth)); ctx.lineTo(v.width * .94, y(depth)); ctx.stroke();
    ctx.fillStyle = '#a9b8ce'; ctx.fillText(tx(t("{0} м", depth)), 8, y(depth) - 5);
  }
  ctx.strokeStyle = '#42536e'; ctx.beginPath(); ctx.moveTo(x(0), v.height * .08); ctx.lineTo(x(0), v.height * .9); ctx.stroke();
  for (let east = Math.ceil(v.minEast / gridStep) * gridStep; east <= v.maxEast; east += gridStep) {
    ctx.fillStyle = '#a9b8ce'; ctx.fillText(tx(t("{0} м", east)), x(east) - 15, v.height * .94);
  }
  const points = [{ ...report.trajectory[0], east: 0, tvd: 0 }, ...report.trajectory];
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#15273b'; ctx.lineWidth = 11; ctx.beginPath();
  points.forEach((p, i) => i ? ctx.lineTo(x(p.east), y(p.tvd)) : ctx.moveTo(x(p.east), y(p.tvd))); ctx.stroke();
  for (let i = 1; i < points.length; i++) {
    ctx.beginPath(); ctx.moveTo(x(points[i - 1].east), y(points[i - 1].tvd)); ctx.lineTo(x(points[i].east), y(points[i].tvd));
    ctx.strokeStyle = points[i].inPayZone ? '#54d4a6' : '#e9eef8'; ctx.lineWidth = 5; ctx.stroke();
  }
  ctx.fillStyle = '#ffb425'; ctx.beginPath(); ctx.arc(x(report.point.east), y(report.point.tvd), 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e9eef8'; ctx.font = 'bold 20px sans-serif'; ctx.fillText(tx(t("Фактический профиль · скважина №{0}", report.target.wellNumber.replace(/^№\s*/, ''))), v.width * .08, 35, v.width * .84);
  ctx.font = '15px sans-serif'; ctx.fillStyle = '#a9b8ce'; ctx.fillText(tx(report.scenario.name), v.width * .08, 60, v.width * .84);
  ctx.fillStyle = '#54d4a6'; ctx.fillText(tx(t("Зелёный — насыщенная часть пласта")), v.width * .08, v.height - 28, v.width * .84);
  ctx.fillStyle = '#a9b8ce'; ctx.fillText(tx(t("Отход: запад ← 0 → восток · TVD вниз · масштабы осей одинаковые")), v.width * .08, v.height - 7, v.width * .84);
  return canvas.toDataURL('image/png');
}
