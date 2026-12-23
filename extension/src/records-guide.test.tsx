import { afterEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { claimRecordsGuide, RecordsGuide, RECORDS_GUIDE_TEXT_ID } from "./records-guide";
import { LearningLibraryLink } from "./learning-sync-indicator";
import { setUiLanguage } from "./shared/i18n";

afterEach(() => {
  setUiLanguage("en");
  vi.unstubAllGlobals();
});

it("claims the guide only once in local storage when two panels report their first record", async () => {
  let stored: Record<string, unknown> = {};
  let queue = Promise.resolve();
  const set = vi.fn(async (next: Record<string, unknown>) => { stored = { ...stored, ...next }; });
  vi.stubGlobal("chrome", { storage: { local: { get: async () => ({ ...stored }), set } } });
  vi.stubGlobal("navigator", { locks: {
    request<T>(_key: string, run: () => Promise<T>) {
      const next = queue.then(run);
      queue = next.then(() => undefined);
      return next;
    }
  } });
  expect(await claimRecordsGuide(() => false)).toBe(false);
  expect(set).not.toHaveBeenCalled();
  expect(await Promise.all([
    claimRecordsGuide(() => true),
    claimRecordsGuide(() => true),
  ])).toEqual([true, false]);
  expect(set).toHaveBeenCalledExactlyOnceWith({ lookupRecordsGuideSeen: true });
  expect(await claimRecordsGuide(() => true)).toBe(false);
});

it("describes local records for guests and the existing learning library link for synced records", () => {
  setUiLanguage("en");
  const guest = renderToStaticMarkup(<RecordsGuide target="history" onDismiss={() => {}} />);
  expect(guest).toContain("saved on this device");
  expect(guest).toContain("Skip guide");

  const library = renderToStaticMarkup(
    <>
      <LearningLibraryLink onGuidedOpen={() => {}} />
      <RecordsGuide target="library" onDismiss={() => {}} />
    </>
  );
  expect(library).toContain('aria-describedby="' + RECORDS_GUIDE_TEXT_ID + '"');
  expect(library).toContain('id="' + RECORDS_GUIDE_TEXT_ID + '"');
  expect(library).toContain("/learning-library");
  expect(library).toContain("synced lookups and sentence analyses");
});
