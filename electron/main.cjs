const { app, BrowserWindow, ipcMain, Menu, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let sessionStore, pendingExit = null, allowClose = false, flushTimer;
let uiLanguage='ru';
const nativeText={
  ru:{name:'Маэстро бурения',saveFailed:'Не удалось сохранить скважину.',saveDetail:'Можно остаться в игре и повторить сохранение или выйти без последних изменений.',stay:'Остаться в игре',leave:'Продолжить без сохранения',profile:'Сохранить профиль скважины',png:'Изображение PNG',build:'Запустите сборку: npm run build'},
  en:{name:'Drilling Maestro',saveFailed:'Unable to save the well.',saveDetail:'Stay in the game and retry saving, or exit without the latest changes.',stay:'Stay in game',leave:'Continue without saving',profile:'Save well profile',png:'PNG image',build:'Run the build: npm run build'},
};
const native=()=>nativeText[uiLanguage];
const windowTitle=()=>`${native().name} ${app.getVersion?.() || ''}`.trim();
const trustedRenderer=event=>!!mainWindow&&event?.sender===mainWindow.webContents&&event.senderFrame===mainWindow.webContents.mainFrame;
function requireTrustedRenderer(event) { if(!trustedRenderer(event))throw new Error('Untrusted renderer'); }
function externalWebUrl(value) {
  try { const url=new URL(value);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.toString():null; }
  catch {return null;}
}
function openExternalReference(value) { const url=externalWebUrl(value);if(url)void shell.openExternal(url).catch(()=>{}); }
ipcMain.on('set-ui-language',(event,language)=>{if(!trustedRenderer(event)||(language!=='ru'&&language!=='en'))return;uiLanguage=language;mainWindow?.setTitle(windowTitle());});
const store = () => sessionStore ||= require('./session-store.cjs').createSessionStore(app.getPath('userData'));
ipcMain.handle('load-session', event => { requireTrustedRenderer(event);return store().load(); });
ipcMain.handle('save-session', (event, text,preserveBackup) => { requireTrustedRenderer(event);return store().save(text,preserveBackup===true); });
function flushBefore(action) {
  if (pendingExit) return;
  pendingExit=action;
  mainWindow.webContents.send('flush-session');
  flushTimer=setTimeout(()=>finishFlush(false),8000);
}
async function finishFlush(success) {
  clearTimeout(flushTimer);
  const action=pendingExit;pendingExit=null;
  if (!action) return;
  if (!success) {
    const text=native();
    const response=await dialog.showMessageBox(mainWindow,{type:'warning',message:text.saveFailed,detail:text.saveDetail,buttons:[text.stay,text.leave],defaultId:0,cancelId:0});
    if(response.response!==1)return;
  }
  if(action==='reload')mainWindow.reload();else{allowClose=true;mainWindow.close();}
}
ipcMain.on('session-flushed', (event,success) => {if(trustedRenderer(event))void finishFlush(success===true);});

ipcMain.handle('save-profile', async (event, dataUrl, fileName) => {
  requireTrustedRenderer(event);
  if (typeof dataUrl !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(dataUrl) || dataUrl.length > 12000000) throw new Error('Invalid profile image');
  const bytes = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
  if (bytes.length < 24 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Invalid PNG');
  const safeName = typeof fileName === 'string' ? path.basename(fileName).replace(/[^\w.\-]/g, '_').slice(0, 100).replace(/\.png$/i, '') : 'well-profile';
  const result = await dialog.showSaveDialog(mainWindow, {
    title: native().profile, defaultPath: path.join(app.getPath('pictures'), `${safeName || 'well-profile'}.png`),
    filters: [{ name: native().png, extensions: ['png'] }],
  });
  if (result.canceled || !result.filePath) return { saved: false };
  await fs.promises.writeFile(result.filePath, bytes);
  return { saved: true };
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 650,
    title: windowTitle(),
    backgroundColor: '#090d16',
    autoHideMenuBar: true,
    show: false, // Don't show until ready-to-show to avoid white flicker
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  });

  // Remove default menu bar for clean game UI
  Menu.setApplicationMenu(null);
  // References open in the user's normal browser, never in a privileged game window.
  mainWindow.webContents.setWindowOpenHandler(({url})=>{openExternalReference(url);return {action:'deny'};});
  mainWindow.webContents.on('will-navigate',(event,url)=>{event.preventDefault();openExternalReference(url);});
  mainWindow.webContents.on('will-redirect',event=>event.preventDefault());

  // Determine game source:
  // 1. Dev Server if specified
  const candidateDevUrl=externalWebUrl(process.env.VITE_DEV_SERVER_URL);
  const devUrl=candidateDevUrl&&['localhost','127.0.0.1','[::1]'].includes(new URL(candidateDevUrl).hostname)?candidateDevUrl:null;
  if (devUrl) {
    const url = new URL(devUrl);
    mainWindow.loadURL(url.toString());
  } else {
    // 2. Hot-update check: if an external 'dist' folder exists right next to the .exe,
    // load it first. This enables instant updates without recompiling the executable!
    // A portable app runs from a temporary extraction directory. NSIS supplies
    // the original EXE directory separately; use it to find persistent updates.
    const exeDir = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
    const externalDist = path.join(exeDir, 'dist', 'index.html');
    const internalDist = path.join(__dirname, '../dist', 'index.html');

    if (fs.existsSync(externalDist)) {
      console.log('Loading updated bundle from:', externalDist);
      mainWindow.loadFile(externalDist);
    } else if (fs.existsSync(internalDist)) {
      console.log('Loading packaged bundle from:', internalDist);
      mainWindow.loadFile(internalDist);
    } else {
      console.warn('Neither external nor internal dist found. Waiting for build...');
      mainWindow.loadURL('data:text/html,<h2>'+native().build+'</h2>');
    }
  }

  // Graceful show on ready
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Keyboard shortcuts:
  // F11: Toggle Fullscreen
  // F5 / Ctrl+R: Reload
  // F12 / Ctrl+Shift+I: DevTools for debugging
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown') {
      if (input.key === 'F11') {
        mainWindow.setFullScreen(!mainWindow.isFullScreen());
        event.preventDefault();
      } else if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
        flushBefore('reload');
        event.preventDefault();
      } else if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
        mainWindow.webContents.toggleDevTools();
        event.preventDefault();
      }
    }
  });

  // Handle IPC calls
  ipcMain.on('toggle-fullscreen', (event) => {
    if (trustedRenderer(event)) {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  ipcMain.on('quit-app', (event) => {
    if(trustedRenderer(event))app.quit();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.on('close', event => {
    if (allowClose) return;
    event.preventDefault();flushBefore('close');
  });
}

// Single instance lock (prevent multiple instances opening concurrently)
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();

    }
  });

  app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
