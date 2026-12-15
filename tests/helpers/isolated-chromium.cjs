// Isolated Chromium for automated checks of this project's own build.
// Never connects to a user's browser or uses their profile.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(check, detail, timeout=15000) {
  const until = Date.now()+timeout;
  let last;
  while(Date.now()<until) {
    try { const result=await check(); if(result)return result; } catch(error){last=error;}
    await delay(75);
  }
  throw new Error('Timeout: '+detail+(last?' ('+last.message+')':''));
}
function browserPath() {
  const candidates=[process.env.MAESTRO_TEST_BROWSER,
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe'),
    '/usr/bin/chromium','/usr/bin/google-chrome'].filter(Boolean);
  const found=candidates.find(file=>fs.existsSync(file));
  if(!found)throw new Error('Set MAESTRO_TEST_BROWSER to an installed Chromium browser');
  return found;
}
async function isolatedBrowser() {
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'maestro-browser-test-'));
  function cleanupProfile() {
    // Only remove this exact generated test directory, never a real browser profile.
    try {
      const resolved=fs.realpathSync(profile),temp=fs.realpathSync(os.tmpdir());
      if(path.dirname(resolved)===temp&&path.basename(resolved).startsWith('maestro-browser-test-'))
        fs.rmSync(resolved,{recursive:true,force:true,maxRetries:3,retryDelay:200});
    }catch{/* An exited browser may briefly retain a lock; OS temp is disposable. */}
  }
  const child=spawn(browserPath(),['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
    '--disable-background-networking','--disable-component-update','--disable-extensions',
    '--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-features=CalculateNativeWinOcclusion',
    // This dedicated offline fixture may run inside an existing OS sandbox.
    // Keep the default Chromium sandbox unless that nested sandbox fails.
    ...(process.env.MAESTRO_TEST_NO_SANDBOX==='1'?['--no-sandbox','--disable-gpu-sandbox']:[]),
    '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],
    {stdio:['ignore','ignore','pipe'],windowsHide:true});
  let diagnostics='';child.stderr.on('data',chunk=>{diagnostics=(diagnostics+chunk).slice(-3000);});
  let ws;
  try {
    const port=await waitFor(()=>{
      const file=path.join(profile,'DevToolsActivePort');
      // Windows may exit the launcher successfully after handing the fresh
      // profile to its browser process. The actual CDP endpoint is authoritative.
      if(fs.existsSync(file))return fs.readFileSync(file,'utf8').split('\n')[0].trim();
      if(child.exitCode!==null&&child.exitCode!==0)throw new Error('Browser exited: '+child.exitCode);
      return false;
    },'isolated browser debugging port',20000);
    const target=await waitFor(async()=>{
      const list=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
      return list.find(t=>t.type==='page');
    },'test tab');
    ws=new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
    let seq=0;const pending=new Map(),events=[];
    ws.addEventListener('message',event=>{
      const response=JSON.parse(event.data);
      if(response.id){const entry=pending.get(response.id);if(!entry)return;pending.delete(response.id);clearTimeout(entry.timer);response.error?entry.reject(new Error(response.error.message)):entry.resolve(response.result);}
      else events.push(response);
    });
    function send(method, params={}) {
      return new Promise((resolve,reject)=>{
        const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP timeout '+method));},20000);
        pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
      });
    }
    async function evaluate(expression) {
      const response=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});
      if(response.exceptionDetails)throw new Error(response.exceptionDetails.exception?.description||response.exceptionDetails.text);
      return response.result.value;
    }
    async function viewport(width,height) {
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    }
    async function close() {
      try {await send('Browser.close');}catch{}
      try{ws.close();}catch{}
      child.kill();
      await delay(350);cleanupProfile();
    }
    await send('Runtime.enable');await send('Page.enable');await send('Log.enable');
    return {send,evaluate,viewport,close,events};
  }catch(error){try{ws?.close();}catch{}child.kill();await delay(350);cleanupProfile();throw new Error(error.message+'\n'+diagnostics);}
}
module.exports={isolatedBrowser,waitFor,delay};
