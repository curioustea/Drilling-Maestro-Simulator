import { t, tx } from "../../i18n/index.ts";
import type { LocationScenario, ReservoirBounds, ReservoirSection } from '../../types/drilling.ts';
import { getLayerBounds } from '../../simulation/layerGeometry.ts';
import { getReefExtent } from '../../simulation/reefGeometry.ts';
import { paintRock } from './rockTextures.ts';

/** Draw the same bounded reef section in overview, approach and geosteering. */
export function drawReefSection(
  ctx: CanvasRenderingContext2D, scenario: LocationScenario,
  width: number, height: number, originX: number, originY: number, scaleX: number, scaleY: number,
  boundsAt: (east: number) => ReservoirBounds,
  textures = true,
) {
  const reef = scenario.reef!;
  const target = scenario.layers.find(layer => layer.isReservoir)!;
  const extent = getReefExtent(reef);
  const left = Math.max(0, originX + extent.left * scaleX);
  const right = Math.min(width, originX + extent.right * scaleX);
  const labels: { name: string; x: number; y: number; target?: boolean }[] = [];
  const samples = (from: number, to: number) => {
    const xs = [from];
    for (let x = from + 6; x < to; x += 6) xs.push(x);
    xs.push(to); return xs;
  };
  const fill = (from: number, to: number, at: (x: number) => ReservoirSection, layer: typeof target, alpha: number) => {
    if (to <= from) return;
    const xs = samples(from, to);
    ctx.beginPath();
    xs.forEach((x, i) => { const y = originY + at(x).top * scaleY; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    for (const x of xs.slice().reverse()) ctx.lineTo(x, originY + at(x).bottom * scaleY);
    ctx.closePath(); paintRock(ctx, layer, alpha, textures, originX, originY, scaleX, scaleY);
  };
  const sections = new Map<number, ReservoirBounds>();
  const sectionAt = (x: number) => {
    let bounds = sections.get(x);
    if (!bounds) { bounds = boundsAt((x - originX) / scaleX); sections.set(x, bounds); }
    return bounds;
  };
  // The depositional reef-bearing interval continues between reefs as thin non-target rock.
  fill(0, width, x => { const b = sectionAt(x); return { top: b.grossTop!, bottom: b.grossBottom! }; }, reef.interReefLayer, .4);
  for (const layer of scenario.layers) {
    const member = reef.memberLayerIds.includes(layer.id);
    const from = member ? left : 0, to = member ? right : width;
    if (to <= from) continue;
    const at = (x: number) => getLayerBounds(layer, target, sectionAt(x), reef);
    fill(from, to, at, layer, layer.isReservoir ? .5 : layer.uncertainInterbed ? .08 : .3);
    ctx.beginPath();
    samples(from, to).forEach((x, i) => { const y = originY + at(x).top * scaleY; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.strokeStyle = layer.isReservoir ? '#eeb342' : 'rgba(148,163,184,.22)';
    ctx.lineWidth = layer.isReservoir ? 2 : 1;
    ctx.setLineDash(layer.uncertainInterbed ? [6, 5] : []); ctx.stroke(); ctx.setLineDash([]);
    if (layer.isReservoir) {
      ctx.beginPath();
      samples(from, to).forEach((x, i) => { const y = originY + at(x).bottom * scaleY; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.strokeStyle = '#65bef4'; ctx.lineWidth = 1; ctx.setLineDash([5, 5]); ctx.stroke(); ctx.setLineDash([]);
    }
    const anchor = member ? Math.max(from, Math.min(to, originX + reef.centerEast * scaleX)) : Math.min(width, 20);
    const b = at(anchor), y = originY + b.top * scaleY;
    if (y > 46 && y < height - 24 && (layer.isReservoir || layer.uncertainInterbed || (b.bottom - b.top) * scaleY >= 20)) {
      labels.push({ name: layer.isReservoir ? `★ ${layer.name}` : layer.name,
        x: member ? Math.max(10, Math.min(from + 8, width - 300)) : 10, y: y + 15, target: layer.isReservoir });
    }
  }
  const middle = sectionAt(width / 2);
  if (middle.exists === false) {
    const y = originY + middle.grossTop! * scaleY + 15;
    if (y > 60 && y < height - 20) labels.push({ name: reef.interReefLayer.name, x: 10, y });
  }
  let lastY = -Infinity;
  for (const label of labels.sort((a,b) => a.y - b.y)) {
    if (!label.target && label.y - lastY < 20) continue;
    ctx.font = label.target ? 'bold 10px Consolas, Liberation Mono, monospace' : '9px Consolas, Liberation Mono, monospace';
    const labelWidth = Math.min(width - label.x - 10, ctx.measureText(tx(label.name)).width + 12);
    ctx.fillStyle = '#101a2be8'; ctx.fillRect(label.x, label.y - 11, labelWidth, 17);
    ctx.fillStyle = label.target ? '#fbbf24' : '#b6c1cf'; ctx.fillText(tx(label.name), label.x + 5, label.y, labelWidth - 10);
    lastY = label.y;
  }
  for (const east of [extent.left, extent.right]) {
    const x = originX + east * scaleX;
    if (x < 5 || x > width - 5) continue;
    const b = boundsAt(east), top = originY + b.grossTop! * scaleY, bottom = originY + b.grossBottom! * scaleY;
    if (bottom < 45 || top > height - 10) continue;
    ctx.strokeStyle = '#fbbf2480'; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(x, top - 14); ctx.lineTo(x, bottom + 12); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = 'bold 9px Consolas, Liberation Mono, monospace'; ctx.fillStyle = '#e7c581';
    ctx.fillText(tx(t("КРАЙ РИФА")), Math.max(8, Math.min(width - 100, x + 6)), Math.max(62, top - 18));
  }
}
