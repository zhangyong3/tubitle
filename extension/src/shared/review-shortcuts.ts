import type { ShortcutSettings } from "./types";

export const DEFAULT_REVIEW_SHORTCUTS = {
  previous: "A",
  next: "D",
  repeat: "S",
  slower: "Q",
  normalSpeed: "W",
  faster: "E",
} satisfies Partial<ShortcutSettings>;

export type ReviewShortcut = keyof typeof DEFAULT_REVIEW_SHORTCUTS;
export type ReviewShortcuts = Pick<ShortcutSettings, ReviewShortcut>;

export const REVIEW_SHORTCUTS = Object.keys(DEFAULT_REVIEW_SHORTCUTS) as ReviewShortcut[];
