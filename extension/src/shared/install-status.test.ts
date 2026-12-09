import { describe, expect, it, vi } from 'vitest';
import { handleInstallStatus } from './install-status';

describe('website installation detection', () => {
  it.each(['https://tubitle.com/zh', 'https://www.tubitle.com/', 'http://127.0.0.1:3100/', 'http://localhost:3100/'])('responds to the website at %s', (url) => {
    const reply = vi.fn();
    handleInstallStatus({ type: 'TUBITLE_INSTALL_STATUS' }, { url }, reply);
    expect(reply).toHaveBeenCalledWith({ installed: true });
  });

  it.each(['https://tubitle.com.evil.test/', 'http://tubitle.com/', 'https://other.test/', undefined])('ignores untrusted sender %s', (url) => {
    const reply = vi.fn();
    handleInstallStatus({ type: 'TUBITLE_INSTALL_STATUS' }, { url }, reply);
    expect(reply).not.toHaveBeenCalled();
  });

  it.each([null, {}, { type: 'GET_SETTINGS' }, { type: 'UPDATE_SETTINGS' }])('ignores all other requests: %j', (message) => {
    const reply = vi.fn();
    handleInstallStatus(message, { url: 'https://tubitle.com/' }, reply);
    expect(reply).not.toHaveBeenCalled();
  });
});
