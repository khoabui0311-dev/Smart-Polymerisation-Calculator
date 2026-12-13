/** Where the app runs: the Windows/desktop shell (Electron) or a normal browser tab. */
declare const __APP_VERSION__: string;

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
export const IS_DESKTOP = typeof navigator !== 'undefined' && /\bElectron\//.test(navigator.userAgent);
/** "on this computer" in the desktop app, "in this browser" otherwise. */
export const WHERE = IS_DESKTOP ? 'on this computer' : 'in this browser';
