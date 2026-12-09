import { afterEach, describe, expect, it, vi } from "vitest";
import { analysisQueryForPanel, streamSentenceAnalysis } from "./analysis-stream";

afterEach(() => vi.unstubAllGlobals());

describe("streaming sentence analysis", () => {
  it("routes a stored analysis only to its originating panel, even for the same video", () => {
    const request = {
      panelId: "panel-a", requestId: "request-a", createdAt: 10,
      sentence: "Really puts a kibosh on the old razzmatazz.", videoId: "same-video"
    };

    expect(analysisQueryForPanel(request, "panel-a")).toBe(request);
    expect(analysisQueryForPanel(request, "panel-b")).toBeUndefined();
    expect(analysisQueryForPanel(request, undefined)).toBeUndefined();
    const standalone = { ...request, panelId: undefined };
    expect(analysisQueryForPanel(standalone, undefined)).toBe(standalone);
    expect(analysisQueryForPanel(standalone, "panel-a")).toBeUndefined();
  });

  it("forwards streamed deltas from the background worker", async () => {
    let messageListener: ((payload: { delta?: string; done?: boolean }) => void) | undefined;
    let posted: unknown;
    vi.stubGlobal("chrome", {
      runtime: {
        connect: vi.fn(() => ({
          postMessage(value: unknown) {
            posted = value;
            queueMicrotask(() => {
              messageListener?.({ delta: "翻译：你好" });
              messageListener?.({ delta: "\n结构：主谓宾" });
              messageListener?.({ done: true });
            });
          },
          disconnect: vi.fn(),
          onMessage: { addListener(listener: typeof messageListener) { messageListener = listener; } },
          onDisconnect: { addListener: vi.fn() }
        }))
      }
    });
    let received = "";
    await streamSentenceAnalysis({ sentence: "Hello.", requestId: "qa-request", targetLanguage: "ja" }, (delta) => { received += delta; }, new AbortController().signal);
    expect(posted).toEqual({ sentence: "Hello.", requestId: "qa-request", targetLanguage: "ja" });
    expect(received).toBe("翻译：你好\n结构：主谓宾");
  });
});
