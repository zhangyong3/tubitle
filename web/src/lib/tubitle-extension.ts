export const tubitleExtensionId = 'njgmilmnklbdmmjnioaealhcolbmhfcn';

type ExtensionRuntime = {
  lastError?: { message?: string };
  sendMessage: (id: string, message: { type: string }, callback: (response: unknown) => void) => void;
};

export function requestTubitleExtension(type: string): Promise<unknown> {
  if (typeof window === 'undefined') return Promise.resolve(undefined);
  const runtime = (window as Window & { chrome?: { runtime?: ExtensionRuntime } }).chrome?.runtime;
  if (!runtime?.sendMessage) return Promise.resolve(undefined);
  return new Promise(resolve => {
    const timeout = window.setTimeout(() => resolve(undefined), 2000);
    try {
      runtime.sendMessage(tubitleExtensionId, { type }, response => {
        window.clearTimeout(timeout);
        // Read lastError even when the extension is missing.
        resolve(runtime.lastError ? undefined : response);
      });
    } catch {
      window.clearTimeout(timeout);
      resolve(undefined);
    }
  });
}
