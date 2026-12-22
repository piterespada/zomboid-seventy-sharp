import { visibleFeatures, type WorldMap, type MapFeature, type MapView } from "./world-map";
import { project, unproject, type MapProjection } from "./iso";

export const ROOFS: Record<string, string> = { Residential: "#d1996c", CommunityServices: "#9575bd", Industrial: "#889cac", RetailAndCommercial: "#a7bb58", RestaurantsAndEntertainment: "#e4c453", Medical: "#d78897", Hospitality: "#6bbac1", Parks: "#74a375", yes: "#a9a69a" };
export const MAP_COLORS = { ground: "#e8e7d6", forest: "#a4b793", water: "#79b6c3", road: "#99978a", rail: "#706d66" };
const ROADS: Record<string, [number, string]> = { primary: [12, "#817f73"], secondary: [9, "#8b897f"], tertiary: [6, "#99978a"], trail: [2.5, "#c5c1ad"] };
const FLOORS: Record<string, [number, number]> = { Residential: [1, 2], yes: [1, 2], CommunityServices: [2, 3], Industrial: [2, 3], RetailAndCommercial: [2, 4], RestaurantsAndEntertainment: [2, 3], Medical: [3, 4] };
const TILE = 512; // píxeles CSS de cada mosaico en caché

const hash = (a: number, b: number) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
// La altura no viene en los datos: se asigna según el tipo de edificio.
export function buildingFloors(type: string, x: number, y: number) {
  const [min, max] = FLOORS[type] ?? [1, 2];
  return min + Math.floor(hash(x, y) * (max - min + 1));
}

function trace(ctx: CanvasRenderingContext2D, f: MapFeature, projection: MapProjection) {
  ctx.beginPath();
  for (const ring of f.rings) {
    for (let i = 0; i < ring.length; i += 2) {
      const { x, y } = project(ring[i]!, ring[i + 1]!, projection);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    if (f.type === "Polygon") ctx.closePath();
  }
}

function paintTile(ctx: CanvasRenderingContext2D, map: WorldMap, left: number, top: number, span: number, scale: number, dpr: number, projection: MapProjection) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, -left * scale * dpr, -top * scale * dpr);
  // Suelo del mundo (rombo).
  ctx.beginPath();
  const w = map.cellsX * map.cellSize, h = map.cellsY * map.cellSize;
  for (const [x, y] of [[0, 0], [w, 0], [w, h], [0, h]] as const) {
    const p = project(x, y, projection);
    ctx.lineTo(p.x, p.y);
  }
  ctx.fillStyle = MAP_COLORS.ground;
  ctx.fill();

  const corners = [[left, top], [left + span, top], [left, top + span], [left + span, top + span]].map(([X, Y]) => unproject(X!, Y!, projection));
  const area: [number, number, number, number] = [
    Math.min(...corners.map((c) => c.x)) - 12, Math.min(...corners.map((c) => c.y)) - 12,
    Math.max(...corners.map((c) => c.x)) + 12, Math.max(...corners.map((c) => c.y)) + 12,
  ];
  // El rectángulo del mundo es mayor que el mosaico: descartar lo que no se ve.
  const features = visibleFeatures(map, area).filter((f) => {
    const [a, b, c, d] = f.bounds;
    const projected = [[a,b],[a,d],[c,b],[c,d]].map(([x,y]) => project(x!,y!,projection));
    return Math.max(...projected.map(p=>p.x)) >= left - 12 &&
      Math.min(...projected.map(p=>p.x)) <= left + span + 12 &&
      Math.max(...projected.map(p=>p.y)) >= top - 12 &&
      Math.min(...projected.map(p=>p.y)) <= top + span + 12;
  });
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // La simbología mantiene las huellas y no tapa las calles.
  // En caso de huellas duplicadas, dibujar "yes" antes de una categoría conocida.
  features.sort((a,b)=>a.layer-b.layer || (a.layer===5 ? Number(a.properties["building"] !== "yes")-Number(b.properties["building"] !== "yes") : 0));
  for (const f of features) {
    trace(ctx, f, projection);
    const road = ROADS[f.properties["highway"] ?? ""];
    const color = f.layer === 5 ? (ROOFS[f.properties["building"] ?? "yes"] ?? ROOFS["yes"]!)
      : f.layer === 4 ? MAP_COLORS.rail : f.layer === 3 ? (road?.[1] ?? MAP_COLORS.road)
      : f.layer === 2 ? MAP_COLORS.water : MAP_COLORS.forest;
    if (f.type === "Polygon") {
      ctx.fillStyle = color;
      ctx.fill("evenodd");
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(f.layer === 3 ? (road?.[0] ?? 5) : 2, 0.8 / scale);
      ctx.stroke();
    }
  }
}

export function createMapRenderer(canvas: HTMLCanvasElement, map: WorldMap) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador no permite dibujar el mapa.");
  const cache = new Map<string, HTMLCanvasElement>();
  /** Dibuja la vista. Devuelve true si quedan mosaicos por generar. */
  return (view: MapView, width: number, height: number, projection: MapProjection = "isometric") => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#161814";
    ctx.fillRect(0, 0, width, height);
    const scale = 2 ** view.zoom, level = Math.round(view.zoom), levelScale = 2 ** level, span = TILE / levelScale;
    const center = project(view.x, view.y, projection), left = center.x - width / scale / 2, top = center.y - height / scale / 2;
    const size = span * scale;
    const wanted: [number, number][] = [];
    for (let i = Math.floor(left / span); i <= Math.floor((left + width / scale) / span); i++)
      for (let j = Math.floor(top / span); j <= Math.floor((top + height / scale) / span); j++) wanted.push([i, j]);
    // Primero los mosaicos del centro.
    wanted.sort((a, b) => Math.hypot((a[0] + 0.5) * span - center.x, (a[1] + 0.5) * span - center.y) - Math.hypot((b[0] + 0.5) * span - center.x, (b[1] + 0.5) * span - center.y));
    const started = performance.now();
    let pending = false;
    for (const [i, j] of wanted) {
      const key = `${projection}:${dpr}:${level}:${i}:${j}`;
      let tile = cache.get(key);
      if (!tile && performance.now() - started < 24) {
        tile = document.createElement("canvas");
        tile.width = tile.height = Math.round(TILE * dpr);
        paintTile(tile.getContext("2d")!, map, i * span, j * span, span, levelScale, dpr, projection);
        cache.set(key, tile);
        if (cache.size > Math.min(160, Math.floor(128 * 1024 * 1024 / (tile.width * tile.height * 4)))) cache.delete(cache.keys().next().value!);
      }
      const dx = (i * span - left) * scale, dy = (j * span - top) * scale;
      if (tile) {
        cache.delete(key); // el más usado pasa al final
        cache.set(key, tile);
        ctx.drawImage(tile, dx, dy, size + 0.5, size + 0.5);
      } else {
        pending = true;
        // Mientras tanto, ampliar un mosaico de un nivel más lejano.
        for (let up = 1; up <= 4; up++) {
          const f = 2 ** up, parent = cache.get(`${projection}:${dpr}:${level - up}:${Math.floor(i / f)}:${Math.floor(j / f)}`);
          if (!parent) continue;
          const s = parent.width / f;
          ctx.drawImage(parent, (((i % f) + f) % f) * s, (((j % f) + f) % f) * s, s, s, dx, dy, size + 0.5, size + 0.5);
          break;
        }
      }
    }
    return pending;
  };
}
