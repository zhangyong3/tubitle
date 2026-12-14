import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';

import { m } from '@/paraglide/messages.js';

const extensionId = 'njgmilmnklbdmmjnioaealhcolbmhfcn';
const storeUrl = `https://chromewebstore.google.com/detail/tubitle-youtube-bilingual/${extensionId}`;

type ExtensionRuntime = {
  lastError?: { message?: string };
  sendMessage: (
    id: string,
    message: { type: string },
    callback: (response: unknown) => void
  ) => void;
};

function checkInstalled(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  const runtime = (
    window as unknown as { chrome?: { runtime?: ExtensionRuntime } }
  ).chrome?.runtime;
  if (!runtime?.sendMessage) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => resolve(false), 2000);
    try {
      runtime.sendMessage(
        extensionId,
        { type: 'TUBITLE_INSTALL_STATUS' },
        (response) => {
          window.clearTimeout(timeout);
          // Reading lastError also suppresses Chrome's expected missing-extension warning.
          const error = runtime.lastError;
          resolve(
            !error &&
              typeof response === 'object' &&
              response !== null &&
              'installed' in response &&
              response.installed === true
          );
        }
      );
    } catch {
      window.clearTimeout(timeout);
      resolve(false);
    }
  });
}

export function ChromeInstallButton({
  utm,
}: { utm?: { source: string; medium: string } } = {}) {
  const { data: installed = false } = useQuery({
    queryKey: ['tubitle-extension-installed'],
    queryFn: checkInstalled,
    refetchInterval: 10000,
    refetchOnWindowFocus: 'always',
  });
  const href = utm
    ? `${storeUrl}?${new URLSearchParams({ utm_source: utm.source, utm_medium: utm.medium })}`
    : storeUrl;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="tt-button"
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="shrink-0"
      >
        <path fill="#EA4335" d="M12 12 1.61 6A12 12 0 0 1 22.39 6H12Z" />
        <path fill="#34A853" d="m12 12-6 10.39A12 12 0 0 1 1.61 6l5.2 9Z" />
        <path fill="#FBBC05" d="M12 12h10.39A12 12 0 0 1 6 22.39l5.2-9Z" />
        <path fill="#FBBC05" d="M12 6h10.39A12 12 0 0 1 12 24V12Z" />
        <circle cx="12" cy="12" r="5.5" fill="#fff" />
        <circle cx="12" cy="12" r="4.5" fill="#4285F4" />
      </svg>
      {m['tubitle.extension.install']()}
      {installed && (
        <Check size={18} aria-label={m['tubitle.extension.installed']()} />
      )}
    </a>
  );
}
