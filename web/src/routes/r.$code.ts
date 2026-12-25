import { createFileRoute } from '@tanstack/react-router';

import {
  AFFILIATE_DEFAULT_COOKIE_DAYS,
  AFFILIATE_REF_COOKIE,
  AFFILIATE_SUB_COOKIE,
  sanitizeSubId,
  sanitizeTargetPath,
} from '@/lib/affiliate';
import {
  recordAffiliateClick,
  resolveActiveLinkByCode,
} from '@/modules/affiliate/service';

export const Route = createFileRoute('/r/$code')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const url = new URL(request.url);
        const resolved = await resolveActiveLinkByCode(params.code);
        const headers = new Headers();

        if (resolved) {
          const maxAge =
            Math.max(7, resolved.partner.cookieDays || AFFILIATE_DEFAULT_COOKIE_DAYS) *
            86_400;
          const cookieAttrs = `Max-Age=${maxAge}; Path=/; SameSite=Lax`;
          headers.append(
            'Set-Cookie',
            `${AFFILIATE_REF_COOKIE}=${encodeURIComponent(resolved.link.code)}; ${cookieAttrs}`
          );
          const sub = sanitizeSubId(url.searchParams.get('sub'));
          if (sub) {
            headers.append(
              'Set-Cookie',
              `${AFFILIATE_SUB_COOKIE}=${encodeURIComponent(sub)}; ${cookieAttrs}`
            );
          }
          await recordAffiliateClick({
            partnerId: resolved.partner.id,
            linkId: resolved.link.id,
          }).catch((error) => {
            console.error('[affiliate] record click failed:', error);
          });
        }

        const requestedTo = url.searchParams.get('to');
        const targetPath = sanitizeTargetPath(
          requestedTo || resolved?.link.targetPath || '/'
        );
        headers.set('Location', new URL(targetPath, url.origin).toString());
        headers.set('Cache-Control', 'no-store');
        return new Response(null, { status: 302, headers });
      },
    },
  },
});
