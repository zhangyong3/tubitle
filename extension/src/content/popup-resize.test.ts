import { describe, expect, it } from "vitest";
import { clampPopupSize, computeResizedRect } from "./popup-resize";

describe("popup-resize", () => {
  it("clamps popup size to minimum and viewport bounds", () => {
    expect(clampPopupSize({ width: 200, height: 150 }, 1280, 800)).toEqual({
      width: 320,
      height: 280,
    });
    expect(clampPopupSize({ width: 1400, height: 900 }, 1280, 800)).toEqual({
      width: 1260,
      height: 780,
    });
    expect(clampPopupSize({ width: 520, height: 640 }, 1280, 800)).toEqual({
      width: 520,
      height: 640,
    });
  });

  it("resizes from bottom-right corner within viewport bounds", () => {
    const start = { left: 100, top: 80, width: 468, height: 600 };
    expect(computeResizedRect(start, "se", 120, -100, 1280, 800)).toEqual({
      left: 100,
      top: 80,
      width: 588,
      height: 500,
    });
    expect(computeResizedRect(start, "se", 9999, 9999, 1280, 800)).toEqual({
      left: 100,
      top: 80,
      width: 1170,
      height: 710,
    });
  });

  it("resizes from top-left corner while keeping bottom-right anchored", () => {
    const start = { left: 200, top: 150, width: 468, height: 500 };
    expect(computeResizedRect(start, "nw", -50, -40, 1280, 800)).toEqual({
      left: 150,
      top: 110,
      width: 518,
      height: 540,
    });
    // Cannot shrink below minWidth / minHeight
    expect(computeResizedRect(start, "nw", 400, 400, 1280, 800)).toEqual({
      left: 348,
      top: 370,
      width: 320,
      height: 280,
    });
  });
});
