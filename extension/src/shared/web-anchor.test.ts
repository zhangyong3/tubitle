import { expect, it } from "vitest";
import {
  buildWebTextFragmentUrl,
  extractSentenceAtOffset,
  webReaderScriptId,
} from "./web-anchor";

it("builds a scroll-to-text fragment URL and strips prior hashes", () => {
  const short = buildWebTextFragmentUrl(
    "https://example.com/post#comments",
    "Genuine fluency depends on living paragraphs."
  );
  expect(short).toBe(
    "https://example.com/post#:~:text=Genuine%20fluency%20depends%20on%20living%20paragraphs."
  );

  const long = buildWebTextFragmentUrl(
    "https://example.com/post",
    "One two three four five six seven eight nine ten eleven twelve."
  );
  expect(long).toBe(
    "https://example.com/post#:~:text=One%20two%20three%20four,nine%20ten%20eleven%20twelve."
  );
});

it("rejects non-http protocols for web anchors", () => {
  expect(buildWebTextFragmentUrl("javascript:alert(1)", "hello")).toBeUndefined();
  expect(buildWebTextFragmentUrl("chrome://extensions", "hello")).toBeUndefined();
});

it("extracts the sentence surrounding a character offset", () => {
  const para =
    "First sentence here. Second sentence has ubiquitous right in the middle! Third sentence follows.";
  const idx = para.indexOf("ubiquitous");
  expect(extractSentenceAtOffset(para, idx)).toBe(para);

  const longPara = `${"Intro ".repeat(50)}. Target sentence contains pragmatic nuance. ${"Tail ".repeat(50)}.`;
  const pos = longPara.indexOf("pragmatic");
  expect(extractSentenceAtOffset(longPara, pos)).toBe(
    "Target sentence contains pragmatic nuance."
  );
});

it("produces a deterministic per-origin script id", () => {
  expect(webReaderScriptId("https://news.ycombinator.com")).toBe(
    "tubitle-web-reader-https-news-ycombinator-com"
  );
});
