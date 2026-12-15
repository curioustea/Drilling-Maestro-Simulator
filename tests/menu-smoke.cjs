// Integration smoke test of the actual production renderer, in a fresh profile.
// Usage: npm run build && npm run test:menu
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {isolatedBrowser,waitFor,delay}=require('./helpers/isolated-chromium.cjs');
const root=path.resolve(__dirname,'../dist');
const shots=path.resolve(__dirname,'../.cache/menu-qa');
const KEY='maestro.well-session.v1';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
function staticServer(){
  return http.createServer((req,res)=>{
    let pathname;
    try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}catch{res.writeHead(400).end();return;}
    const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
    res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
}
(async()=>{
  assert.ok(fs.existsSync(path.join(root,'index.html')),'Build the game first');
  fs.mkdirSync(shots,{recursive:true});
  const server=staticServer();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const browser=await isolatedBrowser().catch(error=>{server.close();throw error;});
  const js=browser.evaluate;
  const wait=async(expression,label=expression,timeout=12000)=>waitFor(()=>js(expression),label,timeout);
  const text=()=>js('document.body.innerText');
  const contains=async(label)=>wait('document.body.innerText.includes('+JSON.stringify(label)+')',label);
  const click=async(label,scope='')=>{
    await wait(`(()=>{const root=${scope?'document.querySelector('+JSON.stringify(scope)+')':'document'};if(!root)return false;
      const el=[...root.querySelectorAll('button')].find(e=>!e.disabled&&e.getClientRects().length&&e.innerText.trim().replace(/\\s+/g,' ').toLowerCase()===${JSON.stringify(label.toLowerCase())});
      if(!el)return false;el.click();return true;})()`,'click '+label);
    await delay(100);
  };
  const selectorClick=async(selector)=>{
    await wait(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el||el.disabled||!el.getClientRects().length)return false;el.click();return true;})()`,selector);
    await delay(100);
  };
  const openMenu=()=>wait('!!document.querySelector(".dm-menu")','main menu');
  const ready=()=>wait('!!document.querySelector(".dm-menu-primary:not(:disabled)")','initialized menu');
  const accept=async()=>{await wait(`(()=>{const btn=[...document.querySelectorAll('.dm-modal-footer button')].find(e=>!e.disabled&&/^(принять задание|accept assignment)/i.test(e.innerText.trim()));if(!btn)return false;btn.click();return true;})()`,'accept geological briefing'); await wait('!!document.querySelector(".drill-sidebar-body")&&!document.querySelector(".dm-modal-backdrop")','drilling console');};
  const primary=()=>js('localStorage.getItem('+JSON.stringify(KEY)+')');
  const backup=()=>js('localStorage.getItem('+JSON.stringify(KEY+'.backup')+')');
  const shot=async(name)=>{const {data}=await browser.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(shots,name+'.png'),Buffer.from(data,'base64'));};
  const go=async()=>{await browser.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});await ready();};
  const choose=async()=>{await selectorClick('.dm-menu-action:nth-child(3)');await contains('Сформировать задание');};
  const returnToMenu=async()=>{await selectorClick('.drill-brand');await ready();};
  const continueGame=async()=>{await selectorClick('.dm-menu-action:nth-child(2)');await wait('!!document.querySelector(".drill-ui-modern")','restore game');};
  const checkMenuFit=async(w,h)=>{
    await browser.viewport(w,h);await delay(200);
    const result=await js(`(()=>{const menu=document.querySelector('.dm-menu'),buttons=[...menu.querySelectorAll('.dm-menu-action')],save=menu.querySelector('.dm-menu-save');
      return {viewport:[innerWidth,innerHeight],allButtons:buttons.every(b=>{const r=b.getBoundingClientRect();return r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;}),
      width:menu.scrollWidth, height:menu.scrollHeight, saveBottom:save.getBoundingClientRect().bottom, img:menu.querySelector('img').naturalWidth};})()`);
    assert.deepEqual(result.viewport,[w,h]);assert.ok(result.allButtons,JSON.stringify(result));assert.ok(result.width<=w+1&&result.height<=h+1&&result.saveBottom<=h+1,JSON.stringify(result));assert.ok(result.img>0);
    console.log('Menu fits',w,h,JSON.stringify(result));
  };
  try{
    await browser.send('Network.enable');
    // This is an offline portfolio check; external fonts must not be required.
    await browser.send('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*']});
    await browser.viewport(1366,768);await go();
    await wait('document.querySelector(".dm-menu-signature img")?.naturalWidth>0','brand image loaded');
    if(process.argv.includes('--localization')){
      const changeLanguage=async(value,scope='.dm-menu')=>{await js(`(()=>{const select=document.querySelector(${JSON.stringify(scope+' .dm-language')});select.value=${JSON.stringify(value)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`);await wait(`document.documentElement.lang===${JSON.stringify(value)}`,'language '+value);};
      const checkEnglish=async(label)=>{
        const untranslated=await js(`(()=>{const clean=text=>text.replaceAll('RU · Русский','').replaceAll('Language / Язык','').replace(/(?:Р|Г)-?\\d+|\\d+-(?:Р|Г)(?![А-Яа-яЁё])/g,'');const text=clean(document.body.innerText);const attrs=[...document.querySelectorAll('[title],[aria-label],[data-tooltip],[alt]')].filter(el=>el.getClientRects().length).flatMap(el=>['title','aria-label','data-tooltip','alt'].map(n=>clean(el.getAttribute(n)||'')).filter(Boolean));return [...new Set([...text.split('\\n'),...attrs].filter(line=>/[А-Яа-яЁё]/.test(line)))];})()`);
        assert.deepEqual(untranslated,[],label+' untranslated: '+JSON.stringify(untranslated));
      };
      await changeLanguage('en');await contains('Quick demo');await checkEnglish('main menu');
      await checkMenuFit(1366,768);await shot('language-en-menu-1366');await checkMenuFit(1920,1080);await shot('language-en-menu-1920');
      await browser.send('Page.reload',{ignoreCache:true});await ready();await contains('Quick demo');assert.equal(await js('document.documentElement.lang'),'en');
      await browser.viewport(1366,768);await click('Settings');await changeLanguage('ru','dialog');await contains('Настройки');await changeLanguage('en','dialog');await contains('Game language');await checkEnglish('settings');await click('Done','dialog');
      await click('Help');await contains('Game basics');await checkEnglish('help basics');await shot('language-en-help-1366');
      await click('Low density','.help-choice');await contains('Formation fluid influx or loss of wellbore stability');
      await click('High density','.help-choice');await contains('Mud may be lost');
      for(const tab of ['Steering (PDM / RSS)','Geosteering (GR, LWD)','Hydraulics and ROP (Bourgoyne–Young)','Complications (kicks, sticking)','Well control · trainer']){await click(tab,'.dm-help-tabs');await checkEnglish('help '+tab);}
      await selectorClick('button[aria-label="Close help"]');
      await selectorClick('.dm-menu-action:nth-child(3)');await contains('Generate assignment');assert.equal(await js('document.querySelectorAll(".dm-project-card").length'),6);await checkEnglish('projects');await shot('language-en-projects');
      await click('Generate assignment');await contains('DRILLING PROGRAM');await checkEnglish('assignment');await shot('language-en-briefing');
      await accept();await checkEnglish('console');await shot('language-en-console-1366');await browser.viewport(1920,1080);await delay(150);await checkEnglish('console 1920');await shot('language-en-console-1920');
      await selectorClick('.rock-info-button');await contains('How this rock drills');await checkEnglish('rock information');await selectorClick('button[aria-label="Close rock information"]');
      await click('Equipment','.drill-header nav');await contains('Technology and equipment store');await checkEnglish('equipment');await selectorClick('button[aria-label="Close store"]');
      await click('Tripping / BHA','.drill-operation-buttons');await contains('Tripping and BHA change');await checkEnglish('tripping');await click('Cancel','.dm-modal');
      await selectorClick('.drill-live-status');await checkEnglish('diagnostics');await selectorClick('button[aria-label="Close diagnostics"]');
      await click('Report','.drill-header nav');await contains('Assignment performance');await checkEnglish('report');await shot('language-en-report');await selectorClick('button[aria-label="Close report"]');await returnToMenu();
      const saved=await primary(),bak=await backup();assert.ok(saved);await changeLanguage('ru');await contains('Продолжить игру');assert.equal(await primary(),saved);assert.equal(await backup(),bak);await changeLanguage('en');await checkEnglish('saved menu');
      if(process.argv.includes('--guided'))await require('./helpers/guided-tour.cjs')({browser,js,click,selectorClick,wait,shot:async n=>shot('language-en-'+n),ready,primary,backup,language:'en',checkEnglish});
      console.log('PASS: English UI, preserved language, both resolutions, help, six fields, assignment, console, report and save isolation');
      return;
    }
    assert.equal(await primary(),null);
    assert.equal(await js('document.querySelector(".dm-menu-action:nth-child(2)").disabled'),true);
    assert.equal(await js('document.querySelectorAll(".dm-menu-action").length'),6);
    assert.equal(await js('document.querySelectorAll(".dm-menu-legend,.dm-menu-bottom").length'),0);
    assert.equal(await js('document.querySelector(".dm-menu-primary small").textContent'),'Попробовать построить скважину без сохранения');
    await checkMenuFit(1366,768);await shot('menu-fresh-1366');
    await checkMenuFit(1920,1080);await shot('menu-fresh-1920');
    await browser.viewport(1366,768);
    await click('Настройки');
    await wait('!!document.querySelector("dialog:modal")','settings dialog');
    await js(`(()=>{const select=document.querySelector('dialog select[aria-label="Детализация графики"]');select.value='ECONOMY';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await shot('settings-1366');await click('Готово','dialog');
    await click('Об игре');await contains('шесть месторождений');assert.ok(!(await text()).includes('Назначение:'));await click('Закрыть','dialog .dm-modal-footer');
    await click('Справка');await contains('Основы игры');await selectorClick('button[aria-label="Закрыть справку"]');
    await selectorClick('.dm-menu-primary');await click('Свободная проба','dialog');await accept();
    assert.equal(await js('document.querySelector(".drill-graphics-control select").value'),'ECONOMY');
    assert.ok((await text()).includes('Пробная сессия'));
    assert.equal(await js('document.querySelector(".drill-extra-menu").textContent.includes("Телефон / PWA")'),false);
    await shot('axes-overview-1366');
    await click('К цели','.drill-view-switch');await delay(200);await shot('axes-approach-1366');
    await click('Геонавигация','.drill-view-switch');await delay(200);await shot('axes-geosteering-1366');
    await click('Разрез','.drill-view-switch');
    assert.equal(await js('[...document.querySelectorAll(".drill-header button")].find(e=>e.innerText==="Не сохраняется").disabled'),true);
    await click('5k×');await delay(450);await click('Пауза');await returnToMenu();
    assert.equal(await primary(),null);assert.equal(await backup(),null);
    assert.equal(await js('document.querySelector(".dm-menu-action:nth-child(2)").disabled'),true);
    console.log('Fresh demo leaves primary and backup absent');
    await choose();assert.equal(await js('document.querySelectorAll(".dm-project-card").length'),6);assert.ok(!(await text()).includes('Учебная скважина'));await click('Отмена','.dm-modal-footer');await ready();
    assert.equal(await primary(),null);
    await choose();await click('Сформировать задание');await accept();
    await wait('localStorage.getItem('+JSON.stringify(KEY)+')!==null','first primary save');
    // Change only displayed readings while paused; every slot must retain its geometry.
    for (const [width,height] of [[1366,768],[1920,1080],[1024,768],[375,812]]) {
      await browser.viewport(width,height);await delay(150);
      const result=await js(`(()=>{
        const slots=[...document.querySelectorAll('.drill-depths > span')],values=slots.map(s=>s.querySelector('b'));
        const original=values.map(v=>v.textContent);
        const rects=()=>slots.map(s=>{const r=s.getBoundingClientRect(),v=s.querySelector('b').getBoundingClientRect();return [r.x,r.y,r.width,r.height,v.x,v.y,v.width]});
        try {
          const readings=[['99,9 м','88,8 м','0,0°'],['1 111,1 м','999,9 м','99,9° З'],['6 000,0 м','6 000,0 м','110,0° В']];
          const samples=readings.map(row=>{row.forEach((v,i)=>values[i].textContent=v);return {rects:rects(),fits:values.every(v=>v.scrollWidth<=v.clientWidth+1),tabular:values.every(v=>getComputedStyle(v).fontVariantNumeric.includes('tabular-nums'))};});
          return {stable:samples.every(s=>JSON.stringify(s.rects)===JSON.stringify(samples[0].rects)),fits:samples.every(s=>s.fits),tabular:samples.every(s=>s.tabular),samples};
        } finally {original.forEach((v,i)=>values[i].textContent=v);}
      })()`);
      assert.ok(result.stable&&result.fits&&result.tabular,`Depth slot geometry at ${width}×${height}: ${JSON.stringify(result)}`);
    }
    await browser.viewport(1366,768);await delay(150);
    console.log('MD, TVD and inclination slots remain fixed across changing digits');
    await click('5k×');await delay(450);await click('Пауза');await click('Сохранить','.drill-header nav');
    await returnToMenu();
    const original=await primary(),originalBackup=await backup();assert.ok(original);
    const saved=JSON.parse(original);const md=saved.engine.state.currentPoint.md;assert.ok(md>100);
    assert.equal(await js('document.querySelector(".dm-menu-save b").textContent'),'Доступная сохраненная игра');
    await shot('menu-with-save-1366');
    if(process.argv.includes('--guided'))await require('./helpers/guided-tour.cjs')({browser,js,click,selectorClick,wait,shot,ready,primary,backup});
    // Demo must not touch even the backup through all autosave paths.
    await selectorClick('.dm-menu-primary');await click('Свободная проба','dialog');await accept();await click('5k×');await delay(600);await click('Пауза');
    await js('window.dispatchEvent(new Event("pagehide"))');await delay(5250);await returnToMenu();
    assert.equal(await primary(),original);assert.equal(await backup(),originalBackup);
    console.log('Demo preserves primary and backup byte-for-byte');
    // Cancel a replacement and retain the selection; do not write any save in the menu.
    await choose();await click('Сформировать задание');await wait('!!document.querySelector("dialog:modal")','replace confirmation');
    await shot('replace-confirmation-1366');await click('Отмена','dialog');await contains('Сформировать задание');
    await click('Отмена','.dm-modal-footer');await ready();
    assert.equal(await primary(),original);assert.equal(await backup(),originalBackup);
    await continueGame();await wait('!document.querySelector(".dm-modal-backdrop")','restored briefing status');
    assert.equal(await js('document.querySelector(".drill-depths > span:first-child b").innerText'),md.toLocaleString('ru-RU',{minimumFractionDigits:1,maximumFractionDigits:1})+' м');
    assert.equal(await js('document.querySelector(".drill-timebar button[aria-pressed=true]").innerText'),'Пауза');
    await click('Отчёт','.drill-header nav');await click('Повторить это задание','.well-report-footer');
    await wait('!!document.querySelector("dialog:modal")','restart confirmation');await click('Отмена','dialog');
    await selectorClick('button[aria-label="Закрыть отчёт"]');await returnToMenu();
    let beforeFailure=await primary();
    // Simulate quota failure on primary; the previous active well stays accessible.
    await choose();await click('Сформировать задание');await wait('!!document.querySelector("dialog:modal")');
    await js(`(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===${JSON.stringify(KEY)})throw new Error('fixture quota');return original.call(this,k,v);};window.__restoreStore=()=>{Storage.prototype.setItem=original;};})()`);
    await click('Заменить сохранение','dialog');await contains('Предыдущая скважина не заменена');
    assert.equal(await primary(),beforeFailure);await js('window.__restoreStore()');await click('Отмена','.dm-modal-footer');await ready();
    console.log('Cancelled replacement and failed write keep primary intact');
    await choose();
    await wait(`(()=>{const el=[...document.querySelectorAll('.dm-project-card')].find(e=>e.innerText.includes('Месторождение в Татарстане'));if(!el)return false;el.click();return true;})()`,'choose another field');
    await click('Сформировать задание');await click('Заменить сохранение','dialog');await accept();
    await returnToMenu();
    const changed=await primary();assert.notEqual(changed,beforeFailure);assert.ok(changed.includes('tatarstan'));
    await browser.send('Page.reload',{ignoreCache:true});await ready();assert.ok((await text()).includes('Месторождение в Татарстане'));
    await continueGame();await wait('!document.querySelector(".dm-modal-backdrop")');
    assert.equal(await js('document.querySelector(".drill-graphics-control select").value'),'ECONOMY');
    await click('Отчёт','.drill-header nav');await click('Завершить скважину досрочно','.well-finish-early');await click('Завершить и зафиксировать результат','.well-finish-early');
    await contains('ЗАВЕРШЕНА ДОСРОЧНО');await click('Главное меню','.well-report-footer');await ready();
    await browser.send('Page.reload',{ignoreCache:true});await ready();await continueGame();await contains('ЗАВЕРШЕНА ДОСРОЧНО');
    await click('Главное меню','.well-report-footer');await ready();
    // Exercise the actual renderer's desktop-flush handler with a fixture bridge;
    // the native file-store implementation has separate automated coverage.
    await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
      const k=${JSON.stringify(KEY)};window.__saveCalls=0;window.__lastFlush=null;
      window.desktopAPI={isDesktop:true,platform:'fixture',version:'fixture',
        loadSession:async()=>({primary:localStorage.getItem(k),backup:localStorage.getItem(k+'.backup')}),
        saveSession:async(text,preserve)=>{window.__saveCalls++;if(window.__holdSave)await new Promise(resolve=>{window.__releaseSave=resolve;});
          if(!preserve&&localStorage.getItem(k))localStorage.setItem(k+'.backup',localStorage.getItem(k));
          localStorage.setItem(k,text);return {saved:true};},
        onSessionFlush:callback=>{window.__flush=()=>{window.__lastFlush=null;callback();};return()=>{};},
        sessionFlushed:ok=>{window.__lastFlush=ok;},toggleFullscreen:()=>{window.__fullscreenCalled=true;}
      };
    })()`});
    const beforeDesktop=await primary(),beforeDesktopBackup=await backup();
    await browser.send('Page.reload',{ignoreCache:true});await ready();await contains('НАСТОЛЬНАЯ');
    await click('Настройки');await click('Переключить','dialog');assert.equal(await js('window.__fullscreenCalled'),true);await click('Готово','dialog');
    await selectorClick('.dm-menu-primary');await wait('!!document.querySelector(".tour")');
    await js('window.__flush()');await wait('window.__lastFlush===true','guided flush acknowledged');
    assert.equal(await js('window.__saveCalls'),0);
    await click('Свободная проба','dialog');await accept();await shot('demo-console-1366');
    await js('window.__flush()');await wait('window.__lastFlush===true','demo flush acknowledged');
    assert.equal(await primary(),beforeDesktop);assert.equal(await backup(),beforeDesktopBackup);assert.equal(await js('window.__saveCalls'),0);
    await returnToMenu();await js('window.__flush()');await wait('window.__lastFlush===true','menu flush acknowledged');
    assert.equal(await js('window.__saveCalls'),0);
    await choose();await click('Сформировать задание');await js('window.__holdSave=true');await click('Заменить сохранение','dialog');
    await wait('typeof window.__releaseSave==="function"','pending replacement write');await js('window.__flush()');await delay(150);
    assert.equal(await js('window.__lastFlush'),null,'desktop flush must wait for in-flight replacement');
    await js('window.__holdSave=false;window.__releaseSave()');await wait('window.__lastFlush===true','replacement flush acknowledged');await accept();await returnToMenu();
    console.log('Desktop bridge fixture: demo/menu never write; pending replacement is awaited before flush acknowledgement');
    await js('localStorage.setItem('+JSON.stringify(KEY)+',"corrupted fixture");localStorage.removeItem('+JSON.stringify(KEY+'.backup')+')');
    await browser.send('Page.reload',{ignoreCache:true});await ready();await contains('Сохранение повреждено');
    assert.equal(await js('document.querySelector(".dm-menu-action:nth-child(2)").disabled'),true);
    await choose();await click('Сформировать задание');await contains('Не удалось прочитать прежнее сохранение');
    await click('Отмена','dialog');await click('Отмена','.dm-modal-footer');await ready();assert.equal(await primary(),'corrupted fixture');
    const errors=browser.events.filter(e=>e.method==='Runtime.exceptionThrown');
    assert.equal(errors.length,0,JSON.stringify(errors));
    console.log('PASS: six menu entries; both resolutions; help/about/settings; fresh and existing demo; save and restore; cancellation, write failure, replacement, completion; no uncaught renderer errors.');
  }catch(error){console.error('Visible app:',(await text().catch(()=>'' )).slice(0,1800));await shot('failure').catch(()=>{});throw error;}
  finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});

