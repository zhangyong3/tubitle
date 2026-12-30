const PDF_REQUEST_NAMESPACE = 'tubitle-pdf-v1:';

/**
 * Derive a deterministic RFC 4122 v5-shaped UUID from a document fingerprint
 * using SHA-256 so server-side (userId, action='pdf', requestId) deduplication
 * charges at most once per logical PDF document.
 */
export async function deterministicPdfRequestId(fingerprint: string): Promise<string> {
  const bytes = new TextEncoder().encode(PDF_REQUEST_NAMESPACE + fingerprint);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  digest[6] = (digest[6]! & 0x0f) | 0x50;
  digest[8] = (digest[8]! & 0x3f) | 0x80;
  const hex = Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function transcriptPdfFingerprint(videoId: string, targetLanguage: string): string {
  return `transcript:${videoId.trim()}:${targetLanguage.trim().toLowerCase()}`;
}

export function learningPdfFingerprint(
  locale: string,
  items: ReadonlyArray<{ id: string; updatedAt?: string }>
): string {
  const entries = items
    .map((item) => `${item.id}@${item.updatedAt ?? ''}`)
    .sort()
    .join('\n');
  return `learning:${locale.trim().toLowerCase()}\n${entries}`;
}
