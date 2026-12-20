// Account pages support /ko, /ja, /zh-tw, /zh and the unprefixed default language.
// Keep old extension links and unsupported locale links usable. Restrict the
// fallback to account pages so unrelated missing URLs still return a 404.
const SUPPORTED_ACCOUNT_PREFIXES = new Set(['ko', 'ja', 'zh-tw', 'zh']);

export function accountLocaleRedirect(request: Request): Response | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const url = new URL(request.url);
  const match = /^\/([a-z]{2}(?:-[a-z0-9]{2,8})*)\/(settings(?:\/.*)?|learning-library\/?|sign-in\/?|sign-up\/?)$/i.exec(url.pathname);
  if (!match || SUPPORTED_ACCOUNT_PREFIXES.has(match[1].toLowerCase())) {
    return null;
  }
  return new Response(null, {
    status: 302,
    headers: { Location: `/${match[2]}${url.search}` },
  });
}
