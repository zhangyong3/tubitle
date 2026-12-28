export type WebReaderModifier = "meta" | "ctrl" | "alt" | "shift";

export const WEB_READER_MODIFIER_ORDER: readonly WebReaderModifier[] = [
  "meta",
  "ctrl",
  "alt",
  "shift",
];

export const DEFAULT_WEB_READER_MODIFIERS: WebReaderModifier[] = ["alt"];

export function isMacPlatform(platform?: string): boolean {
  const source =
    platform ??
    (typeof navigator !== "undefined" ? navigator.platform || navigator.userAgent : "");
  return /mac|iphone|ipad|ipod/i.test(source);
}

export function normalizeWebReaderModifiers(value: unknown): WebReaderModifier[] {
  if (!Array.isArray(value)) return [...DEFAULT_WEB_READER_MODIFIERS];
  const valid = new Set<WebReaderModifier>();
  for (const item of value) {
    if (item === "meta" || item === "ctrl" || item === "alt" || item === "shift") {
      valid.add(item);
    }
  }
  const ordered = WEB_READER_MODIFIER_ORDER.filter((key) => valid.has(key));
  return ordered.length ? ordered : [...DEFAULT_WEB_READER_MODIFIERS];
}

export function toggleWebReaderModifier(
  current: readonly WebReaderModifier[],
  key: WebReaderModifier
): WebReaderModifier[] {
  const normalized = normalizeWebReaderModifiers(current);
  if (normalized.includes(key)) {
    if (normalized.length <= 1) return normalized;
    return normalized.filter((item) => item !== key);
  }
  return normalizeWebReaderModifiers([...normalized, key]);
}

export function matchesWebReaderModifiers(
  event: Pick<MouseEvent, "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
  modifiers: readonly WebReaderModifier[]
): boolean {
  const required = normalizeWebReaderModifiers(modifiers);
  const needMeta = required.includes("meta");
  const needCtrl = required.includes("ctrl");
  const needAlt = required.includes("alt");
  const needShift = required.includes("shift");
  return (
    event.metaKey === needMeta &&
    event.ctrlKey === needCtrl &&
    event.altKey === needAlt &&
    event.shiftKey === needShift
  );
}

export function webReaderModifierLabel(
  key: WebReaderModifier,
  options?: { compact?: boolean; isMac?: boolean }
): string {
  const isMac = options?.isMac ?? isMacPlatform();
  const compact = options?.compact ?? false;
  if (isMac) {
    if (key === "meta") return compact ? "⌘" : "⌘ Command";
    if (key === "ctrl") return compact ? "⌃" : "⌃ Control";
    if (key === "alt") return compact ? "⌥" : "⌥ Option";
    return compact ? "⇧" : "⇧ Shift";
  }
  if (key === "meta") return "Win";
  if (key === "ctrl") return "Ctrl";
  if (key === "alt") return "Alt";
  return "Shift";
}

export function formatWebReaderModifiers(
  modifiers: readonly WebReaderModifier[],
  options?: { compact?: boolean; isMac?: boolean }
): string {
  const normalized = normalizeWebReaderModifiers(modifiers);
  return normalized
    .map((key) => webReaderModifierLabel(key, options))
    .join(" + ");
}
