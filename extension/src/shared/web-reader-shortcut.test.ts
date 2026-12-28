import { describe, expect, it } from "vitest";
import {
  DEFAULT_WEB_READER_MODIFIERS,
  formatWebReaderModifiers,
  matchesWebReaderModifiers,
  normalizeWebReaderModifiers,
  toggleWebReaderModifier,
} from "./web-reader-shortcut";

describe("web-reader-shortcut", () => {
  it("normalizes invalid or empty values to default Alt/Option", () => {
    expect(normalizeWebReaderModifiers(undefined)).toEqual(DEFAULT_WEB_READER_MODIFIERS);
    expect(normalizeWebReaderModifiers([])).toEqual(["alt"]);
    expect(normalizeWebReaderModifiers(["unknown"])).toEqual(["alt"]);
    expect(normalizeWebReaderModifiers(["shift", "alt", "shift"])).toEqual(["alt", "shift"]);
  });

  it("toggles modifiers while always keeping at least one active", () => {
    expect(toggleWebReaderModifier(["alt"], "alt")).toEqual(["alt"]);
    expect(toggleWebReaderModifier(["alt"], "shift")).toEqual(["alt", "shift"]);
    expect(toggleWebReaderModifier(["alt", "shift"], "alt")).toEqual(["shift"]);
  });

  it("matches exact modifier key combinations", () => {
    const base = { metaKey: false, ctrlKey: false, altKey: false, shiftKey: false };
    expect(matchesWebReaderModifiers(base, ["alt"])).toBe(false);
    expect(matchesWebReaderModifiers({ ...base, altKey: true }, ["alt"])).toBe(true);
    expect(matchesWebReaderModifiers({ ...base, altKey: true, shiftKey: true }, ["alt"])).toBe(false);
    expect(matchesWebReaderModifiers({ ...base, altKey: true, shiftKey: true }, ["alt", "shift"])).toBe(true);
    expect(matchesWebReaderModifiers({ ...base, metaKey: true }, ["meta"])).toBe(true);
  });

  it("formats labels for macOS and Windows", () => {
    expect(formatWebReaderModifiers(["alt"], { isMac: true })).toBe("⌥ Option");
    expect(formatWebReaderModifiers(["alt", "shift"], { isMac: true, compact: true })).toBe("⌥ + ⇧");
    expect(formatWebReaderModifiers(["ctrl", "shift"], { isMac: false })).toBe("Ctrl + Shift");
  });
});
