const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const mainSource = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');

async function resolveGameSource({ env = {}, availableFiles = [], argv = [], saveResult = { canceled: true } } = {}) {
  const launchDirectory = path.resolve('virtual', 'portable game');
  const extractionDirectory = path.resolve('virtual', 'temporary extraction');
  const mainDirectory = path.join(extractionDirectory, 'resources', 'app.asar', 'electron');
  let selected;
  let fileOptions;
  let windows = 0;
  const handlers = {};
  const messages = [];
  const windowEvents={},ipcEvents={},keyEvents={},sent=[],actions=[],timers=[];
  const ipcHandlers = {}, savedFiles = [], saveDialogs = [], externalLinks = [];
  let trustedEvent, windowOpenHandler;

  class BrowserWindow {
    constructor() { windows++; this.webContents = { mainFrame:{}, on(name,handler) {keyEvents[name]=handler;},send(name){sent.push(name);},setWindowOpenHandler(handler){windowOpenHandler=handler;} };trustedEvent={sender:this.webContents,senderFrame:this.webContents.mainFrame}; }
    loadURL(url) { selected = { type: 'url', value: url }; }
    loadFile(file, options) { selected = { type: 'file', value: file }; fileOptions = options === undefined ? undefined : JSON.parse(JSON.stringify(options)); }
    isMinimized() { return false; }
    focus() {}
    setTitle(title) { actions.push('title:'+title); }
    once() {}
    on(name,handler) {windowEvents[name]=handler;}
    reload(){actions.push('reload');}
    close(){actions.push('close');}
  }
  BrowserWindow.getAllWindows = () => [];

  const electron = {
    app: { requestSingleInstanceLock: () => true, whenReady: () => Promise.resolve(), on(name, handler) { handlers[name] = handler; }, quit() {}, getPath: () => path.resolve('virtual', 'Pictures') },
    BrowserWindow,
    globalShortcut: {},
    ipcMain: { on(name,handler) {ipcEvents[name]=handler;}, handle(name, handler) { ipcHandlers[name] = handler; } },
    Menu: { setApplicationMenu() {} },
    shell: { async openExternal(url){externalLinks.push(url);} },
    dialog: { showMessageBox(_window, message) { messages.push(message); return Promise.resolve({response:0}); }, async showSaveDialog(_window, options) { saveDialogs.push(options); return saveResult; } },
  };
  const files = new Set(availableFiles.map(file => path.resolve(file)));
  vm.runInNewContext(mainSource, {
    require(name) {
      if (name === 'electron') return electron;
      if (name === 'path') return path;
      if (name === 'fs') return { existsSync: file => files.has(path.resolve(file)), promises: { async writeFile(file, bytes) { savedFiles.push({ file, bytes }); } } };
      throw new Error(`Unexpected module: ${name}`);
    },
    __dirname: mainDirectory,
    process: { env, argv, execPath: path.join(extractionDirectory, 'Maestro Drilling.exe'), platform: 'win32' },
    setTimeout(callback){timers.push(callback);return timers.length;},clearTimeout(){},
    URL,
    Buffer,
    console: { log() {}, warn() {} },
  });
  await Promise.resolve();
  return { selected, fileOptions, windows, handlers, messages, launchDirectory, extractionDirectory, mainDirectory, ipcHandlers, savedFiles, saveDialogs,windowEvents,ipcEvents,keyEvents,sent,actions,timers,trustedEvent,windowOpenHandler,externalLinks };
}

const launchDirectory = path.resolve('virtual', 'portable game');
const extractionDirectory = path.resolve('virtual', 'temporary extraction');
const externalIndex = path.join(launchDirectory, 'dist', 'index.html');
const extractedIndex = path.join(extractionDirectory, 'dist', 'index.html');
const internalIndex = path.join(extractionDirectory, 'resources', 'app.asar', 'dist', 'index.html');

test('portable EXE loads updates beside the original EXE, not the temporary executable', async () => {
  const { selected } = await resolveGameSource({
    env: { PORTABLE_EXECUTABLE_DIR: launchDirectory },
    availableFiles: [externalIndex, extractedIndex, internalIndex],
  });
  assert.deepEqual(selected, { type: 'file', value: externalIndex });
});

test('an EXE sent without external dist loads its embedded game', async () => {
  const { selected } = await resolveGameSource({
    env: { PORTABLE_EXECUTABLE_DIR: launchDirectory },
    availableFiles: [internalIndex],
  });
  assert.deepEqual(selected, { type: 'file', value: internalIndex });
});

test('a portable EXE ignores unrelated dist in its extraction directory', async () => {
  const { selected } = await resolveGameSource({
    env: { PORTABLE_EXECUTABLE_DIR: launchDirectory },
    availableFiles: [extractedIndex, internalIndex],
  });
  assert.deepEqual(selected, { type: 'file', value: internalIndex });
});

test('unpacked Electron still loads dist beside its executable', async () => {
  const { selected } = await resolveGameSource({ availableFiles: [extractedIndex, internalIndex] });
  assert.deepEqual(selected, { type: 'file', value: extractedIndex });
});

test('an explicit development URL keeps priority', async () => {
  const { selected } = await resolveGameSource({
    env: { VITE_DEV_SERVER_URL: 'http://localhost:3000', PORTABLE_EXECUTABLE_DIR: launchDirectory },
    availableFiles: [externalIndex, internalIndex],
  });
  assert.deepEqual(selected, { type: 'url', value: 'http://localhost:3000/' });
});

test('missing external and embedded bundles show the build instruction', async () => {
  const { selected } = await resolveGameSource({ env: { PORTABLE_EXECUTABLE_DIR: launchDirectory } });
  assert.equal(selected.type, 'url');
  assert.match(selected.value, /^data:text\/html,/);
});

test('retired interface arguments cannot select a different renderer', async () => {
  for (const argv of [[], ['game.exe', '--ui=classic'], ['game.exe', '--ui=modern']]) {
    const result = await resolveGameSource({ argv, availableFiles: [internalIndex] });
    assert.equal(result.fileOptions, undefined);
    assert.equal(result.windows, 1);
    result.handlers['second-instance']({}, ['game.exe', '--ui=classic']);
    assert.equal(result.messages.length, 0);
    assert.equal(result.windows, 1);
  }
});

test('development loading preserves URL parameters', async () => {
  const result = await resolveGameSource({ env: { VITE_DEV_SERVER_URL: 'http://localhost:3000/?example=1' } });
  assert.equal(new URL(result.selected.value).searchParams.get('example'), '1');
});

const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000000d494844520000000100000001', 'hex').toString('base64');
test('saving the profile writes PNG bytes only to the path selected in the dialog', async () => {
  const result = await resolveGameSource({ saveResult: { canceled: false, filePath: 'chosen-profile.png' } });
  assert.equal((await result.ipcHandlers['save-profile'](result.trustedEvent, png, '../../well-7.png')).saved, true);
  assert.equal(result.savedFiles[0].file, 'chosen-profile.png');
  assert.equal(result.savedFiles[0].bytes.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(path.basename(result.saveDialogs[0].defaultPath), 'well-7.png');
});
test('canceling profile save does not write a file', async () => {
  const result = await resolveGameSource();
  assert.equal((await result.ipcHandlers['save-profile'](result.trustedEvent, png, 'well.png')).saved, false);
  assert.equal(result.savedFiles.length, 0);
});
test('profile saving rejects other data types and forged PNG before opening a dialog', async () => {
  const result = await resolveGameSource();
  for (const data of [null, 'data:text/html;base64,AAAA', 'data:image/png;base64,AAAA']) await assert.rejects(result.ipcHandlers['save-profile'](result.trustedEvent, data, 'well.png'));
  assert.equal(result.saveDialogs.length, 0);
  assert.equal(result.savedFiles.length, 0);
});


test('closing and reloading wait for an acknowledged session flush',async()=>{
  const r=await resolveGameSource();let blocked=0;
  r.keyEvents['before-input-event']({preventDefault(){blocked++;}},{type:'keyDown',key:'F5'});
  assert.equal(blocked,1);assert.deepEqual(r.sent,['flush-session']);assert.deepEqual(r.actions,[]);
  r.ipcEvents['session-flushed'](r.trustedEvent,true);assert.deepEqual(r.actions,['reload']);
  r.windowEvents.close({preventDefault(){blocked++;}});assert.equal(blocked,2);
  r.ipcEvents['session-flushed'](r.trustedEvent,true);assert.deepEqual(r.actions,['reload','close']);
  r.windowEvents.close({preventDefault(){throw Error('closing should be allowed after flush');}});
});
test('an unresponsive save or failed flush keeps the game open unless the player chooses otherwise',async()=>{
  const r=await resolveGameSource();r.windowEvents.close({preventDefault(){}});
  await r.timers[0]();assert.deepEqual(r.actions,[]);
  assert.equal(r.messages.at(-1).buttons[0],'Остаться в игре');
});
test('native dialogs follow the selected renderer language',async()=>{
  const r=await resolveGameSource();r.ipcEvents['set-ui-language'](r.trustedEvent,'en');
  assert.equal(r.actions.at(-1),'title:Drilling Maestro');
  await r.ipcHandlers['save-profile'](r.trustedEvent,png,'well.png');assert.equal(r.saveDialogs.at(-1).title,'Save well profile');
  r.ipcEvents['set-ui-language'](r.trustedEvent,'invalid');r.windowEvents.close({preventDefault(){}});await r.timers[0]();assert.equal(r.messages.at(-1).buttons[0],'Stay in game');
});

test('desktop bridge rejects foreign frames, and references open only in the external browser',async()=>{
  const r=await resolveGameSource();
  const foreign={sender:r.trustedEvent.sender,senderFrame:{}};
  assert.throws(()=>r.ipcHandlers['load-session'](foreign),/Untrusted renderer/);
  await assert.rejects(r.ipcHandlers['save-profile'](foreign,png,'well.png'),/Untrusted renderer/);
  r.ipcEvents['set-ui-language'](foreign,'en');assert.deepEqual(r.actions,[]);
  assert.equal(r.windowOpenHandler({url:'https://example.org/reference'}).action,'deny');
  assert.equal(r.windowOpenHandler({url:'file:///untrusted.txt'}).action,'deny');
  assert.equal(r.windowOpenHandler({url:'javascript:alert(1)'}).action,'deny');
  assert.deepEqual(r.externalLinks,['https://example.org/reference']);
  let prevented=false;r.keyEvents['will-navigate']({preventDefault(){prevented=true;}},'https://example.org/source');
  assert.ok(prevented);assert.deepEqual(r.externalLinks,['https://example.org/reference','https://example.org/source']);
});

test('a remote development URL cannot load the privileged renderer',async()=>{
  const r=await resolveGameSource({env:{VITE_DEV_SERVER_URL:'https://example.org/'},availableFiles:[internalIndex]});
  assert.deepEqual(r.selected,{type:'file',value:internalIndex});
});
