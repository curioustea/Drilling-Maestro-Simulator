const { contextBridge, ipcRenderer } = require('electron');

// Expose safe desktop platform APIs to renderer if needed
contextBridge.exposeInMainWorld('desktopAPI', {
  isDesktop: true,
  platform: process.platform,
  version: process.versions.electron,
  setLanguage: language => ipcRenderer.send('set-ui-language',language),
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  quitApp: () => ipcRenderer.send('quit-app'),
  saveProfile: (dataUrl, fileName) => ipcRenderer.invoke('save-profile', dataUrl, fileName),
  loadSession: () => ipcRenderer.invoke('load-session'),
  saveSession: (text,preserveBackup) => ipcRenderer.invoke('save-session', text,preserveBackup),
  onSessionFlush: callback => {
    const listener=()=>callback();ipcRenderer.on('flush-session',listener);
    return ()=>ipcRenderer.removeListener('flush-session',listener);
  },
  sessionFlushed: success => ipcRenderer.send('session-flushed',success),
});
