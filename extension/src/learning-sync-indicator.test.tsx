import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DismissibleNotice, LearningLibraryLink, LearningSyncStatusView } from './learning-sync-indicator';
import { setUiLanguage, t } from './shared/i18n';
import { learningPageUrl, TRANSCRIPT_PDF_SIGN_IN_REQUIRED } from './shared/learning-sync';

it('renders no bar during sign-in checks or normal sync, including pending uploads', () => {
  expect(renderToStaticMarkup(<LearningSyncStatusView />)).toBe('');
  expect(renderToStaticMarkup(<LearningSyncStatusView status={{ connected: false, pending: 0 }} />)).toBe('');
  expect(renderToStaticMarkup(<LearningSyncStatusView status={{
    connected: true, name: 'Alice', pending: 2, today: { sentences: 42, durationMs: 3723000 }
  }} />)).toBe('');
  expect(renderToStaticMarkup(<LearningSyncStatusView checkingOwner status={{ connected: false, pending: 0, error: 'Connection failed' }} />)).toBe('');
});

it('shows a dismissible alert on sync errors', () => {
  setUiLanguage('en');
  const html = renderToStaticMarkup(<LearningSyncStatusView status={{ connected: true, pending: 3, error: 'Connection failed' }} />);
  expect(html).toContain('role="alert"');
  expect(html).toContain('Connection failed');
  expect(html).toContain('aria-label="Dismiss notice"');
  expect(html).not.toContain('pending uploads');
});

it('keeps the sign-in link for an AI login error', () => {
  setUiLanguage('zh-CN');
  const html = renderToStaticMarkup(<LearningSyncStatusView status={{ connected: false, pending: 0 }} loginNotice="请先登录 Tubitle 后使用 AI 解析" />);
  expect(html).toContain('/zh/sign-in');
  expect(html).toContain('请先登录 Tubitle 后使用 AI 解析');
  expect(html).toContain('aria-label="关闭提示"');
  expect(renderToStaticMarkup(<LearningSyncStatusView status={{ connected: true, pending: 0 }} loginNotice="请先登录 Tubitle 后使用 AI 解析" />)).toBe('');
});

it('shows a dismissible sign-in reminder for a guest lookup', () => {
  setUiLanguage('zh-CN');
  const dismissLookupReminder = () => undefined;
  const status = { connected: false, pending: 0, owner: null };
  const html = renderToStaticMarkup(<LearningSyncStatusView status={status} dismissLookupReminder={dismissLookupReminder} />);
  expect(html).toContain('role="status"');
  expect(html).toContain('登录后同步学习记录');
  expect(html).toContain('/zh/sign-in');
  expect(html).toContain('aria-label="关闭提示"');
  expect(renderToStaticMarkup(<LearningSyncStatusView status={status} />)).toBe('');
  expect(renderToStaticMarkup(<LearningSyncStatusView status={{ connected: true, pending: 0 }} dismissLookupReminder={dismissLookupReminder} />)).toBe('');
});

it('keeps the guest reminder dismiss button mounted while focus rechecks the account', () => {
  setUiLanguage('en');
  const html = renderToStaticMarkup(<LearningSyncStatusView
    status={{ connected: false, pending: 0, owner: null }}
    checkingOwner
    dismissLookupReminder={() => undefined}
  />);
  expect(html).toContain('Sign in to sync your learning history');
  expect(html).toContain('aria-label="Dismiss notice"');
});

it('shows the short PDF sign-in reminder in a dismissible info bar', () => {
  setUiLanguage('en');
  const html = renderToStaticMarkup(<DismissibleNotice onDismiss={() => undefined}>
    {t(TRANSCRIPT_PDF_SIGN_IN_REQUIRED)}
  </DismissibleNotice>);
  expect(html).toContain('role="status">Sign in to download the PDF.');
  expect(html).toContain('aria-label="Dismiss notice"');
});

it.each([
  ['zh-CN', '/zh'],
  ['zh-TW', '/zh'],
  ['en', ''],
  ['ja', '/ja'],
  ['fr', ''],
  ['de', ''],
])('opens the localized learning library in a new tab for %s', (language, prefix) => {
  setUiLanguage(language);
  const link = renderToStaticMarkup(<LearningLibraryLink />);
  expect(link).toMatch(new RegExp(`href="https?://[^/]+${prefix}/learning-library"`));
  expect(link).toContain('target="_blank"');
});

it.each([
  ['en', '/pricing'],
  ['zh-CN', '/zh/pricing'],
  ['zh-TW', '/zh/pricing'],
  ['ja', '/ja/pricing'],
])('opens the pricing page matching %s', (language, path) => {
  expect(new URL(learningPageUrl('pricing', language)).pathname).toBe(path);
});
