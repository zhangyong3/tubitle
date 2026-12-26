export function buildWebTextFragmentUrl(
  pageUrl: string,
  snippet: string
): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(pageUrl);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return undefined;
  }
  parsed.hash = "";
  const clean = snippet.replace(/\s+/gu, " ").trim();
  if (!clean) return parsed.href;
  const words = clean.split(" ");
  const fragment =
    words.length <= 8
      ? encodeURIComponent(clean)
      : `${encodeURIComponent(words.slice(0, 4).join(" "))},${encodeURIComponent(words.slice(-4).join(" "))}`;
  const candidate = `${parsed.href}#:~:text=${fragment}`;
  return candidate.length <= 2048 ? candidate : parsed.href.slice(0, 2048);
}

export function extractSentenceAtOffset(text: string, offset: number): string {
  const normalized = text.replace(/\s+/gu, " ").trim();
  if (!normalized) return "";
  if (normalized.length <= 280) return normalized;
  const safeOffset = Math.max(0, Math.min(offset, text.length));
  const before = text.slice(0, safeOffset);
  const after = text.slice(safeOffset);
  const startBreak = Math.max(
    before.lastIndexOf(". "),
    before.lastIndexOf("! "),
    before.lastIndexOf("? "),
    before.lastIndexOf("\n")
  );
  const start = startBreak >= 0 ? startBreak + 1 : Math.max(0, safeOffset - 140);
  const endRel = after.search(/[.!?](?:\s|$)|\n/);
  const end =
    endRel >= 0 ? safeOffset + endRel + 1 : Math.min(text.length, safeOffset + 140);
  return text.slice(start, end).replace(/\s+/gu, " ").trim();
}

export function webReaderScriptId(origin: string): string {
  return `tubitle-web-reader-${origin.replace(/[^a-zA-Z0-9]+/g, "-").slice(0, 48)}`;
}
