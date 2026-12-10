export interface CreditVideo {
  videoId: string;
  videoTitle: string;
}
export function normalizeCreditVideos(value: unknown): CreditVideo[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>(),
    videos: CreditVideo[] = [];
  for (const row of value) {
    if (
      !row ||
      typeof row.videoId !== 'string' ||
      !/^[\w-]{11}$/.test(row.videoId) ||
      typeof row.videoTitle !== 'string'
    )
      continue;
    const title = row.videoTitle
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500);
    if (!title || seen.has(row.videoId)) continue;
    seen.add(row.videoId);
    videos.push({ videoId: row.videoId, videoTitle: title });
    if (videos.length === 8) break;
  }
  return videos;
}
export function creditVideoMetadata(videos: unknown): string {
  const normalized = normalizeCreditVideos(videos);
  return normalized.length ? JSON.stringify({ videos: normalized }) : '';
}
export function readCreditVideos(
  metadata: string | null | undefined
): CreditVideo[] {
  try {
    return normalizeCreditVideos(JSON.parse(metadata || '{}').videos);
  } catch {
    return [];
  }
}
