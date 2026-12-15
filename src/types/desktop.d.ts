export {};
declare global {
  interface Window {
    desktopAPI?: {
      isDesktop: boolean; platform: string; version: string;
      setLanguage?: (language:'ru'|'en') => void;
      toggleFullscreen: () => void; quitApp: () => void;
      saveProfile: (dataUrl: string, fileName: string) => Promise<{ saved: boolean }>;
      loadSession: () => Promise<{primary:string|null;backup:string|null}>;
      saveSession: (text:string,preserveBackup?:boolean) => Promise<{saved:boolean}>;
      onSessionFlush: (callback:()=>void) => (()=>void);
      sessionFlushed: (success:boolean) => void;
    };
  }
}
