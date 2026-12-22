import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Check } from 'lucide-react';

import { m } from '@/paraglide/messages.js';

import { requestTubitleExtension, tubitleExtensionId } from '@/lib/tubitle-extension';

const storeUrl = `https://chromewebstore.google.com/detail/tubitle-youtube-bilingual/${tubitleExtensionId}`;

async function checkInstalled(): Promise<boolean> {
  const response = await requestTubitleExtension('TUBITLE_INSTALL_STATUS');
  return !!response && typeof response === 'object' && 'installed' in response && response.installed === true;
}

export function ChromeInstallButton({
  utm,
}: { utm?: { source: string; medium: string } } = {}) {
  const { data: installed = false } = useQuery({
    queryKey: ['tubitle-extension-installed'],
    queryFn: checkInstalled,
    refetchInterval: ({ state }) =>
      state.data || state.status === 'error' ? false : 10000,
    refetchOnWindowFocus: 'always',
  });
  const storeHref = utm
    ? `${storeUrl}?${new URLSearchParams({ utm_source: utm.source, utm_medium: utm.medium })}`
    : storeUrl;
  const href = installed ? 'https://www.youtube.com/' : storeHref;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="tt-button"
    >
      {installed ? (
        <Check size={18} aria-hidden="true" className="shrink-0" />
      ) : (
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
      )}
      {installed
        ? m['tubitle.extension.installedOpenYoutube']()
        : m['tubitle.extension.install']()}
      <ArrowUpRight size={16} aria-hidden="true" className="shrink-0" />
    </a>
  );
}
