import {
  Button,
  Heading,
  Hr,
  Link,
  Section,
  Text,
} from '@react-email/components';

import { accountMessageLocale } from '@/config/locale';
import { m } from '@/paraglide/messages.js';

import { BrandedEmail, emailStyles as styles } from './branded-email';

export function VerifyEmail({
  appName = 'our app',
  logoUrl,
  url,
  locale,
}: {
  appName?: string;
  logoUrl?: string;
  url: string;
  locale?: string;
}) {
  const options = { locale: accountMessageLocale(locale) };
  return (
    <BrandedEmail
      appName={appName}
      logoUrl={logoUrl}
      locale={options.locale}
      preview={m['email.verify.subject']({ appName }, options)}
    >
      <Heading style={styles.h1}>
        {m['email.verify.action']({}, options)}
      </Heading>
      <Text style={styles.p}>
        {m['email.verify.body']({ appName }, options)}
      </Text>

      <Section style={styles.buttonWrap}>
        <Button href={url} style={styles.button}>
          {m['email.verify.action']({}, options)}
        </Button>
      </Section>

      <Text style={styles.muted}>{m['email.verify.expiry']({}, options)}</Text>

      <Hr style={styles.hr} />

      <Text style={styles.small}>
        {m['email.verify.link_help']({}, options)}
      </Text>
      <Link href={url} style={styles.link}>
        {url}
      </Link>

      <Text style={styles.footer}>{m['email.ignore']({}, options)}</Text>
    </BrandedEmail>
  );
}
