import { createHash } from 'node:crypto';

import { envConfigs } from '@/config';

export const sqlTime = (date: Date) =>
  ['sqlite', 'd1', 'turso'].includes(envConfigs.database_provider)
    ? date.getTime()
    : date.toISOString().replace('T', ' ').replace('Z', '');

export function podcastFingerprint(row: {
  sourceLanguage: string | null;
  text: string;
}) {
  const text = row.text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '')
    .replace(/\s+/g, ' ');
  return createHash('sha256')
    .update(
      JSON.stringify([row.sourceLanguage?.toLowerCase().split('-')[0], text])
    )
    .digest('hex');
}
