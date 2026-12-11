import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountLocaleRedirect } from '../src/lib/account-locale-redirect';

test('unsupported account locales redirect to the default page and preserve query strings', () => {
  for (const locale of ['en', 'ja', 'fr', 'de', 'pt-BR', 'zh-CN']) {
    const response = accountLocaleRedirect(new Request(`http://127.0.0.1:3100/${locale}/settings/credits?from=extension`));
    assert.equal(response?.status, 302);
    assert.equal(response?.headers.get('Location'), '/settings/credits?from=extension');
  }
  assert.equal(accountLocaleRedirect(new Request('https://tubitle.com/en/settings'))?.headers.get('Location'), '/settings');
  assert.equal(accountLocaleRedirect(new Request('https://tubitle.com/ja/learning-library?from=extension'))?.headers.get('Location'), '/learning-library?from=extension');
  assert.equal(accountLocaleRedirect(new Request('https://tubitle.com/ja/sign-in'))?.headers.get('Location'), '/sign-in');
});

test('supported locales, non-account pages and write requests are unchanged', () => {
  for (const path of ['/settings', '/zh/settings', '/learning-library', '/zh/learning-library', '/zh/sign-in', '/ja', '/en/nonexistent', '/api/settings', '/assets/settings']) {
    assert.equal(accountLocaleRedirect(new Request(`https://tubitle.com${path}`)), null);
  }
  assert.equal(accountLocaleRedirect(new Request('https://tubitle.com/en/settings', { method: 'POST' })), null);
});
