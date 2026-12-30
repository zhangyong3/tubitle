import { describe, expect, it } from "vitest";
import {
  deterministicPdfRequestId,
  learningPdfFingerprint,
  transcriptPdfFingerprint,
} from "../../../web/src/lib/pdf-request-id";

const UUID_V5_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("deterministic PDF billing requestId", () => {
  it("produces a stable valid UUID for the same video and target language", async () => {
    const first = await deterministicPdfRequestId(transcriptPdfFingerprint("dQw4w9WgXcQ", "zh"));
    const second = await deterministicPdfRequestId(transcriptPdfFingerprint("dQw4w9WgXcQ", "ZH"));
    const differentLang = await deterministicPdfRequestId(transcriptPdfFingerprint("dQw4w9WgXcQ", "ja"));
    const differentVideo = await deterministicPdfRequestId(transcriptPdfFingerprint("abc12345678", "zh"));

    expect(first).toMatch(UUID_V5_PATTERN);
    expect(second).toBe(first);
    expect(differentLang).not.toBe(first);
    expect(differentVideo).not.toBe(first);
  });

  it("produces a stable UUID for the same learning library record set regardless of order", async () => {
    const a = await deterministicPdfRequestId(
      learningPdfFingerprint("en", [
        { id: "rec-2", updatedAt: "2026-12-30T01:00:00Z" },
        { id: "rec-1", updatedAt: "2026-12-29T01:00:00Z" },
      ])
    );
    const b = await deterministicPdfRequestId(
      learningPdfFingerprint("en", [
        { id: "rec-1", updatedAt: "2026-12-29T01:00:00Z" },
        { id: "rec-2", updatedAt: "2026-12-30T01:00:00Z" },
      ])
    );
    const edited = await deterministicPdfRequestId(
      learningPdfFingerprint("en", [
        { id: "rec-1", updatedAt: "2026-12-29T01:00:00Z" },
        { id: "rec-2", updatedAt: "2026-12-30T02:00:00Z" },
      ])
    );

    expect(a).toMatch(UUID_V5_PATTERN);
    expect(b).toBe(a);
    expect(edited).not.toBe(a);
  });
});
