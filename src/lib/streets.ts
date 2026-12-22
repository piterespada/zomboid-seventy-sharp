import type { MapView } from "./world-map";
import { project } from "./iso";

/** [nombre, anchura, [x1, y1, x2, y2, ...]] en tiles del mundo. */
export type Street = [string, number, number[]];

const length = (p: number[]) => {
  let total = 0;
  for (let i = 2; i < p.length; i += 2) total += Math.hypot(p[i]! - p[i - 2]!, p[i + 1]! - p[i - 1]!);
  return total;
};
export const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Puntos medios de las calles que coinciden, de la más larga a la más corta. */
export function findStreets(streets: Street[], query: string) {
  const q = normalize(query);
  if (!q) return [];
  let found = streets.filter((s) => normalize(s[0]) === q);
  if (!found.length) found = streets.filter((s) => normalize(s[0]).includes(q));
  return [...found]
    .sort((a, b) => length(b[2]) - length(a[2]))
    .map(([name, , p]) => {
      let rest = length(p) / 2;
      for (let i = 2; i < p.length; i += 2) {
        const d = Math.hypot(p[i]! - p[i - 2]!, p[i + 1]! - p[i - 1]!);
        if (d >= rest && d > 0) {
          const t = rest / d;
          return { name, x: p[i - 2]! + (p[i]! - p[i - 2]!) * t, y: p[i - 1]! + (p[i + 1]! - p[i - 1]!) * t };
        }
        rest -= d;
      }
      return { name, x: p[0]!, y: p[1]! };
    });
}

/** Escribe los nombres sobre el mapa, siguiendo la dirección de cada calle y sin solaparlos. */
export function drawStreetLabels(canvas: HTMLCanvasElement, streets: Street[], view: MapView, width: number, height: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx || view.zoom < -2.5) return;
  const dpr = canvas.width / width, scale = 2 ** view.zoom, c = project(view.x, view.y);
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
      const a = project(p[i - 2]!, p[i - 1]!), b = project(p[i]!, p[i + 1]!);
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
