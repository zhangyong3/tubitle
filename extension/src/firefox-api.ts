// Firefox exposes promise-based WebExtension methods on the browser namespace.
declare const browser: typeof globalThis.chrome;
export const chrome = browser;
