import { describe, expect, it } from "vitest";
import { LANDMARKS, MAP_CREDITS, findLandmarks, landmarkVisible, layoutLandmarks, type Landmark } from "@/lib/landmarks";
import { overlapsLabel } from "@/lib/label-layout";
import { WORLD_WIDTH, WORLD_HEIGHT } from "@/lib/world-map";

describe("Custom map landmarks", () => {
  it("imports all 176 actual locations and preserves map credits separately", () => {
    expect(LANDMARKS).toHaveLength(176);
    expect(MAP_CREDITS).toHaveLength(4);
    expect(LANDMARKS.every(p => p.x >= 0 && p.x < WORLD_WIDTH && p.y >= 0 && p.y < WORLD_HEIGHT)).toBe(true);
    expect(findLandmarks("Iglesia de Cristo Ebenezer")[0]).toMatchObject({ x: 10982, y: 4756, kind: "building" });
    expect(findLandmarks("rio ulua")[0]).toMatchObject({ name: "Rio Ulúa", x: 18191, y: 10125, kind: "water" });
  });
  it("reveals towns at overview and local sites as zoom increases", () => {
    const town = LANDMARKS.find(p => p.kind === "town")!;
    const building = LANDMARKS.find(p => p.kind === "building")!;
    expect(landmarkVisible(town, -6)).toBe(true);
    expect(landmarkVisible(building, -6)).toBe(false);
    expect(landmarkVisible(building, 0)).toBe(true);
  });
  it("anchors both projections on the exact same world location", () => {
    const point: Landmark = { name: "Test", kind: "building", x: 100, y: 80 };
    for (const projection of ["topdown", "isometric"] as const) {
      const result = layoutLandmarks([point], { x: 100, y: 80, zoom: 1 }, 500, 300, projection, () => 30);
      expect(result[0]).toMatchObject({ x: 250, y: 150 });
    }
  });
  it("prioritizes selected points and avoids overlapping other labels", () => {
    const town: Landmark = { name: "Town", kind: "town", x: 100, y: 100 };
    const building: Landmark = { name: "Building", kind: "building", x: 100, y: 100 };
    const place: Landmark = { name: "Place", kind: "place", x: 102, y: 100 };
    const labels = layoutLandmarks([town, place, building], { x: 100, y: 100, zoom: -1 }, 500, 300, "topdown", () => 80, building);
    expect(labels[0]?.point).toBe(building);
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) expect(overlapsLabel(labels[i]!.box, labels[j]!.box)).toBe(false);
    }
  });
  it("finds exact names before partial names, ignores accents and rejects empty queries", () => {
    const points: Landmark[] = [
      { name: "Parque Central Norte", kind: "place", x: 1, y: 1 },
      { name: "Parque Central", kind: "place", x: 2, y: 2 },
    ];
    expect(findLandmarks("Párque Central", points).map(p => p.x)).toEqual([2, 1]);
    expect(findLandmarks("", points)).toEqual([]);
  });
});
