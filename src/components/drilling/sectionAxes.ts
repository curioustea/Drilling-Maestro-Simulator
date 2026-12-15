import { t, tx, numberLocale } from "../../i18n/index.ts";
import type { LocationScenario, ReservoirBounds } from '../../types/drilling.ts';
import { getLayerBounds } from '../../simulation/layerGeometry.ts';

export interface SectionFrame { originX: number; originY: number; scaleX: number; scaleY: number }
export interface DepthMark { depth: number; target: boolean }

export function axisTicks(min: number, max: number, scale: number, spacing: number) {
  const desired = spacing / scale;
  const power = 10 ** Math.floor(Math.log10(desired));
  const step = ([1, 2, 5, 10].find(n => n * power >= desired) ?? 10) * power;
  const ticks: number[] = [];
  for (let n = Math.ceil(min / step); n * step <= max + 1e-8 && ticks.length < 120; n++)
    ticks.push(Number((n * step).toFixed(6)));
  return ticks;
}

// Contacts are evaluated at the right edge of the displayed geological section.
// The scale therefore follows the same geometry as the painted rock, including the reef.
export function sectionDepthMarks(scenario: LocationScenario, bounds: ReservoirBounds): DepthMark[] {
  const result = new Map<number, boolean>();
  const target = scenario.layers.find(l => l.isReservoir);
  const add = (depth: number, isTarget: boolean) => {
    const rounded = Number(depth.toFixed(1));
    if (Number.isFinite(rounded) && rounded > 0) result.set(rounded, !!result.get(rounded) || isTarget);
  };
  for (const layer of scenario.layers) {
    if (scenario.reef && bounds.exists === false && (layer.isReservoir || scenario.reef.memberLayerIds.includes(layer.id))) continue;
    const contact = getLayerBounds(layer, target, bounds, scenario.reef);
    add(contact.top, !!layer.isReservoir);
    add(contact.bottom, !!layer.isReservoir);
  }
  return [...result].map(([depth, target]) => ({depth, target})).sort((a,b)=>a.depth-b.depth);
}

export const AXIS_RIGHT = 70;
export const AXIS_BOTTOM = 60;
const depthFormatters = {'ru-RU':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1,useGrouping:false}),'en-US':new Intl.NumberFormat('en-US',{maximumFractionDigits:1,useGrouping:false})};

export function drawSectionAxes(ctx: CanvasRenderingContext2D, width: number, height: number, frame: SectionFrame, contacts: DepthMark[]) {
  const {originX, originY, scaleX, scaleY} = frame;
const text = (n: number) => depthFormatters[numberLocale()].format(n);
  ctx.save();
  ctx.textBaseline='alphabetic';
  ctx.fillStyle = '#0b1724';
  ctx.fillRect(width, 0, AXIS_RIGHT, height + AXIS_BOTTOM);
  ctx.fillRect(0, height, width, AXIS_BOTTOM);
  ctx.strokeStyle = '#456078'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(width+.5,0);ctx.lineTo(width+.5,height+.5);ctx.lineTo(0,height+.5);ctx.stroke();
  ctx.font = '600 11px system-ui';ctx.fillStyle='#b6c7d6';ctx.textAlign='center';
  ctx.fillText(tx(t("TVD, м")), width + AXIS_RIGHT/2, 13);
  if(width>=530)ctx.fillText(tx(t("Смещение от устья, м")), width/2, height+47);
  else {ctx.textAlign='right';ctx.fillText(tx(t("Смещение от устья, м")),width-8,height+47,Math.max(25,width-180));}
  ctx.textAlign='center';
  ctx.font = '12px system-ui';
  const minEast = -originX/scaleX, maxEast = (width-originX)/scaleX;
  for(const n of axisTicks(minEast,maxEast,scaleX,68)) {
    const x = originX+n*scaleX;
    if(x<16||x>width-16)continue;
    ctx.strokeStyle=n===0?'#bfe6fa':'#638097';ctx.beginPath();ctx.moveTo(x,height);ctx.lineTo(x,height+7);ctx.stroke();
    ctx.fillStyle=n===0?'#ebf6ff':'#b4c7d7';ctx.fillText(tx(text(n)),x,height+21);
  }
  const minDepth=Math.max(0,-originY/scaleY),maxDepth=(height-originY)/scaleY;
  // Assign a legible vertical slot to each nearby contact and connect it to its exact tick.
  const marks=contacts.map(m=>({...m,y:originY+m.depth*scaleY})).filter(m=>m.y>=22&&m.y<=height-8);
  const maxLabels=Math.max(1,Math.floor((height-30)/16));
  const chosen=(marks.length<=maxLabels?marks:[...marks].sort((a,b)=>Number(b.target)-Number(a.target)).slice(0,maxLabels)).sort((a,b)=>a.y-b.y);
  const ys:number[]=[];
  chosen.forEach((m,i)=>ys.push(Math.max(24,m.y,(ys[i-1]??8)+16)));
  for(let i=ys.length-1;i>=0;i--)ys[i]=Math.min(ys[i],(ys[i+1]??(height+8))-16);
  for(const n of axisTicks(minDepth,maxDepth,scaleY,42)){
    const y=originY+n*scaleY;
    if(y<22||y>height-6||ys.some(ly=>Math.abs(y-ly)<15))continue;
    ctx.strokeStyle='#638097';ctx.beginPath();ctx.moveTo(width,y);ctx.lineTo(width+7,y);ctx.stroke();
    ctx.fillStyle='#b4c7d7';ctx.textAlign='left';ctx.fillText(tx(text(n)),width+19,y+4);
  }
  for(const [i,m] of chosen.entries()){
    const color=m.target?'#ffc052':'#8cddf3', y=ys[i];
    ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(width-5,m.y);ctx.lineTo(width+6,m.y);ctx.lineTo(width+16,y);ctx.stroke();
    ctx.fillStyle=color;ctx.font='600 11px system-ui';ctx.textAlign='left';ctx.fillText(tx(text(m.depth)),width+19,y+4,AXIS_RIGHT-22);
  }
  ctx.restore();
}
