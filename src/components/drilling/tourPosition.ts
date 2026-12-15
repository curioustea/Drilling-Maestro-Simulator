export type TourRect = { x: number; y: number; width: number; height: number };
export type TourSide = 'left' | 'right' | 'above' | 'below';
export type TourPlacement = TourRect & { side: TourSide; overlaps: boolean };
export type TourScenePlacement = 'overview'|'geosteering';

const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
const intersection=(a:TourRect,b:TourRect)=>Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x))*
  Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));

/** Keep the explanation next to its actual control, even when the available
 * room changes with the window size or instrument panel. */
export function placeTourCard(target:TourRect,card:{width:number;height:number},viewport:{width:number;height:number},align:'center'|'end'='center'):TourPlacement{
  const inset=10,gap=14;
  const width=Math.min(card.width,Math.max(1,viewport.width-inset*2));
  const height=Math.min(card.height,Math.max(1,viewport.height-inset*2));
  const maxX=Math.max(inset,viewport.width-inset-width),maxY=Math.max(inset,viewport.height-inset-height);
  const cx=target.x+target.width*(align==='end'?1:.5)-width*(align==='end'?1:.5);
  const cy=target.y+target.height*(align==='end'?1:.5)-height*(align==='end'?1:.5);
  const right=target.x+target.width,left=target.x,bottom=target.y+target.height,top=target.y;
  const options:{x:number;y:number;side:TourSide;space:number}[]=[
    {x:right+gap,y:cy,side:'right',space:viewport.width-inset-right-gap-width},
    {x:left-gap-width,y:cy,side:'left',space:left-gap-inset-width},
    {x:cx,y:bottom+gap,side:'below',space:viewport.height-inset-bottom-gap-height},
    {x:cx,y:top-gap-height,side:'above',space:top-gap-inset-height},
  ];
  // Prefer nearby horizontal placement for narrow side panels and a vertical
  // placement for wide controls. Never sacrifice fit for that preference.
  const horizontal=target.height>=target.width*.55;
  const ranked=options.map(o=>{
    const r={x:clamp(o.x,inset,maxX),y:clamp(o.y,inset,maxY),width,height};
    const area=intersection(r,target);
    const isHorizontal=o.side==='left'||o.side==='right';
    const preferred=isHorizontal===horizontal;
    const distance=Math.abs(r.x-o.x)+Math.abs(r.y-o.y);
    return {...r,side:o.side,overlaps:area>0,score:area*1000+Math.max(0,-o.space)*10+distance+(preferred?0:5)};
  }).sort((a,b)=>a.score-b.score);
  const {score:_,...placed}=ranked[0];
  return placed;
}

/** Reserve the free upper region of the actual drawn section, clear of the
 * depth axis, left-hand formation labels, and the geosteering tablet. */
export function placeSceneTourCard(scene:TourRect,card:{width:number;height:number},viewport:{width:number;height:number},view:TourScenePlacement):TourPlacement|undefined{
  const plot=scene.width-70;
  const left=view==='overview'?plot*.60:Math.min(plot*.36,330);
  const right=view==='overview'?plot-10:plot-280-10;
  const available=right-left;
  if(available<205)return undefined;
  const width=Math.min(card.width,available);
  const height=Math.min(card.height,viewport.height-20);
  const x=clamp(scene.x+left,10,viewport.width-10-width);
  const y=clamp(scene.y+16,10,viewport.height-10-height);
  return {x,y,width,height,side:'above',overlaps:false};
}
