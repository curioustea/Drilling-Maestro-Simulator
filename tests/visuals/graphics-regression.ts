// Real Canvas pixel checks: movement with the formation, camera zoom, and a flat end in each direction.
import { paintRock } from '../../src/components/drilling/rockTextures.ts';
import { strokeWellbore } from '../../src/components/drilling/equipmentDrawing.ts';
import { createAnimationState } from '../../src/components/drilling/drillingAnimation.ts';
import { DRILLING_SCENARIOS } from '../../src/simulation/locations.ts';

const results: string[] = [];
const canvas = (width: number, height: number) => {
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  const ctx = c.getContext('2d')!; ctx.fillStyle = '#090d16'; ctx.fillRect(0,0,width,height);
  return {c,ctx};
};
const check = (name: string, pass: boolean, detail = '') => results.push(`${pass ? 'PASS' : 'FAIL'} ${name} ${detail}`);
const layer = {...DRILLING_SCENARIOS[0].layers[0], name: 'Доломит', pattern: 'carbonate' as const, topDepth: 137};
const rock = (width: number, height: number, x: number, y: number, sx: number, sy: number) => {
  const {c,ctx} = canvas(width,height); ctx.beginPath(); ctx.rect(0,0,width,height);
  paintRock(ctx,layer,.3,true,x,y,sx,sy); return c;
};
const original = rock(128,96,24,-360,8,8);
const moved = rock(128,96,40,-336,8,8);
const a = original.getContext('2d')!.getImageData(0,0,96,64).data;
const b = moved.getContext('2d')!.getImageData(16,24,96,64).data;
check('Фактура смещается ровно вместе со свитой', a.every((v,i) => v === b[i]));
const zoomed = rock(256,288,48,-1080,16,24);
const reduced = canvas(128,96); reduced.ctx.drawImage(zoomed,0,0,128,96);
const base = original.getContext('2d')!.getImageData(0,0,128,96).data;
const scaled = reduced.ctx.getImageData(0,0,128,96).data;
let error = 0;
for (let i=0;i<base.length;i++) if (i%4!==3) error += Math.abs(base[i]-scaled[i]);
error /= 128*96*3;
check('Масштабирование 2× по X и 3× по TVD сохраняет узор', error < .8, `(средняя погрешность ${error.toFixed(3)}/255)`);
document.getElementById('previews')!.append(original,zoomed);

const still = {bitRpm:0,stringRpm:0,circulation:0,cutting:false,advancing:false};
for (const degrees of [0,90,180,-15]) for (const size of [.38,.6,1]) {
  const {c,ctx} = canvas(200,200), angle = degrees*Math.PI/180;
  const path = new Path2D(); path.moveTo(100-Math.cos(angle)*80,100-Math.sin(angle)*80); path.lineTo(100,100);
  strokeWellbore(ctx,path,new Path2D(),size,still,createAnimationState(),{x:100,y:100,angle});
  const sample = (distance: number) => Array.from(ctx.getImageData(Math.floor(100+Math.cos(angle)*distance),Math.floor(100+Math.sin(angle)*distance),1,1).data);
  check(`Забой ${degrees}°, размер ${size}: порода впереди, ствол позади`,
    sample(3).join() === '9,13,22,255' && sample(-3).join() !== '9,13,22,255');
  if (size===1) document.getElementById('previews')!.append(c);
}
document.getElementById('results')!.textContent = results.join('\n');
