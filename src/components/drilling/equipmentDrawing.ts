import { tx } from "../../i18n/index.ts";
import type { BhaType,WellPurpose } from '../../types/drilling.ts';
import { DRILLING_COLORS } from './drillingAnimation.ts';
import type { AnimationState, DrillingMotion } from './drillingAnimation.ts';
import type { BhaSpine, SpinePoint } from './bhaGeometry.ts';

/** Short drawing sections follow the borehole; this is a visual fit, not a mechanical flexibility model. */
export function drawBha(
  ctx: CanvasRenderingContext2D, spine: BhaSpine, scale: number,
  bha: BhaType, motion: DrillingMotion, animation: AnimationState,
  coreBarrel=false,
) {
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  const band = (near: number, far: number, width: number, paint: string | CanvasGradient, offset = 0) => {
    const start = near * scale, end = Math.min(far * scale, spine.length);
    if (end <= start) return;
    ctx.beginPath();
    const count = Math.max(1, Math.ceil((end - start) / (2 * scale)));
    for (let i = 0; i <= count; i++) {
      const p = spine.at(start + (end - start) * i / count);
      const x = p.x - Math.sin(p.angle) * offset * scale;
      const y = p.y + Math.cos(p.angle) * offset * scale;
      if (i) ctx.lineTo(x,y); else ctx.moveTo(x,y);
    }
    ctx.strokeStyle = paint; ctx.lineWidth = width * scale; ctx.stroke();
  };
  const mid = spine.at(32 * scale), normalX = -Math.sin(mid.angle), normalY = Math.cos(mid.angle);
  const steel = ctx.createLinearGradient(mid.x - normalX * 6 * scale, mid.y - normalY * 6 * scale,
    mid.x + normalX * 6 * scale, mid.y + normalY * 6 * scale);
  steel.addColorStop(0, '#526578'); steel.addColorStop(.3, '#d5e2ed');
  steel.addColorStop(.5, '#91a6b7'); steel.addColorStop(1, '#354559');
  band(13,78,8,steel); band(13,50,12,steel);
  band(24,43,12,coreBarrel ? '#386d9b' : bha === 'RSS' ? '#187765' : '#a44738');
  ctx.globalAlpha = .5;
  band(50,78,.8,'#d2e4eb',Math.sin(animation.stringAngle) * 2.5); ctx.globalAlpha = 1;
  for (const collar of [21,50,65]) { band(collar,collar+3,12,'#384b5e'); band(collar,collar+1,11,'#d6e3ec'); }
  if (spine.length >= 36 * scale) {
    const label = spine.at(36 * scale);
    ctx.save(); ctx.translate(label.x,label.y); ctx.rotate(label.angle); ctx.scale(scale,scale);
    ctx.fillStyle = '#d8e7ef'; ctx.font = 'bold 5px monospace'; ctx.fillText(tx(coreBarrel?'CORE':bha === 'RSS' ? 'RSS' : 'PDM'), -6,2); ctx.restore();
  }
  const tip = spine.at(0);
  ctx.save(); ctx.translate(tip.x,tip.y); ctx.rotate(tip.angle); ctx.scale(scale,scale);
  const gold = ctx.createLinearGradient(0,-8,0,8);
  gold.addColorStop(0, '#ffdc79'); gold.addColorStop(.4, '#e9ac36'); gold.addColorStop(1, '#8c541e');
  ctx.fillStyle = gold; ctx.beginPath(); ctx.moveTo(-13,-7); ctx.lineTo(-2,-7);
  ctx.quadraticCurveTo(0,-7,0,-5); ctx.lineTo(0,5);
  ctx.quadraticCurveTo(0,7,-2,7); ctx.lineTo(-13,7); ctx.closePath(); ctx.fill();
  for (let i=0;i<3;i++) {
    const phase = animation.bitAngle + i * Math.PI * 2 / 3;
    ctx.fillStyle = Math.cos(phase)>0 ? '#fff0b3' : '#805325';
    ctx.beginPath(); ctx.ellipse(-6,Math.sin(phase)*5.5,3.2,1.2,-.35,0,Math.PI*2); ctx.fill();
  }
  if(coreBarrel){ctx.fillStyle='#182c3e';ctx.beginPath();ctx.ellipse(-3,0,1.6,3.8,0,0,Math.PI*2);ctx.fill();}
  if (motion.circulation > 0) {
    ctx.strokeStyle = DRILLING_COLORS.mud; ctx.lineWidth = 1; ctx.globalAlpha = .85;
    for (const side of [-1,1]) {
      ctx.beginPath(); ctx.moveTo(-5,side*5); ctx.quadraticCurveTo(4,side*10,-13,side*8); ctx.stroke();
    }
  }
  ctx.restore();
  if (motion.circulation > 0) {
    ctx.globalAlpha = .85; ctx.setLineDash([4*scale,8*scale]); ctx.lineDashOffset = -animation.flow * scale;
    for (const side of [-1,1]) band(13,78,1,DRILLING_COLORS.mud,side*8);
  }
  ctx.restore();
}

export function drawSurfaceRig(ctx: CanvasRenderingContext2D, x: number, y: number, animation: AnimationState,purpose:WellPurpose='DEVELOPMENT') {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = '#1d2e3e'; ctx.fillRect(-30, -12, 60, 12);
  ctx.strokeStyle = '#8397a9'; ctx.lineWidth = 2;
  if(purpose==='EXPLORATION'){ctx.strokeRect(-14,-53,28,41);}
  else {ctx.beginPath(); ctx.moveTo(-21, -12); ctx.lineTo(-6, -51); ctx.lineTo(6, -51); ctx.lineTo(21, -12); ctx.stroke();}
  ctx.lineWidth = 1; ctx.beginPath();
  for (let i = 0; i < 4; i++) { const bottom = -14 - i * 9, w = purpose==='EXPLORATION'?14:20 - i * 3.5; const next=purpose==='EXPLORATION'?w:w-3.5; ctx.moveTo(-w, bottom); ctx.lineTo(next, bottom - 9); ctx.lineTo(-next, bottom - 9); }
  ctx.stroke(); ctx.fillStyle = '#eab254'; ctx.fillRect(-8, -54, 16, 4);
  const block = -39 + Math.sin(animation.hoist) * 3;
  ctx.strokeStyle = '#b8ccd9'; ctx.beginPath(); ctx.moveTo(0, -50); ctx.lineTo(0, -7); ctx.stroke();
  ctx.fillStyle = '#63b9da'; ctx.fillRect(-4, block, 8, 8);
  ctx.fillStyle = '#3a667d'; ctx.fillRect(36, -11, 33, 11); ctx.strokeStyle = '#7896a9'; ctx.strokeRect(36, -11, 33, 11);
  ctx.fillStyle='#394a5a';ctx.fillRect(-65,-15,25,15);ctx.fillStyle='#8da9b9';ctx.fillRect(-61,-11,7,5);
  ctx.strokeStyle='#9aaab5';ctx.beginPath();ctx.moveTo(-85,-3);ctx.lineTo(-38,-3);ctx.moveTo(-85,-6);ctx.lineTo(-38,-6);ctx.stroke();
  ctx.strokeStyle='#4b93ad';ctx.beginPath();ctx.moveTo(36,-6);ctx.lineTo(27,-6);ctx.lineTo(27,-2);ctx.lineTo(4,-2);ctx.stroke();
  ctx.restore();
}

const holeWidth = (size: number) => Math.max(8, 22 * size + 3);
export const wellboreRadius = (size: number) => (holeWidth(size) + 2) / 2;

export function strokeWellbore(ctx: CanvasRenderingContext2D, path: Path2D, pay: Path2D, size: number, motion: DrillingMotion, animation: AnimationState, tip: SpinePoint) {
    ctx.save(); ctx.lineCap='round'; ctx.lineJoin='round';
    const hole=holeWidth(size);
    const radius=wellboreRadius(size), corner=Math.min(2*size,radius*.22);
    // Trim only the terminal cap, so earlier bends and return paths stay intact.
    // Local +X follows the last surveyed segment; the flat face ends at the bit.
    ctx.translate(tip.x,tip.y); ctx.rotate(tip.angle);
    const extent=ctx.canvas.width+ctx.canvas.height+Math.abs(tip.x)+Math.abs(tip.y)+hole;
    ctx.beginPath(); ctx.rect(-extent,-extent,extent*2,extent*2);
    ctx.moveTo(-corner,-radius); ctx.quadraticCurveTo(0,-radius,0,-radius+corner);
    ctx.lineTo(0,radius-corner); ctx.quadraticCurveTo(0,radius,-corner,radius);
    ctx.lineTo(radius+2,radius); ctx.lineTo(radius+2,-radius); ctx.closePath();
    ctx.clip('evenodd'); ctx.rotate(-tip.angle); ctx.translate(-tip.x,-tip.y);
    ctx.strokeStyle='#060c14'; ctx.lineWidth=hole+2; ctx.stroke(path);
    ctx.strokeStyle='#718a9b'; ctx.lineWidth=hole; ctx.stroke(path);
    // Pay is an outer rim, never a paint layer over the circulating mud.
    ctx.strokeStyle=DRILLING_COLORS.pay; ctx.lineWidth=hole; ctx.stroke(pay);
    ctx.strokeStyle='#101d29'; ctx.lineWidth=hole-3; ctx.stroke(path);
    ctx.strokeStyle='#91a6b7'; ctx.lineWidth=5*size; ctx.stroke(path);
    ctx.strokeStyle='#244055'; ctx.lineWidth=3*size; ctx.stroke(path);
    if (motion.circulation>0) {
      ctx.strokeStyle=DRILLING_COLORS.mud; ctx.lineWidth=Math.max(.8,1.5*size);
      ctx.setLineDash([5*size,7*size]); ctx.lineDashOffset=-animation.flow*size;
      ctx.stroke(path);
    }
    ctx.translate(tip.x,tip.y); ctx.rotate(tip.angle);
    ctx.setLineDash([]); ctx.lineCap='butt'; ctx.strokeStyle='#718a9b'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.moveTo(-corner,-hole/2);
    ctx.quadraticCurveTo(0,-hole/2,0,-hole/2+corner); ctx.lineTo(0,hole/2-corner);
    ctx.quadraticCurveTo(0,hole/2,-corner,hole/2); ctx.stroke();
    ctx.restore();
}
