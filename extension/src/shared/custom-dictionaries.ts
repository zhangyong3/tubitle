export function parseCustomDictionaries(value: unknown): { urls: URL[]; invalidLines: number[] } {
  const urls: URL[] = [];
  const invalidLines: number[] = [];
  if (typeof value !== "string") return { urls, invalidLines };
  for (const [index, line] of value.split(/\r?\n/).entries()) {
    const template = line.trim();
    if (!template) continue;
    const authority = /^https?:\/\/([^/?#]+)(.*)$/i.exec(template);
    const url = URL.canParse(template) ? new URL(template) : undefined;
    if (!authority || !url || /[\s\\]/.test(template) || url.username || url.password ||
        authority[1]!.includes("WORD") || !authority[2]!.includes("WORD")) {
      invalidLines.push(index + 1);
    } else {
      urls.push(url);
    }
  }
  return { urls, invalidLines };
}

export function customDictionaryUrl(template: URL, word: string): string {
  const query = encodeURIComponent(word.replace(/[\uD800-\uDFFF]/gu, "\uFFFD"));
  return template.origin + (template.pathname + template.search + template.hash).replaceAll("WORD", query);
}
