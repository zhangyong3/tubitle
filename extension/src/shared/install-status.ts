// Keep the public website bridge limited to installation detection.
export function handleInstallStatus(
  message: unknown,
  sender: Pick<chrome.runtime.MessageSender, 'url'>,
  sendResponse: (response: { installed: true }) => void,
): void {
  if (!message || typeof message !== 'object' || !('type' in message) || message.type !== 'TUBITLE_INSTALL_STATUS') return;
  try {
    const url = new URL(sender.url ?? '');
    const trusted = ['https://tubitle.com', 'https://www.tubitle.com'].includes(url.origin) ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
    if (trusted) sendResponse({ installed: true });
  } catch { /* Ignore messages without a valid website origin. */ }
}
