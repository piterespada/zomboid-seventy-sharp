import data from "./landmarks.json";
import { project, type MapProjection } from "./iso";
import { overlapsLabel, type LabelBox } from "./label-layout";
import { normalize } from "./streets";
import type { MapView } from "./world-map";

export type LandmarkKind = "town" | "water" | "place" | "building";
export type Landmark = { name: string; kind: LandmarkKind; x: number; y: number };

// Coordinates from the supplied custom-map Lua symbol export, not vanilla POIs.
export const LANDMARKS = data.landmarks as Landmark[];
export const MAP_CREDITS = data.credits;

const kinds = {
  town: { priority: 0, minZoom: -Infinity, maxZoom: -0.75, size: 17, color: "#f9efc8" },
  water: { priority: 1, minZoom: -4.5, maxZoom: Infinity, size: 13, color: "#bcecf7" },
  place: { priority: 2, minZoom: -2.5, maxZoom: Infinity, size: 12, color: "#f4e7a6" },
  building: { priority: 3, minZoom: -1.25, maxZoom: Infinity, size: 12, color: "#fff0b8" },
} satisfies Record<LandmarkKind, { priority: number; minZoom: number; maxZoom: number; size: number; color: string }>;

export function landmarkVisible(landmark: Landmark, zoom: number) {
  const rule = kinds[landmark.kind];
  return zoom >= rule.minZoom && zoom <= rule.maxZoom;
}

export function findLandmarks(query: string, landmarks: readonly Landmark[] = LANDMARKS) {
  const q = normalize(query);
  if (!q) return [];
  return landmarks.filter(p => normalize(p.name).includes(q))
    .sort((a, b) => Number(normalize(b.name) === q) - Number(normalize(a.name) === q)
      || a.name.localeCompare(b.name, "es"));
}

/** Lay out labels at the original world positions, then reserve screen space for street labels. */
export function layoutLandmarks(
  landmarks: readonly Landmark[], view: MapView, width: number, height: number,
  projection: MapProjection, measure: (name: string, font: string) => number,
  selected: Landmark | null = null,
) {
  const center = project(view.x, view.y, projection), scale = 2 ** view.zoom;
  const candidates = landmarks.filter(p => p === selected || landmarkVisible(p, view.zoom))
    .sort((a, b) => Number(b === selected) - Number(a === selected) || kinds[a.kind].priority - kinds[b.kind].priority);
  const placed: { point: Landmark; x: number; y: number; labelY: number; font: string; color: string; box: LabelBox; selected: boolean }[] = [];
  for (const point of candidates) {
    const projected = project(point.x, point.y, projection);
    const x = (projected.x - center.x) * scale + width / 2;
    const y = (projected.y - center.y) * scale + height / 2;
    if (x < 6 || y < 6 || x > width - 6 || y > height - 6) continue;
    const rule = kinds[point.kind], active = point === selected;
    const size = active ? Math.max(14, rule.size) : rule.size;
    const font = `600 ${size}px sans-serif`;
    const halfWidth = measure(point.name, font) / 2 + 6;
    // Keep the dot fixed; the adjacent label may use either side vertically.
    for (const side of [-1, 1]) {
      const labelY = y + side * (size / 2 + 8);
      const box = { left: x - halfWidth, right: x + halfWidth, top: Math.min(y - 5, labelY - size / 2 - 4), bottom: Math.max(y + 5, labelY + size / 2 + 4) };
      if (box.left < 2 || box.right > width - 2 || box.top < 2 || box.bottom > height - 2) continue;
      if (placed.some(other => overlapsLabel(other.box, box))) continue;
      placed.push({ point, x, y, labelY, font, color: active ? "#b7f7a5" : rule.color, box, selected: active });
      break;
    }
  }
  return placed;
}

export function drawLandmarkLabels(canvas: HTMLCanvasElement, view: MapView, width: number, height: number,
  projection: MapProjection, selected: Landmark | null = null): LabelBox[] {
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];
  const dpr = canvas.width / width;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(20,22,18,0.95)";
  const placed = layoutLandmarks(LANDMARKS, view, width, height, projection, (name, font) => {
    ctx.font = font;
    return ctx.measureText(name).width;
  }, selected);
  for (const label of placed) {
    ctx.font = label.font;
    ctx.fillStyle = label.color;
    ctx.lineWidth = 4;
    ctx.strokeText(label.point.name, label.x, label.labelY);
    ctx.fillText(label.point.name, label.x, label.labelY);
    ctx.beginPath();
    ctx.arc(label.x, label.y, label.selected ? 4.5 : 2.5, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fill();
  }
  ctx.restore();
  return placed.map(label => label.box);
}
