import { describe, expect, it } from "vitest";
import { projectionFor, screenToWorld, type MapMode } from "@/lib/iso";
import { formatMapDistance, horizontalMapScale, horizontalTilesPerPixel } from "@/lib/map-scale";

describe("Horizontal map scale", () => {
  it("accounts for isometric compression rather than equating screen units with tiles", () => {
    expect(horizontalTilesPerPixel(0, "topdown")).toBe(1);
    expect(horizontalTilesPerPixel(0, "isometric")).toBeCloseTo(Math.SQRT1_2);
  });
  for (const mode of ["topdown", "symbolic", "textured"] satisfies MapMode[]) {
    it(`matches the real inverse projection in ${mode} at different zooms`, () => {
      const projection = projectionFor(mode);
      for (const zoom of [-6, -3.2, -0.5, 0, 1.25, 4]) {
        const view = { x: 9100, y: 7400, zoom };
        const scale = horizontalMapScale(zoom, projection);
        const a = screenToWorld(view, 80, 180, 1200, 800, projection);
        const b = screenToWorld(view, 80 + scale.pixels, 180, 1200, 800, projection);
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(scale.tiles, 8);
        expect(scale.pixels).toBeLessThanOrEqual(112 + 1e-9);
        expect(scale.tiles).toBeGreaterThan(0);
      }
    });
  }
  it("uses identical scale for the two isometric modes", () => {
    expect(horizontalMapScale(0.5, projectionFor("textured"))).toEqual(horizontalMapScale(0.5, projectionFor("symbolic")));
  });
  it("switches from metres to kilometres", () => {
    expect(formatMapDistance(50)).toBe("50 m");
    expect(formatMapDistance(1000)).toBe("1 km");
  });
});
