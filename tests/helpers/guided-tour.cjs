const assert=require('node:assert/strict');
const {delay}=require('./isolated-chromium.cjs');

module.exports=async function checkGuidedTour({browser,js:rawJs,click:rawClick,selectorClick,wait,shot,ready,primary,backup,language='ru',checkEnglish}){
  const en=language==='en';
  const labels={'Продолжить':'Continue','Пауза':'Pause','← Запад':'← West','Восток →':'East →','Повторить это задание':'Retry this assignment','Главное меню':'Main menu'};
  const translateSelector=s=>en?s.replaceAll('Заданная нагрузка WOB','Set WOB').replaceAll('Частота вращения бурильной колонны (RPM)','Drillstring rotary speed (RPM)').replaceAll('Целевой угол РУС','RSS target inclination'):s;
  const js=code=>rawJs(translateSelector(code));
  const click=(label,scope)=>rawClick(en?(labels[label]??label):label,scope);
  const before=[await primary(),await backup()];
  const started=Date.now();
  // Optional quick layout recheck uses the player's actual skip-wait button;
  // the default integration run observes every interval at its normal pace.
  const quick=process.argv.includes('--guided-quick');
  const manualSteps=new Set(['wob','speed-boundary','direction','angle','speed-turn','pay-angle','speed-finish']);
  const waitingSteps=new Set(['preparing','drilling-boundary','transit','drilling-turn','landing','drilling-finish']);
  const step=async(n)=>{
    await wait(`!!document.querySelector('.tour[data-step="${n}"]')`,'tour '+n,85000);
    await delay(130);
    if(en&&checkEnglish)await checkEnglish('demo '+n);
    if(n!=='welcome'&&n!=='score'){
      const secondary=await js(`document.querySelector('.tour-banner-actions .tour-skip')?.innerText.trim()??null`);
      const expected=manualSteps.has(n)?(en?'Complete automatically':'Выполнить автоматически'):waitingSteps.has(n)?(en?'Skip wait':'Пропустить ожидание'):null;
      assert.equal(secondary,expected,'secondary action at '+n);
    }
    const layout=await js(`(()=>{const tour=document.querySelector('.tour'),banner=document.querySelector('.tour-banner');return [tour.scrollWidth-innerWidth,tour.scrollHeight-innerHeight,banner?banner.scrollWidth-banner.clientWidth:0];})()`);
    assert.ok(layout.every(x=>x<=2),'step '+n+' overflow '+layout);
    if(n!=='welcome'&&n!=='score'){
      const bounds=await js(`(()=>{const card=document.querySelector('.tour-banner'),ring=document.querySelector('.tour-mask .tour-spotlight'),a=card.getBoundingClientRect(),b=ring?.getBoundingClientRect();return {inBounds:a.left>=0&&a.top>=0&&a.right<=innerWidth+1&&a.bottom<=innerHeight+1,overlap:b?Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)):0};})()`);
      assert.ok(bounds.inBounds&&bounds.overlap<1,'step '+n+' misplaced popover '+JSON.stringify(bounds));
      if(['preparing','drilling-boundary','boundary-done','transit','drilling-turn','landing','kick','loss','pay-angle','speed-finish','drilling-finish'].includes(n)){
        const placement=await js(`(()=>{const el=document.querySelector('.tour-banner'),a=el.getBoundingClientRect(),s=document.querySelector('.drill-scene').getBoundingClientRect();return {mode:el.dataset.placement,inside:a.left>=s.left&&a.top>=s.top&&a.right<=s.right-69&&a.bottom<=s.bottom+1};})()`);
        assert.ok(placement.mode==='scene'&&placement.inside,'step '+n+' card not in free scene area '+JSON.stringify(placement));
      }
    }
    console.log('Tour',n,Math.round((Date.now()-started)/1000)+'s');
  };
  const action=()=>selectorClick('.tour-banner .tour-primary');
  const skip=()=>selectorClick('.tour-banner .tour-skip');
  const unchanged=async()=>{assert.deepEqual([await primary(),await backup()],before);};
  const setRange=async(selector,value)=>{
    await js(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(String(value))});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await delay(80);
  };
  const inert=selector=>js(`!!document.querySelector(${JSON.stringify(selector)}).closest('[inert]')`);
  const speed=()=>click('5k×','.drill-timebar');
  const reportWalk=async()=>{
    for(const n of ['report-grade','report-profile','report-kpi','report-expenses','report-stats','report-footer']){
      await wait(`!!document.querySelector('.well-report .tour-banner[data-step="${n}"]')`,'report '+n);
      await delay(180);
      if(en&&checkEnglish)await checkEnglish('report '+n);
      const fit=await js(`(()=>{const report=document.querySelector('.well-report'),card=report.querySelector('.tour-banner'),ring=report.querySelector('.tour-spotlight'),a=card.getBoundingClientRect(),b=ring.getBoundingClientRect(),c=report.getBoundingClientRect();return {inBounds:a.left>=c.left&&a.top>=c.top&&a.right<=c.right+2&&a.bottom<=c.bottom+2,overlap:Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)),ringVisible:b.width>0&&b.height>0};})()`);
      assert.ok(fit.inBounds&&fit.overlap<1&&fit.ringVisible,'report '+n+' misplaced '+JSON.stringify(fit));
      assert.equal(await inert('.well-report-footer'),true);
      await shot(n+'-'+await js('innerWidth'));
      await action();
    }
    assert.equal(await js('!!document.querySelector(".well-report .tour-overlay")'),false);
    assert.equal(await inert('.well-report-footer'),false);
  };
  await selectorClick('.dm-menu-primary');await step('welcome');await shot('tour-welcome');
  await click('Продолжить','dialog');await step('scene');await shot('tour-scene');
  for(const n of ['metrics','rock','regulators','steering','time','nav']){await action();await step(n);}
  await action();await step('preparing-info');
  const startMd=await js('document.querySelector(".drill-depths").innerText');
  await delay(500);assert.equal(await js('document.querySelector(".drill-depths").innerText'),startMd);
  await action();await step('preparing');await shot('tour-automatic');
  assert.equal(await js('document.querySelector(".tour-overlay").dataset.mode'),'running');
  await delay(600);assert.equal(await js('document.querySelector(".tour").dataset.step'),'preparing');
  await click('Пауза','.tour-banner-actions');
  const prepPaused=await js('document.querySelector(".drill-depths").innerText');await delay(250);
  assert.equal(await js('document.querySelector(".drill-depths").innerText'),prepPaused);
  await click('Продолжить','.tour-banner-actions');if(quick)await skip();
  await step('wob');
  assert.equal(await inert('.drill-header'),true);
  assert.equal(await inert('.drill-sidebar'),true);
  assert.equal(await inert('.drill-timebar'),true);
  assert.equal(await inert('.drill-steering'),true);
  assert.equal(await inert('input[aria-label="Заданная нагрузка WOB"]'),false);
  assert.equal(await inert('input[aria-label="Частота вращения бурильной колонны (RPM)"]'),true);
  assert.equal(await js(`(()=>{const el=document.querySelector('input[aria-label="Заданная нагрузка WOB"]'),r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el})()`),true);
  assert.equal(await js('document.elementFromPoint(5,5).classList.contains("tour-shade")'),true);
  await setRange('input[aria-label="Заданная нагрузка WOB"]',0);
  assert.equal(await js('document.querySelector(".tour-primary").disabled'),true);
  await setRange('input[aria-label="Заданная нагрузка WOB"]',12);
  assert.equal(await js('document.querySelector(".tour-primary").disabled'),false);
  await shot('tour-wob');
  await action();await step('speed-boundary');
  assert.equal(await inert('input[aria-label="Заданная нагрузка WOB"]'),true);
  await shot('tour-speed');await speed();await delay(180);
  await step('drilling-boundary');
  assert.ok(await js(`(()=>{const r=document.querySelector('[data-tour-target="rop"]').getBoundingClientRect(),h=document.querySelector('.tour-spotlight').getBoundingClientRect();return Math.abs(r.left-h.left)<4&&Math.abs(r.right-h.right)<4;})()`));
  await click('Пауза','.tour-banner-actions');
  await wait('document.querySelector(".tour").dataset.running==="false"');
  const paused=await js('document.querySelector(".drill-depths").innerText');await delay(300);
  assert.equal(await js('document.querySelector(".drill-depths").innerText'),paused);
  await shot('tour-pause');await click('Продолжить','.tour-banner-actions');
  if(quick)await skip();else {
    await wait(`parseFloat(document.querySelector('[data-tour-target="tvd"] b').textContent.replace(/\\s/g,'').replace(',','.'))>=300.5`,'actual rock transition',25000);
    await shot('tour-rop-change');
  }
  await step('boundary-done');await shot('tour-boundary');
  await action();await step('transit-info');
  const beforeTransit=await js('document.querySelector(".drill-depths").innerText');await delay(350);
  assert.equal(await js('document.querySelector(".drill-depths").innerText'),beforeTransit);
  await action();await step('transit');if(quick)await skip();await step('direction');
  await click('← Запад','.drill-rss-sector');assert.equal(await js('document.querySelector(".tour").dataset.step'),'direction');
  await click('Восток →','.drill-rss-sector');await step('angle');
  await setRange('input[aria-label="Целевой угол РУС"]',60);await action();await step('speed-turn');await speed();if(quick){await step('drilling-turn');await skip();}await step('turn-done');await shot('tour-turn');
  await action();await step('landing-info');
  const beforeLanding=await js('document.querySelector(".drill-depths").innerText');await delay(350);
  assert.equal(await js('document.querySelector(".drill-depths").innerText'),beforeLanding);
  await action();await step('landing');if(quick)await skip();await step('kick');
  assert.ok((await js('document.querySelector(".drill-live-status").innerText')).includes(en?'Kick':'ГНВП'));
  assert.equal(await inert('.drill-diagnostics'),true);await shot('tour-kick');
  await action();await step('loss');
  assert.ok((await js('document.querySelector(".drill-live-status").innerText')).includes(en?'Lost circulation':'Поглощение'));await shot('tour-loss');
  await action();await step('pay-angle');assert.ok(!(await js('document.querySelector(".drill-live-status").innerText')).includes(en?'Lost circulation':'Поглощение'));
  await setRange('input[aria-label="Целевой угол РУС"]',0);assert.equal(await js('document.querySelector(".tour-primary").disabled'),false);
  await setRange('input[aria-label="Целевой угол РУС"]',110);assert.equal(await js('document.querySelector(".tour-primary").disabled'),false);
  await setRange('input[aria-label="Целевой угол РУС"]',102);await shot('tour-angle');
  await setRange('input[aria-label="Целевой угол РУС"]',90);await action();await step('speed-finish');
  assert.equal(await inert('input[aria-label="Целевой угол РУС"]'),false);
  await speed();await step('drilling-finish');
  assert.equal(await inert('input[aria-label="Целевой угол РУС"]'),false);
  await setRange('input[aria-label="Целевой угол РУС"]',102);
  assert.equal(await js('document.querySelector(\'input[aria-label="Целевой угол РУС"]\').value'),'102');
  await shot('tour-finish-live');
  await setRange('input[aria-label="Целевой угол РУС"]',90);
  if(quick)await skip();await step('score');
  assert.ok((await js('document.querySelector(".well-grade").innerText')).includes('100 / 100'));
  await wait('!!document.querySelector(".well-report")');await shot('tour-report');
  await reportWalk();
  await click('Повторить это задание','.well-report-footer');await step('welcome');await unchanged();
  await browser.viewport(1920,1080);await click('Продолжить','dialog');await step('scene');await shot('tour-1920');
  for(const n of ['metrics','rock','regulators','steering','time','nav','preparing-info']){await action();await step(n);}
  await action();await step('preparing');await skip();await step('wob');
  await skip();await step('speed-boundary');
  assert.equal(await js(`Number(document.querySelector('input[aria-label="Заданная нагрузка WOB"]').value)`),12);
  await skip();await step('drilling-boundary');await skip();await step('boundary-done');
  await action();await step('transit-info');
  await action();await step('transit');await shot('tour-transit-1920');await skip();await step('direction');
  await skip();await step('angle');await skip();await step('speed-turn');
  assert.equal(await js(`Number(document.querySelector('input[aria-label="Целевой угол РУС"]').value)`),60);
  await skip();await step('drilling-turn');await skip();await step('turn-done');
  await action();await step('landing-info');await action();await step('landing');await skip();await step('kick');
  await action();await step('loss');await action();await step('pay-angle');await skip();await step('speed-finish');
  await speed();await step('drilling-finish');await shot('tour-finish-1920');await skip();await step('score');
  await reportWalk();
  await click('Главное меню','.well-report-footer');await ready();await unchanged();
  await browser.viewport(1366,768);
  await selectorClick('.dm-menu-primary');await step('welcome');await click('Продолжить','dialog');await step('scene');
  await js('window.dispatchEvent(new Event("pagehide"))');await click('Главное меню','.tour-banner');await ready();await unchanged();
  console.log('PASS: shared console, locked regions, actual controls, real incident previews, report, restart, skips and unchanged saves');
};
