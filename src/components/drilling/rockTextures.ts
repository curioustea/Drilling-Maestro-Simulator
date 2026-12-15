import type { Layer } from '../../types/drilling.ts';

const tiles = new Map<string, CanvasPattern>();
// One tile covers the same eight metres of rock in every camera.
const TILE_METRES = 8;

/** Reusable decorative tiles, independent of the geology and simulation random source. */
function rockPattern(ctx: CanvasRenderingContext2D, layer: Layer) {
  const kind = /соль|соли|солен|солён|галит/i.test(layer.name) ? 'salt' : layer.pattern;
  const key = kind;
  let pattern = tiles.get(key);
  if (pattern) return pattern;
  const tile = document.createElement('canvas'); tile.width = tile.height = 64;
  const p = tile.getContext('2d')!;
  p.strokeStyle = '#c5d3dd'; p.fillStyle = '#c5d3dd'; p.lineWidth = .7;
  if (kind === 'clay' || kind === 'shale') {
    for (let row = 0; row < 8; row++) {
      const y = row * 8 + 3, x = (row * 17) % 25;
      p.beginPath(); p.moveTo(x, y); p.lineTo(x + 27, y + 1); p.moveTo(x + 38, y); p.lineTo(x + 53, y); p.stroke();
    }
  } else if (kind === 'carbonate') {
    for (let row = 0; row < 4; row++) {
      const y = row * 16; p.beginPath(); p.moveTo(0, y); p.lineTo(64, y);
      for (let x = row % 2 * 16; x < 64; x += 32) { p.moveTo(x, y); p.lineTo(x + 2, y + 16); }
      p.stroke();
    }
  } else if (kind === 'salt') {
    for (let i = 0; i < 8; i++) {
      const x = (i * 23 + 7) % 64, y = (i * 37 + 5) % 64;
      p.beginPath(); p.moveTo(x, y - 3); p.lineTo(x + 4, y); p.lineTo(x, y + 3); p.lineTo(x - 4, y); p.closePath(); p.stroke();
    }
  } else {
    for (let i = 0; i < 38; i++) {
      const x = (i * 29 + 3) % 64, y = (i * 43 + 11) % 64;
      p.fillRect(x, y, i % 4 === 0 ? 2 : 1, 1);
    }
  }
  pattern = ctx.createPattern(tile, 'repeat')!; tiles.set(key, pattern); return pattern;
}

/** Fill the current path. Contacts always come from the actual section geometry. */
export function paintRock(
  ctx: CanvasRenderingContext2D, layer: Layer, alpha: number, textures: boolean,
  originX: number, originY: number, scaleX: number, scaleY: number,
) {
  ctx.save();
  ctx.fillStyle = layer.color; ctx.globalAlpha = alpha; ctx.fill();
  // Forecast zones must not suggest that their actual hidden structure is known.
  const tilePixels = TILE_METRES * Math.min(scaleX, scaleY);
  if (textures && !layer.uncertainInterbed && tilePixels > 8) {
    const pattern = rockPattern(ctx, layer);
    pattern.setTransform(new DOMMatrix([
      scaleX * TILE_METRES / 64, 0, 0, scaleY * TILE_METRES / 64,
      originX, originY + layer.topDepth * scaleY,
    ]));
    // Subpixel symbols fade out on the overview instead of producing a moving moiré.
    ctx.globalAlpha = (layer.isReservoir ? .22 : .13) * Math.min(1, (tilePixels - 8) / 16);
    ctx.fillStyle = pattern; ctx.fill();
  }
  ctx.restore();
}
