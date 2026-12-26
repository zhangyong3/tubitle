// Guard against a successful build with an unavailable Inlang message plugin.
import { readFileSync } from 'node:fs';
import { m } from '../src/paraglide/messages.js';
import { deLocalizeUrl, extractLocaleFromUrl, localizeUrl } from '../src/paraglide/runtime.js';

for (const key of [
  'tubitle.hero.title',
  'tubitle.library.title',
  'tubitle.library.page',
  'common.sign.sign_in_title',
]) {
  if (typeof m[key] !== 'function')
    throw new Error(`Missing compiled message: ${key}`);
  for (const locale of ['en', 'zh']) {
    const value = m[key]({ page: 2 }, { locale });
    if (typeof value !== 'string' || !value.trim())
      throw new Error(`Empty ${locale} message: ${key}`);
  }
}

for (const key of [
  'tubitle.home.metadata.title',
  'tubitle.home.metadata.description',
  'tubitle.hero.title',
  'tubitle.showcase.subTitle',
  'tubitle.faq.5.a',
]) {
  const japanese = m[key]({}, { locale: 'ja' });
  if (!japanese.trim() || japanese === m[key]({}, { locale: 'en' })) {
    throw new Error(`Missing Japanese homepage translation: ${key}`);
  }
}

const readCatalog = (locale) =>
  JSON.parse(readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), 'utf8'));
const english = readCatalog('en');
const japanese = readCatalog('ja');
const accountKeys = Object.keys(english).filter((key) =>
  /^(?:settings\.|tubitle\.(?:library|practice|membership|wordnet)\.|podcast\.|common\.sign\.|guest_posts\.(?!landing\.))/.test(key)
);
for (const key of accountKeys) {
  if (!japanese[key]?.trim() || typeof m[key] !== 'function') {
    throw new Error(`Missing Japanese account message: ${key}`);
  }
  const equivalents = (value) => (value.match(/\{[^{}]+\}/g) ?? []).sort().join('|');
  if (equivalents(english[key]) !== equivalents(japanese[key])) {
    throw new Error(`Japanese message arguments differ: ${key}`);
  }
}

for (const path of [
  '/learning-library', '/settings', '/settings/', '/settings/profile',
  '/settings/practice', '/settings/podcasts', '/settings/membership',
  '/settings/billing', '/settings/payments', '/settings/credits',
  '/settings/apikeys', '/settings/tickets', '/settings/guest-posts',
  '/settings/guest-posts/test-id', '/sign-in', '/sign-up', '/forgot-password',
  '/reset-password', '/verify-email', '/redeem-invite', '/auth-callback',
]) {
  const original = new URL(`https://tubitle.com${path}?page=2`);
  for (const locale of ['en', 'zh', 'ja']) {
    const localized = localizeUrl(original, { locale });
    const expected = locale === 'en' ? path : `/${locale}${path}`;
    if (localized.pathname !== expected || localized.search !== original.search ||
        extractLocaleFromUrl(localized) !== locale || deLocalizeUrl(localized).pathname !== path) {
      throw new Error(`Incorrect ${locale} account route: ${localized.href}`);
    }
  }
}

for (const path of [
  '/youtube-ai-speaking',
  '/tools/dictionary',
  '/tools/epub-reader',
  '/blog',
  '/blog/speak-vs-tubitle',
  '/blog/language-reactor-alternative',
  '/blog/trancy-alternative',
]) {
  const original = new URL(`https://tubitle.com${path}`);
  for (const [locale, prefix] of [
    ['en', ''],
    ['ja', '/ja'],
    ['ko', '/ko'],
    ['zh-TW', '/zh-tw'],
    ['zh', '/zh'],
  ]) {
    const localized = localizeUrl(original, { locale });
    const expected = `${prefix}${path}`;
    if (
      localized.pathname !== expected ||
      extractLocaleFromUrl(localized) !== locale ||
      deLocalizeUrl(localized).pathname !== path
    ) {
      throw new Error(`Incorrect ${locale} blog route: ${localized.href}`);
    }
  }
}

console.log(
  'Verified compiled messages and localized account routes, including Japanese account and homepage messages.'
);
