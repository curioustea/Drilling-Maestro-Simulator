import { EN } from './catalog.ts';

export type Language = 'ru' | 'en';
let language: Language = 'ru';
export function setLanguage(next: Language) {
  language = next;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
    document.title=next==='en'?'Drilling Maestro — Well Construction Simulator':'Маэстро бурения — Симулятор строительства скважин';
    const description=next==='en'?'2D well construction game with directional drilling, geological scenarios, drilling parameters, complications and performance reports.':'2D-симулятор строительства скважин с управлением траекторией, параметрами бурения, осложнениями и оценкой результатов.';
    document.querySelector('meta[name="description"]')?.setAttribute('content',description);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content',document.title);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content',description);
    window.desktopAPI?.setLanguage?.(next);
  }
}
export const getLanguage = () => language;
export const numberLocale = () => language === 'en' ? 'en-US' : 'ru-RU';

const hasCyrillic = /[А-Яа-яЁё]/;
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lowercase = new Map(Object.entries(EN).filter(([key]) => key !== key.toLowerCase()).map(([key,value])=>[key.toLowerCase(),value.toLowerCase()]));
// Notices produced by the calculation engine retain their Russian source form in
// saves. Resolve their templates only when presenting them, never in physics.
const patterns = Object.entries(EN).filter(([key]) => /\{\d+\}/.test(key)).map(([key,value])=>{
  const slots: number[]=[];
  const parts=key.split(/(\{\d+\})/g).map(part=>{
    const match=part.match(/^\{(\d+)\}$/);
    if (!match) return escapeRegex(part);
    slots.push(Number(match[1]));return '(.*?)';
  });
  return {regex:new RegExp('^'+parts.join('')+'$','s'),slots,value,specificity:key.replace(/\{\d+\}/g,'').length};
}).sort((a,b)=>b.specificity-a.specificity);

function interpolate(source: string, params: readonly unknown[]): string {
  return source.replace(/\{(\d+)\}/g,(token,index)=>Number(index)<params.length?String(params[Number(index)]??''):token);
}

/** Translate a source string or a source template, preserving its JSX spacing. */
export function t(source: string, ...params: unknown[]): string {
  if (language === 'ru') return params.length ? interpolate(source,params) : source;
  const key=source.trim();
  const start=source.slice(0,source.indexOf(key)),end=source.slice(source.indexOf(key)+key.length);
  if (!key) return source;
  if (params.length) return start+interpolate(EN[key]??key,params.map(tx))+end;
  if (!hasCyrillic.test(key)) return source;
  const exact=EN[key]??lowercase.get(key);
  if(exact!==undefined) return start+exact+end;
  if(key.startsWith('★ ')) return start+'★ '+t(key.slice(2))+end;
  for(const pattern of patterns){
    const match=key.match(pattern.regex);
    if(!match)continue;
    const captures: string[]=[];
    pattern.slots.forEach((slot,i)=>{captures[slot]=match[i+1]===key?key:t(match[i+1]);});
    return start+interpolate(pattern.value,captures)+end;
  }
  // Compound saved-well labels and status messages may join independent strings.
  if(key.includes(' · ')) return start+key.split(' · ').map(part=>t(part)).join(' · ')+end;
  return source;
}

/** Localize a dynamic display value. Non-text values (React nodes, numbers,
 * callbacks, arrays, etc.) are returned unchanged. */
export function tx<T>(value: T): T {
  return (typeof value==='string' ? t(value) : value) as T;
}
