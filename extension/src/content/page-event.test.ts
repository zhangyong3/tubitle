import { afterEach, expect, it, vi } from "vitest";
import { pageEvent } from "./page-event";

afterEach(() => vi.unstubAllGlobals());

it("exposes transcript requests to Firefox page scripts through a page-owned clone", () => {
  const data = { requestId: "a", videoId: "b", languageCode: "en" };
  const copy = { ...data };
  const clone = vi.fn(() => copy);
  vi.stubGlobal("window", {});
  vi.stubGlobal("cloneInto", clone);
  const event = pageEvent("tubitle:request-transcript", data);
  expect(clone).toHaveBeenCalledWith(data, window);
  expect(event.detail).toBe(copy);
});
