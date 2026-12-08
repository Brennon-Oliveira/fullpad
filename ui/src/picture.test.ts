import { describe, expect, it } from "vitest";
import { MAX_PICTURE_ZOOM, MIN_PICTURE_ZOOM, clampZoom, fitScale } from "./picture";

describe("zoom de imagem", () => {
  it("encaixa a imagem grande e não amplia a pequena", () => {
    expect(fitScale({ w: 2000, h: 1000 }, { w: 1032, h: 832 })).toBe(0.5);
    expect(fitScale({ w: 10, h: 10 }, { w: 800, h: 600 })).toBe(1);
    expect(fitScale({ w: 0, h: 0 }, { w: 800, h: 600 })).toBe(1);
    expect(fitScale({ w: 100, h: 100 }, { w: 0, h: 0 })).toBe(1);
  });
  it("limita o zoom", () => {
    expect(clampZoom(1000)).toBe(MAX_PICTURE_ZOOM);
    expect(clampZoom(0)).toBe(MIN_PICTURE_ZOOM);
  });
});
