import { createElement } from 'react';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { oneTap } from 'better-auth/plugins';

import { db } from '@/core/db';
import { isCloudflareWorker, TCP_PROVIDERS } from '@/core/db/runtime';
import type { EmailProvider } from '@/core/email';
import { CloudflareEmailProvider } from '@/core/email/cloudflare';
import { ResendProvider } from '@/core/email/resend';
import { VerifyEmail } from '@/core/email/templates/verify-email';
import { AUTH_SECRET_PLACEHOLDER, envConfigs } from '@/config';
import * as schema from '@/config/db/schema';
import { accountMessageLocale } from '@/config/locale';
import { getAllConfigs } from '@/modules/config/service';
import { grantForNewUser } from '@/modules/credits/service';
import { attributeUserOnSignup } from '@/modules/affiliate/service';
import {
  AFFILIATE_REF_COOKIE,
  AFFILIATE_SUB_COOKIE,
} from '@/lib/affiliate';
import { grantRoleForNewUser } from '@/modules/rbac/service';
import {
  getClientIpFromCtx,
  getCookieFromCtx,
  getCountryFromCtx,
  getHeaderValue,
  guessLocaleFromAcceptLanguage,
  REFERRER_COOKIE,
  sanitizeReferrer,
  sanitizeUtm,
} from '@/lib/cookie';
import { getUuid } from '@/lib/hash';
import {
  normalizeQuotaTimeZone,
  REGISTRATION_TIME_ZONE_COOKIE,
} from '@/lib/quota-timezone';
import { m } from '@/paraglide/messages.js';

function assertProductionAuthSecret() {
  // Only enforce at runtime in production.
  if (process.env.NODE_ENV !== 'production') return;
  const secret = envConfigs.auth_secret;
  if (!secret || secret === AUTH_SECRET_PLACEHOLDER) {
    throw new Error(
      'AUTH_SECRET is missing or still set to the development placeholder. ' +
        'Generate one with `openssl rand -base64 32` and set it before serving traffic.'
    );
  }
}

// Browsers share cookies across ports, so several projects on localhost would
// overwrite each other's session cookie. AUTH_COOKIE_PREFIX wins; in dev the
// app name gives each project its own cookie names. Production keeps
// better-auth's default so existing sessions survive an upgrade.
export function getAuthCookiePrefix(): string {
  const source =
    envConfigs.auth_cookie_prefix ||
    (process.env.NODE_ENV === 'production' ? '' : envConfigs.app_name);
  const slug = (source || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'better-auth';
}

const recentVerificationEmailSentAt = new Map<string, number>();
const VERIFICATION_EMAIL_MIN_INTERVAL_MS = 60_000;

function getDatabaseProvider(provider: string): 'sqlite' | 'pg' | 'mysql' {
  switch (provider) {
    case 'sqlite':
    case 'turso':
    case 'd1':
      return 'sqlite';
    case 'postgresql':
    case 'postgres':
      return 'pg';
    case 'mysql':
      return 'mysql';
    default:
      throw new Error(`Unsupported database provider for auth: ${provider}`);
  }
}

// workerd forbids reusing TCP sockets across requests ("Cannot perform I/O on
// behalf of a different request"). drizzleAdapter(db()) bakes the postgres/
// mysql client in at construction, so a cached auth instance makes an OAuth
// callback query `verification` with the initiating request's client —
// better-auth swallows the error as please_restart_the_process. Rebuild per
// request on Workers; db() hands out that request's own client there.

const canCacheAuthInstance = !(
  isCloudflareWorker && TCP_PROVIDERS.includes(envConfigs.database_provider)
);

let authInstance: any;
let socialConfigsSignature = '';
let emailEnabledLoaded = true;
let emailVerificationEnabledLoaded = false;

function getSocialProviders(configs: Record<string, string>) {
  const providers: Record<string, any> = {};

  if (configs.google_client_id && configs.google_client_secret) {
    providers.google = {
      clientId: configs.google_client_id,
      clientSecret: configs.google_client_secret,
    };
  }

  if (configs.github_client_id && configs.github_client_secret) {
    providers.github = {
      clientId: configs.github_client_id,
      clientSecret: configs.github_client_secret,
    };
  }

  return providers;
}

function getSocialSignature(configs: Record<string, string>) {
  return [
    configs.google_client_id || '',
    configs.google_client_secret || '',
    configs.github_client_id || '',
    configs.github_client_secret || '',
    // Including the one-tap flag here so toggling it without changing
    // credentials still rebuilds authInstance (which owns the plugin list).
    configs.google_one_tap_enabled || '',
  ].join('|');
}

/**
 * Build the configured email provider from admin settings.
 * Returns null if the chosen provider is not fully configured.
 */
function getEmailProvider(
  configs: Record<string, string>
): { provider: EmailProvider; from: string } | null {
  const selected = configs.email_provider || 'resend';

  if (selected === 'cloudflare') {
    const apiToken = configs.cloudflare_email_api_token;
    const accountId = configs.cloudflare_email_account_id;
    const from = configs.cloudflare_email_sender_email;
    if (!apiToken || !accountId || !from) return null;
    return {
      provider: new CloudflareEmailProvider({
        apiToken,
        accountId,
        defaultFrom: from,
      }),
      from,
    };
  }

  // Default: resend
  const apiKey = configs.resend_api_key;
  const from = configs.resend_sender_email;
  if (!apiKey || !from) return null;
  return { provider: new ResendProvider({ apiKey, defaultFrom: from }), from };
}

/** Check whether email sending is available for the selected provider */
function isEmailConfigured(configs: Record<string, string>): boolean {
  return getEmailProvider(configs) !== null;
}

function getAuthPlugins(configs: Record<string, string> | undefined) {
  if (!configs) return [];
  const plugins: any[] = [];
  if (configs.google_client_id && configs.google_one_tap_enabled === 'true') {
    plugins.push(oneTap());
  }
  return plugins;
}

export function getAuth(configs?: Record<string, string>) {
  assertProductionAuthSecret();
  // Rebuild if any social provider credential changed
  if (configs) {
    const nextSignature = getSocialSignature(configs);
    if (nextSignature !== socialConfigsSignature) {
      authInstance = null;
      socialConfigsSignature = nextSignature;
    }
  }

  // Rebuild if the email-auth flag changed
  if (configs) {
    const nextEmailEnabled = configs.email_auth_enabled !== 'false';
    if (nextEmailEnabled !== emailEnabledLoaded) {
      authInstance = null;
      emailEnabledLoaded = nextEmailEnabled;
    }
  }

  // Rebuild if the email-verification flag changed
  if (configs) {
    const nextVerificationEnabled =
      configs.email_verification_enabled === 'true' &&
      isEmailConfigured(configs);
    if (nextVerificationEnabled !== emailVerificationEnabledLoaded) {
      authInstance = null;
      emailVerificationEnabledLoaded = nextVerificationEnabled;
    }
  }

  if (authInstance) return authInstance;

  const socialProviders = configs ? getSocialProviders(configs) : {};
  const emailAndPasswordEnabled = configs
    ? configs.email_auth_enabled !== 'false'
    : true;
  const emailVerificationEnabled = configs
    ? configs.email_verification_enabled === 'true' &&
      isEmailConfigured(configs)
    : false;
  const appName = configs?.app_name || envConfigs.app_name;
  const appUrl = configs?.app_url || envConfigs.app_url;
  const authUrl = configs?.auth_url || envConfigs.auth_url || appUrl;

  const instance = betterAuth({
    appName,
    baseURL: authUrl,
    secret: envConfigs.auth_secret,
    trustedOrigins: (request) => {
      const origins: string[] = [];
      if (appUrl) origins.push(appUrl);
      // AUTH_TRUSTED_ORIGINS: comma-separated extra origins. Entries starting
      // with a dot are hostname-suffix wildcards (`.e2b.app` trusts every
      // per-sandbox preview domain, e.g. https://3000-<id>.e2b.app); anything
      // else must match the request origin exactly.
      const extra = (process.env.AUTH_TRUSTED_ORIGINS || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      origins.push(...extra.filter((rule) => !rule.startsWith('.')));
      try {
        const origin = request?.headers?.get?.('origin');
        if (origin) {
          const host = new URL(origin).hostname;
          if (host === 'localhost') origins.push(origin);
          const suffixMatched = extra.some(
            (rule) =>
              rule.startsWith('.') &&
              (host === rule.slice(1) || host.endsWith(rule))
          );
          if (suffixMatched) origins.push(origin);
        }
      } catch {}
      return origins;
    },
    database: drizzleAdapter(db(), {
      provider: getDatabaseProvider(envConfigs.database_provider),
      schema,
    }),
    socialProviders,
    plugins: getAuthPlugins(configs),
    account: {
      accountLinking: {
        // Never attach an OAuth sign-in to a password account whose email was
        // never proven: otherwise anyone could pre-register a victim's email,
        // wait for them to "Sign in with Google", and keep the password.
        // (The better-auth default since 1.7; pinned so it can't regress.)
        requireLocalEmailVerified: true,
      },
    },
    user: {
      additionalFields: {
        podcastLanguage: { type: 'string', input: false, required: false },
        podcastLanguageNotice: {
          type: 'number',
          input: false,
          required: false,
          defaultValue: 1,
        },
        registrationTimeZone: {
          type: 'string',
          input: false,
          required: false,
          defaultValue: 'Asia/Shanghai',
        },
        utmSource: {
          type: 'string',
          input: false,
          required: false,
          defaultValue: '',
        },
        ip: { type: 'string', input: false, required: false, defaultValue: '' },
        locale: {
          type: 'string',
          input: false,
          required: false,
          defaultValue: '',
        },
        utmCampaign: {
          type: 'string',
          input: false,
          required: false,
          defaultValue: '',
        },
        utmTerm: {
          type: 'string',
          input: false,
          required: false,
          defaultValue: '',
        },
        utmMedium: {
          type: 'string',
          input: false,
          required: false,
          defaultValue: '',
        },
        utmContent: {
          type: 'string',
          input: false,
          required: false,
          defaultValue: '',
        },
        referrer: {
          type: 'string',
          input: false,
          required: false,
          defaultValue: '',
        },
        country: {
          type: 'string',
          input: false,
          required: false,
          defaultValue: '',
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (userData: any, ctx: any) => {
            const utm = (name: string) => {
              let value = getCookieFromCtx(ctx, name) || '';
              try {
                value = decodeURIComponent(value);
              } catch {}
              return sanitizeUtm(value);
            };
            const registrationLanguageCookie = getCookieFromCtx(
              ctx,
              'tubitle_registration_language'
            );
            let registrationLanguage: string | undefined;
            try {
              if (registrationLanguageCookie) {
                registrationLanguage = Intl.getCanonicalLocales(
                  decodeURIComponent(registrationLanguageCookie)
                )[0];
              }
            } catch {
              // Clients without a valid page language use the registration fallback.
            }

            return {
              data: {
                ...userData,
                podcastLanguage: registrationLanguage || 'en',
                podcastLanguageNotice: 1,
                registrationTimeZone: (() => {
                  try {
                    return normalizeQuotaTimeZone(
                      decodeURIComponent(
                        getCookieFromCtx(ctx, REGISTRATION_TIME_ZONE_COOKIE) ||
                          ''
                      )
                    );
                  } catch {
                    return normalizeQuotaTimeZone(undefined);
                  }
                })(),
                utmSource: utm('utm_source'),
                utmCampaign: utm('utm_campaign'),
                utmTerm: utm('utm_term'),
                utmMedium: utm('utm_medium'),
                utmContent: utm('utm_content'),
                referrer: (() => {
                  try {
                    return sanitizeReferrer(
                      decodeURIComponent(
                        getCookieFromCtx(ctx, REFERRER_COOKIE) || ''
                      )
                    );
                  } catch {
                    return '';
                  }
                })(),
                country: getCountryFromCtx(ctx),
                ip: getClientIpFromCtx(ctx).slice(0, 100),
                locale: guessLocaleFromAcceptLanguage(
                  getHeaderValue(ctx, 'accept-language')
                ),
              },
            };
          },
          after: async (createdUser: any, ctx: any) => {
            // Onboarding side effects. Read configs fresh: authInstance is
            // cached, so the `configs` captured at build time can be stale
            // after an admin settings save.
            const all = await getAllConfigs().catch((error) => {
              console.error('[auth] new user hook: load configs failed', error);
              return null;
            });
            if (!all) return;

            try {
              await grantRoleForNewUser({
                userId: createdUser.id,
                configs: all,
              });
            } catch (error) {
              console.error('[auth] grant default role failed', error);
            }

            try {
              await grantForNewUser({
                userId: createdUser.id,
                userEmail: createdUser.email,
                configs: all,
              });
            } catch (error) {
              console.error('[auth] grant signup credits failed', error);
            }

            try {
              let refCode = getCookieFromCtx(ctx, AFFILIATE_REF_COOKIE) || '';
              let subId = getCookieFromCtx(ctx, AFFILIATE_SUB_COOKIE) || '';
              try {
                refCode = decodeURIComponent(refCode);
                subId = decodeURIComponent(subId);
              } catch {}
              if (refCode) {
                await attributeUserOnSignup({
                  userId: createdUser.id,
                  userEmail: createdUser.email,
                  refCode,
                  subId,
                });
              }
            } catch (error) {
              console.error('[auth] affiliate attribution failed', error);
            }
          },
        },
      },
    },
    advanced: {
      cookiePrefix: getAuthCookiePrefix(),
      database: { generateId: () => getUuid() },
    },
    emailAndPassword: {
      enabled: emailAndPasswordEnabled,
      requireEmailVerification: emailVerificationEnabled,
      autoSignIn: !emailVerificationEnabled,
      sendResetPassword: async ({ user, url }) => {
        const all = await getAllConfigs();
        const emailCtx = getEmailProvider(all);
        if (!emailCtx) {
          console.error(
            '[auth] sendResetPassword: No email provider configured'
          );
          return;
        }
        const appName = all.app_name || envConfigs.app_name;
        const options = {
          locale: accountMessageLocale(
            'locale' in user ? user.locale : undefined
          ),
        };
        const greeting = user.name
          ? m['email.greeting']({ name: user.name }, options)
          : '';
        const body = m['email.reset.body']({ appName }, options);
        const action = m['email.reset.action']({}, options);
        const expiry = m['email.reset.expiry']({}, options);
        const ignore = m['email.ignore']({}, options);
        const result = await emailCtx.provider.sendEmail({
          to: user.email,
          subject: m['email.reset.subject']({ appName }, options),
          text: [greeting, body, url, `${expiry} ${ignore}`]
            .filter(Boolean)
            .join('\n\n'),
          react: createElement(
            'div',
            { lang: options.locale },
            greeting && createElement('p', null, greeting),
            createElement('p', null, body),
            createElement('p', null, createElement('a', { href: url }, action)),
            createElement('p', null, expiry, ' ', ignore)
          ),
        });
        if (!result.success) {
          console.error('[auth] sendResetPassword failed:', result.error);
        }
      },
    },
    ...(emailVerificationEnabled
      ? {
          emailVerification: {
            sendOnSignUp: false,
            sendOnSignIn: false,
            autoSignInAfterVerification: true,
            expiresIn: 60 * 60 * 24,
            sendVerificationEmail: async ({
              user,
              url,
            }: {
              user: any;
              url: string;
              token: string;
            }) => {
              try {
                const key = String(user?.email || '').toLowerCase();
                const now = Date.now();
                const last = recentVerificationEmailSentAt.get(key) || 0;
                if (key && now - last < VERIFICATION_EMAIL_MIN_INTERVAL_MS) {
                  return;
                }
                if (key) {
                  recentVerificationEmailSentAt.set(key, now);
                }

                const all = await getAllConfigs();
                const emailCtx = getEmailProvider(all);
                if (!emailCtx) {
                  console.error(
                    '[auth] sendVerificationEmail: No email provider configured'
                  );
                  return;
                }
                const appName = all.app_name || envConfigs.app_name;
                const locale = accountMessageLocale(user.locale);
                // Email clients don't render SVG <img>; only embed a raster logo,
                // otherwise fall back to the text brand in the template.
                const rawLogo = all.app_logo || '';
                const logo = /\.svg(\?|#|$)/i.test(rawLogo) ? '' : rawLogo;
                const logoUrl = logo.startsWith('http')
                  ? logo
                  : logo
                    ? `${all.app_url || appUrl || ''}${logo.startsWith('/') ? '' : '/'}${logo}`
                    : undefined;
                const result = await emailCtx.provider.sendEmail({
                  to: user.email,
                  subject: m['email.verify.subject']({ appName }, { locale }),
                  react: VerifyEmail({ appName, logoUrl, url, locale }),
                });
                if (!result.success) {
                  console.error(
                    '[auth] sendVerificationEmail failed:',
                    result.error
                  );
                }
              } catch (e) {
                console.error('[auth] sendVerificationEmail error:', e);
              }
            },
          },
        }
      : {}),
    logger: { disabled: true },
  } satisfies BetterAuthOptions);

  if (canCacheAuthInstance) authInstance = instance;
  return instance;
}
