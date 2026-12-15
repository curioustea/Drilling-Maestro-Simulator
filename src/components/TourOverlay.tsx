import { t, tx } from "../i18n/index.ts";
import React, { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { placeSceneTourCard, placeTourCard } from './drilling/tourPosition';
import type { TourPlacement, TourRect, TourScenePlacement } from './drilling/tourPosition';

interface Props {
  host:RefObject<HTMLElement|null>;
  focus:string;
  extraFocus?:string;
  scenePlacement?:TourScenePlacement;
  step:string;
  dim:boolean;
  children:ReactNode;
}
type Geometry={targets:TourRect[];placement:TourPlacement;width:number;height:number;inScene:boolean};

/** A real cut-out in the shade, so the original controls remain visible and
 * can be operated. Neither the mask nor the card changes the console layout. */
export function TourOverlay({host,focus,extraFocus,scenePlacement,step,dim,children}:Props){
  const card=useRef<HTMLElement>(null);
  const [geometry,setGeometry]=useState<Geometry>();
  useLayoutEffect(()=>{
    const root=host.current,element=card.current;
    if(!root||!element)return;
    const target=focus?root.querySelector<HTMLElement>(`[data-tour-target="${focus}"]`):null;
    const extra=extraFocus?root.querySelector<HTMLElement>(`[data-tour-target="${extraFocus}"]`):null;
    const scene=scenePlacement?root.querySelector<HTMLElement>('.drill-scene'):null;
    if(target?.closest('.well-report-body'))target.scrollIntoView({block:'nearest',inline:'nearest'});
    let id=0;
    const measure=()=>{
      const bounds=root.getBoundingClientRect(),width=bounds.width,height=bounds.height;
      if(!width||!height)return;
      // Clip a scrollable instrument to its visible region.
      const rect=(el:HTMLElement|null):TourRect=>{
        const r=el?.getBoundingClientRect(),scroll=el?.closest('.drill-sidebar-body,.well-report-body')?.getBoundingClientRect();
        const left=r?Math.max(0,r.left-bounds.left,scroll?scroll.left-bounds.left:0):width/2;
        const top=r?Math.max(0,r.top-bounds.top,scroll?scroll.top-bounds.top:0):height/2;
        const right=r?Math.min(width,r.right-bounds.left,scroll?scroll.right-bounds.left:width):left;
        const bottom=r?Math.min(height,r.bottom-bounds.top,scroll?scroll.bottom-bounds.top:height):top;
        return {x:left,y:top,width:Math.max(0,right-left),height:Math.max(0,bottom-top)};
      };
      const hole=rect(target),targets=[hole,...(extra?[rect(extra)]:[])];
      const size={width:element.offsetWidth,height:element.offsetHeight};
      const preferred=scene&&scenePlacement?placeSceneTourCard(rect(scene),{width:dim?350:310,height:size.height},{width,height},scenePlacement):undefined;
      const placement=preferred??placeTourCard(hole,size,{width,height},dim?'center':'end');
      const next={targets,placement,width,height,inScene:!!preferred};
      setGeometry(old=>old&&JSON.stringify(old)===JSON.stringify(next)?old:next);
    };
    const schedule=()=>{cancelAnimationFrame(id);id=requestAnimationFrame(measure);};
    const observer=new ResizeObserver(schedule);
    observer.observe(root);observer.observe(element);if(target)observer.observe(target);if(extra)observer.observe(extra);if(scene)observer.observe(scene);
    root.addEventListener('scroll',schedule,true);window.addEventListener('resize',schedule);
    measure();
    return()=>{cancelAnimationFrame(id);observer.disconnect();root.removeEventListener('scroll',schedule,true);window.removeEventListener('resize',schedule);};
  },[host,focus,extraFocus,scenePlacement,step,dim]);
  const p=geometry?.placement;
  return <div className="tour-overlay" data-mode={dim?'spotlight':'running'}>
    {tx(geometry&&<svg key={focus} className="tour-mask" viewBox={`0 0 ${geometry.width} ${geometry.height}`} preserveAspectRatio="none" aria-hidden="true">
      {tx(dim&&<path className="tour-shade" fillRule="evenodd" d={`M0 0H${geometry.width}V${geometry.height}H0Z `+geometry.targets.map(r=>`M${r.x} ${r.y}h${r.width}v${r.height}h-${r.width}Z`).join(' ')}/>)}
      {tx(geometry.targets.filter(r=>r.width>0&&r.height>0).map((r,i)=><rect key={i} className="tour-spotlight" x={r.x+1} y={r.y+1} width={Math.max(0,r.width-2)} height={Math.max(0,r.height-2)} rx="5"/>))}
    </svg>)}
    <section ref={card} className="tour-banner" aria-label={t("Подсказка демонстрации")} data-step={step}
      data-side={p?.side} data-placement={geometry?.inScene?'scene':'adjacent'} style={p?{left:p.x,top:p.y,width:geometry?.inScene?p.width:undefined}:{left:'50%',top:'50%',transform:'translate(-50%,-50%)'}}>
      {tx(children)}
    </section>
  </div>;
}
