import type { MapView } from "./world-map";
import { project, type MapProjection } from "./iso";
import { overlapsLabel, type LabelBox } from "./label-layout";

/** [nombre, anchura, [x1, y1, x2, y2, ...]] en tiles del mundo. */
export type Street = [string, number, number[]];

const length = (p: number[]) => {
  let total = 0;
  for (let i = 2; i < p.length; i += 2) total += Math.hypot(p[i]! - p[i - 2]!, p[i + 1]! - p[i - 1]!);
  return total;
};
export const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Una calle completa: todos sus tramos conectados. */
export type StreetMatch = { name: string; x: number; y: number; parts: number[][] };

/** Distancia de un punto a una línea quebrada. */
export function distanceTo(p: number[], x: number, y: number) {
  let best = Infinity;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2]!, ay = p[i - 1]!, dx = p[i]! - ax, dy = p[i + 1]! - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

const GAP = 12; // tiles de separación que aún se consideran la misma calle
const touches = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i += 2) if (distanceTo(b, a[i]!, a[i + 1]!) <= GAP) return true;
  for (let i = 0; i < b.length; i += 2) if (distanceTo(a, b[i]!, b[i + 1]!) <= GAP) return true;
  return false;
};

/** Agrupa los tramos conectados de un mismo nombre. */
function connected(parts: number[][]) {
  const left = [...parts], groups: number[][][] = [];
  while (left.length) {
    const group = [left.pop()!];
    for (let i = 0; i < group.length; i++)
      for (let j = left.length - 1; j >= 0; j--) if (touches(group[i]!, left[j]!)) group.push(...left.splice(j, 1));
    groups.push(group);
  }
  return groups;
}

const middle = (p: number[]) => {
  let rest = length(p) / 2;
  for (let i = 2; i < p.length; i += 2) {
    const d = Math.hypot(p[i]! - p[i - 2]!, p[i + 1]! - p[i - 1]!);
    if (d >= rest && d > 0) {
      const t = rest / d;
      return { x: p[i - 2]! + (p[i]! - p[i - 2]!) * t, y: p[i - 1]! + (p[i + 1]! - p[i - 1]!) * t };
    }
    rest -= d;
  }
  return { x: p[0]!, y: p[1]! };
};

/** Calles que coinciden, de la más larga a la más corta. */
export function findStreets(streets: Street[], query: string): StreetMatch[] {
  const q = normalize(query);
  if (!q) return [];
  let found = streets.filter((s) => normalize(s[0]) === q);
  if (!found.length) found = streets.filter((s) => normalize(s[0]).includes(q));
  const byName = new Map<string, number[][]>();
  for (const [name, , p] of found) byName.set(name, [...(byName.get(name) ?? []), p]);
  return [...byName]
    .flatMap(([name, parts]) => connected(parts).map((group) => ({ name, parts: group, total: group.reduce((sum, p) => sum + length(p), 0) })))
    .sort((a, b) => b.total - a.total)
    .map(({ name, parts }) => ({ name, parts, ...middle([...parts].sort((a, b) => length(b) - length(a))[0]!) }));
}

/** La calle completa que pasa por un punto del mapa, si hay alguna a menos de `radius` tiles. */
export function streetAt(streets: Street[], x: number, y: number, radius: number): StreetMatch | null {
  let name = "", part: number[] | null = null, best = radius;
  for (const [n, , p] of streets) {
    const d = distanceTo(p, x, y);
    if (d <= best) [best, name, part] = [d, n, p];
  }
  if (!part) return null;
  return findStreets(streets, name).find((m) => m.name === name && m.parts.includes(part!)) ?? null;
}

/** Pinta en azul la calle seleccionada. */
export function drawStreetHighlight(canvas: HTMLCanvasElement, parts: number[][], view: MapView, width: number, height: number, projection: MapProjection = "isometric") {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = canvas.width / width, scale = 2 ** view.zoom, c = project(view.x, view.y, projection);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const p of parts)
    for (let i = 0; i < p.length; i += 2) {
      const q = project(p[i]!, p[i + 1]!, projection);
      const x = (q.x - c.x) * scale + width / 2, y = (q.y - c.y) * scale + height / 2;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  ctx.strokeStyle = "rgba(37, 110, 255, 0.75)";
  ctx.lineWidth = Math.max(5, 9 * scale);
  ctx.stroke();
}

/** Escribe los nombres sobre el mapa, siguiendo la dirección de cada calle y sin solaparlos. */
export function drawStreetLabels(canvas: HTMLCanvasElement, streets: Street[], view: MapView, width: number, height: number, projection: MapProjection = "isometric", reserved: readonly LabelBox[] = []) {
  const ctx = canvas.getContext("2d");
  if (!ctx || view.zoom < -2.5) return;
  const dpr = canvas.width / width, scale = 2 ** view.zoom, c = project(view.x, view.y, projection);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = "600 12px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "rgba(20, 22, 18, 0.85)";
  ctx.fillStyle = "#f6f2df";
  const minWidth = view.zoom < -1.5 ? 5 : view.zoom < -0.75 ? 4 : 0;
  const placed: { name: string; x: number; y: number; r: number }[] = [];
  const widths = new Map<string, number>();
  for (const [name, w, p] of streets) {
    if (w < minWidth) continue;
    // Tramo visible más largo de la calle.
    let best = 0, bx = 0, by = 0, angle = 0, total = 0;
    for (let i = 2; i < p.length; i += 2) {
      const a = project(p[i - 2]!, p[i - 1]!, projection), b = project(p[i]!, p[i + 1]!, projection);
      const dx = (b.x - a.x) * scale, dy = (b.y - a.y) * scale, d = Math.hypot(dx, dy);
      total += d;
      const x = ((a.x + b.x) / 2 - c.x) * scale + width / 2, y = ((a.y + b.y) / 2 - c.y) * scale + height / 2;
      if (d > best && x > 0 && x < width && y > 0 && y < height) {
        best = d; bx = x; by = y; angle = Math.atan2(dy, dx);
      }
    }
    if (!best) continue;
    let text = widths.get(name);
    if (text === undefined) widths.set(name, (text = ctx.measureText(name).width));
    if (total < text * 0.8) continue;
    const r = text / 2;
    // Use the axis-aligned envelope of the rotated street label for POI avoidance.
    const rx = Math.abs(Math.cos(angle)) * r + Math.abs(Math.sin(angle)) * 8 + 2;
    const ry = Math.abs(Math.sin(angle)) * r + Math.abs(Math.cos(angle)) * 8 + 2;
    if (reserved.some(box => overlapsLabel(box, { left: bx - rx, right: bx + rx, top: by - ry, bottom: by + ry }))) continue;
    if (placed.some((o) => Math.hypot(o.x - bx, o.y - by) < (o.name === name ? 320 : (o.r + r) * 0.8))) continue;
    placed.push({ name, x: bx, y: by, r });
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle < -Math.PI / 2) angle += Math.PI;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(angle);
    ctx.strokeText(name, 0, 0);
    ctx.fillText(name, 0, 0);
    ctx.restore();
  }
}
