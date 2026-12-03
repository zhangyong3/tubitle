type KeyboardLikeEvent = Pick<
  KeyboardEvent,
  "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey"
>;

function physicalKey(event: KeyboardLikeEvent): string {
  if (event.code === "Space" || event.key === " ") return "Space";
  if (/^Key[A-Z]$/.test(event.code)) return event.code.slice(3);
  if (/^Digit[0-9]$/.test(event.code)) return event.code.slice(5);
  if (/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown)$/.test(event.code)) return event.code;
  return event.key.length === 1 ? event.key.toUpperCase() : event.key;
}

export function shortcutFromEvent(event: KeyboardLikeEvent): string {
  const modifiers = [
    event.ctrlKey && "Ctrl",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
    event.metaKey && "Meta"
  ].filter(Boolean);
  return [...modifiers, physicalKey(event)].join("+");
}

export function playbackShortcutFromEvent(event: KeyboardEvent): string | undefined {
  if (event.repeat || event.isComposing || event.defaultPrevented) return;
  const target = event.composedPath()[0] as HTMLElement | undefined;
  if (target?.isContentEditable || target?.closest?.("input, textarea, select, [role='textbox'], #tubitle-auto-pause")) return;
  const shortcut = shortcutFromEvent(event);
  if (shortcut === "Space" && target?.closest?.("button, a[href], [role='button'], [role='switch'], [role='slider']") &&
      !target.closest(".transcript-seek")) return;
  return shortcut;
}

export function shortcutsMatch(actual: string, configured: string): boolean {
  return normalizedShortcut(actual) === normalizedShortcut(configured);
}
import type { ShortcutSettings } from "../shared/types";


function normalizedShortcut(value: string): string {
  const compact = value.replace(/\s+/g, "").toLowerCase();
  const modifiers = compact.match(/^(?:(?:ctrl|alt|shift|meta)\+)+/)?.[0] ?? "";
  return modifiers.split("+").sort().join("+") + ":" + compact.slice(modifiers.length);
}

export function findShortcutConflict(shortcuts: ShortcutSettings, field: keyof ShortcutSettings, value: string): keyof ShortcutSettings | undefined {
  if (!value) return undefined;
  return (Object.keys(shortcuts) as Array<keyof ShortcutSettings>).find((name) =>
    name !== field && shortcutsMatch(value, shortcuts[name]));
}
