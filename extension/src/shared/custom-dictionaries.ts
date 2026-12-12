export interface CustomDictionary {
  id: string;
  name: string;
  url: string;
}

export function normalizeCustomDictionaries(value: unknown, legacyUrls?: unknown): CustomDictionary[] {
  if (Array.isArray(value)) {
    return value.filter((entry): entry is CustomDictionary =>
      entry && typeof entry.id === "string" && typeof entry.name === "string" && typeof entry.url === "string");
  }
  if (typeof legacyUrls !== "string") return [];
  return legacyUrls.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((url, index) => ({
    id: `legacy-${index}`,
    name: parseCustomDictionaryUrl(url)?.hostname ?? "",
    url
  }));
}

export function parseCustomDictionaryUrl(value: string): URL | undefined {
  const template = value.trim();
  const authority = /^https?:\/\/([^/?#]+)(.*)$/i.exec(template);
  let url: URL;
  try { url = new URL(template); } catch { return undefined; }
  if (!authority || /[\s\\]/.test(template) || url.username || url.password ||
      authority[1]!.includes("WORD") || !authority[2]!.includes("WORD")) return undefined;
  return url;
}

export function customDictionaryUrl(template: URL, word: string): string {
  const query = encodeURIComponent(word.replace(/[\uD800-\uDFFF]/gu, "\uFFFD"));
  return template.origin + (template.pathname + template.search + template.hash).replaceAll("WORD", query);
}
