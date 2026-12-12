import { Button, Heading, Section, Text } from '@react-email/components';

import { BrandedEmail, emailStyles } from './branded-email';

export function PodcastReadyEmail({
  appName,
  locale,
  preview,
  title,
  duration,
  action,
  url,
}: {
  appName: string;
  locale: string;
  preview: string;
  title: string;
  duration: string;
  action: string;
  url: string;
}) {
  return (
    <BrandedEmail appName={appName} locale={locale} preview={preview}>
      <Section style={summary}>
        <Heading as="h1" dir="auto" style={titleStyle}>
          {title}
        </Heading>
        <Text style={durationStyle}>{duration}</Text>
      </Section>
      <Section style={emailStyles.buttonWrap}>
        <Button href={url} style={listenButton}>
          {action}
        </Button>
      </Section>
    </BrandedEmail>
  );
}

const summary = {
  backgroundColor: '#f7f5fc',
  border: '1px solid #e9e3f3',
  borderRadius: 12,
  padding: '16px 18px',
};
const titleStyle = {
  ...emailStyles.h1,
  margin: '0 0 6px',
  overflowWrap: 'anywhere' as const,
};
const durationStyle = {
  ...emailStyles.p,
  color: '#625876',
  margin: 0,
};
const listenButton = {
  ...emailStyles.button,
  backgroundColor: '#6b53a6',
};
