import assert from 'node:assert/strict';
import {test} from 'node:test';
import {EN} from '../src/i18n/catalog.ts';
import {getLanguage,numberLocale,setLanguage,t,tx} from '../src/i18n/index.ts';
import {loadPreferences,savePreferences} from '../src/config/preferences.ts';
import {DRILLING_SCENARIOS} from '../src/simulation/locations.ts';

test('localization preserves source text and template parameters',()=>{
  try {
    setLanguage('ru');assert.equal(t(' м'),' м');assert.equal(t('Скважина сохранена · {0} м MD','123,4'),'Скважина сохранена · 123,4 м MD');
    setLanguage('en');assert.equal(t(' м'),' m');assert.equal(t('Скважина сохранена · {0} м MD','123.4'),'Well saved · 123.4 m MD');
    assert.equal(t('Скважина сохранена · 123,4 м MD'),'Well saved · 123,4 m MD');
    assert.equal(t('Восстановлена резервная копия (1500 м MD); последние изменения могли быть потеряны.'),'Backup restored (1500 m MD); recent changes may have been lost.');
    assert.equal(tx(12),12);assert.equal(tx(false),false);assert.equal(getLanguage(),'en');assert.equal(numberLocale(),'en-US');
    assert.equal(t('ПВО закрыто'),'BOP closed');assert.equal(t('ЭЦП'),'ECD');assert.equal(t('КНБК'),'BHA');assert.equal(t('Неизвестный текст'),'Неизвестный текст');
    for(const scenario of DRILLING_SCENARIOS){assert.notEqual(t(scenario.name),scenario.name);assert.notEqual(t(scenario.description),scenario.description);for(const layer of scenario.layers)assert.notEqual(t(layer.name),layer.name);}
  }finally{setLanguage('ru');}
  assert.equal(numberLocale(),'ru-RU');
});

test('English catalogue preserves every placeholder in source templates',()=>{
  const slots=(s:string)=>[...s.matchAll(/\{(\d+)\}/g)].map(m=>m[1]).sort();
  for(const [ru,en] of Object.entries(EN)){assert.ok(en.length,ru);assert.deepEqual(slots(ru),slots(en),ru);}
});

test('language persists independently of saved well and legacy preferences default to Russian',()=>{
  const map=new Map([['maestro.well-session.v1','well snapshot'],['maestro.preferences.v1','{"graphics":"ECONOMY"}']]);
  const storage={getItem:(key:string)=>map.get(key)??null,setItem:(key:string,v:string)=>map.set(key,v)};
  assert.deepEqual(loadPreferences(storage),{graphics:'ECONOMY',language:'ru'});
  savePreferences(storage,{graphics:'ECONOMY',language:'en'});
  assert.deepEqual(loadPreferences(storage),{graphics:'ECONOMY',language:'en'});assert.equal(map.get('maestro.well-session.v1'),'well snapshot');
});
