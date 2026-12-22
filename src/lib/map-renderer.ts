import { visibleFeatures, type WorldMap, type MapFeature, type MapView } from "./world-map";
import { project, unproject } from "./iso";

export const ROOFS: Record<string, string> = { Residential: "#b9745c", CommunityServices: "#9a93c4", Industrial: "#8d939c", RetailAndCommercial: "#6f93b8", RestaurantsAndEntertainment: "#d0a04e", Medical: "#cf6a70", yes: "#b39684" };
const ROADS: Record<string, [number, string]> = { primary: [12, "#6d6b67"], secondary: [9, "#77746e"], tertiary: [6, "#86827a"], trail: [2.5, "#a8926c"] };
const FLOORS: Record<string, [number, number]> = { Residential: [1, 2], yes: [1, 2], CommunityServices: [2, 3], Industrial: [2, 3], RetailAndCommercial: [2, 4], RestaurantsAndEntertainment: [2, 3], Medical: [3, 4] };
const FLOOR = 4; // altura de un piso en unidades proyectadas
const MARGIN = 24; // espacio que ocupan edificios y árboles por encima del suelo
const TILE = 512; // píxeles CSS de cada mosaico en caché

const hash = (a: number, b: number) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * k))).join(",")})`;
};
// La altura no viene en los datos: se asigna según el tipo de edificio.
export function buildingFloors(type: string, x: number, y: number) {
  const [min, max] = FLOORS[type] ?? [1, 2];
  return min + Math.floor(hash(x, y) * (max - min + 1));
}

function inside(rings: Float32Array[], x: number, y: number) {
  let hit = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i]!, yi = r[i + 1]!, xj = r[j]!, yj = r[j + 1]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  return hit;
}

function trace(ctx: CanvasRenderingContext2D, f: MapFeature, lift = 0) {
  ctx.beginPath();
  for (const ring of f.rings) {
    for (let i = 0; i < ring.length; i += 2) {
      const x = ring[i]! - ring[i + 1]!, y = (ring[i]! + ring[i + 1]!) / 2 - lift;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    if (f.type === "Polygon") ctx.closePath();
  }
}

function building(ctx: CanvasRenderingContext2D, f: MapFeature) {
  const kind = f.properties["building"] ?? "yes";
  const roof = ROOFS[kind] ?? ROOFS["yes"]!;
  const height = buildingFloors(kind, f.bounds[0], f.bounds[1]) * FLOOR;
  const ring = f.rings[0]!;
  const walls: [number, number, number, number, number][] = [];
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    const a = ring[i]!, b = ring[i + 1]!, c = ring[j]!, d = ring[j + 1]!;
    walls.push([a, b, c, d, a + b + c + d]);
  }
  walls.sort((p, q) => p[4] - q[4]); // de atrás hacia delante
  for (const [a, b, c, d] of walls) {
    ctx.fillStyle = shade(roof, Math.abs(c - a) >= Math.abs(d - b) ? 0.72 : 0.52);
    ctx.beginPath();
    ctx.moveTo(a - b, (a + b) / 2);
    ctx.lineTo(c - d, (c + d) / 2);
    ctx.lineTo(c - d, (c + d) / 2 - height);
    ctx.lineTo(a - b, (a + b) / 2 - height);
    ctx.closePath();
    ctx.fill();
  }
  trace(ctx, f, height);
  ctx.fillStyle = shade(roof, 1.08);
  ctx.fill("evenodd");
  ctx.strokeStyle = shade(roof, 0.62);
  ctx.lineWidth = 0.5;
  ctx.stroke();
}

function trees(ctx: CanvasRenderingContext2D, f: MapFeature, area: [number, number, number, number]) {
  const step = 9;
  const x0 = Math.floor(Math.max(f.bounds[0], area[0]) / step), x1 = Math.ceil(Math.min(f.bounds[2], area[2]) / step);
  const y0 = Math.floor(Math.max(f.bounds[1], area[1]) / step), y1 = Math.ceil(Math.min(f.bounds[3], area[3]) / step);
  const found: [number, number, number][] = [];
  for (let i = x0; i <= x1; i++)
    for (let j = y0; j <= y1; j++) {
      const x = (i + hash(i, j)) * step, y = (j + hash(j, i)) * step;
      if (inside(f.rings, x, y)) found.push([x, y, hash(i + 3, j + 7)]);
    }
  found.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  for (const [x, y, r] of found) {
    const p = project(x, y), size = 4 + r * 3;
    ctx.fillStyle = r > 0.5 ? "#54753f" : "#638349";
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - size * 2.2);
    ctx.lineTo(p.x + size, p.y);
    ctx.lineTo(p.x - size, p.y);
    ctx.fill();
  }
}

function paintTile(ctx: CanvasRenderingContext2D, map: WorldMap, left: number, top: number, span: number, scale: number, dpr: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, -left * scale * dpr, -top * scale * dpr);
  // Suelo del mundo (rombo).
  ctx.beginPath();
  const w = map.cellsX * map.cellSize, h = map.cellsY * map.cellSize;
  for (const [x, y] of [[0, 0], [w, 0], [w, h], [0, h]] as const) {
    const p = project(x, y);
    ctx.lineTo(p.x, p.y);
  }
  ctx.fillStyle = "#cfc9a4";
  ctx.fill();

  const corners = [[left, top], [left + span, top], [left, top + span + MARGIN], [left + span, top + span + MARGIN]].map(([X, Y]) => unproject(X!, Y!));
  const area: [number, number, number, number] = [
    Math.min(...corners.map((c) => c.x)) - 12, Math.min(...corners.map((c) => c.y)) - 12,
    Math.max(...corners.map((c) => c.x)) + 12, Math.max(...corners.map((c) => c.y)) + 12,
  ];
  // El rectángulo del mundo es mayor que el mosaico: descartar lo que no se ve.
  const features = visibleFeatures(map, area).filter((f) => {
    const [a, b, c, d] = f.bounds;
    return c - b >= left - 12 && a - d <= left + span + 12 && (c + d) / 2 >= top - 12 && (a + b) / 2 <= top + span + MARGIN;
  });
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const buildings: MapFeature[] = [];
  for (const f of features) {
    if (f.layer === 5) {
      buildings.push(f);
      continue;
    }
    trace(ctx, f);
    const road = ROADS[f.properties["highway"] ?? ""];
    const color = f.layer === 4 ? "#56524c" : f.layer === 3 ? (road?.[1] ?? "#86827a") : f.layer === 2 ? "#5f93ad" : "#8fa56f";
    if (f.type === "Polygon") {
      ctx.fillStyle = color;
      ctx.fill("evenodd");
      if (f.layer === 1 && scale >= 0.5) trees(ctx, f, area);
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(f.layer === 3 ? (road?.[0] ?? 5) : 2, 0.8 / scale);
      ctx.stroke();
    }
  }
  if (scale < 0.4) {
    // Vista lejana: solo huellas planas.
    for (const f of buildings) {
      trace(ctx, f);
      ctx.fillStyle = ROOFS[f.properties["building"] ?? "yes"] ?? ROOFS["yes"]!;
      ctx.fill("evenodd");
    }
    return;
  }
  buildings.sort((a, b) => a.bounds[0] + a.bounds[2] + a.bounds[1] + a.bounds[3] - (b.bounds[0] + b.bounds[2] + b.bounds[1] + b.bounds[3]));
  for (const f of buildings) building(ctx, f);
}

export function createMapRenderer(canvas: HTMLCanvasElement, map: WorldMap) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador no permite dibujar el mapa.");
  const cache = new Map<string, HTMLCanvasElement>();
  /** Dibuja la vista. Devuelve true si quedan mosaicos por generar. */
  return (view: MapView, width: number, height: number) => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#161814";
    ctx.fillRect(0, 0, width, height);
    const scale = 2 ** view.zoom, level = Math.round(view.zoom), levelScale = 2 ** level, span = TILE / levelScale;
    const center = project(view.x, view.y), left = center.x - width / scale / 2, top = center.y - height / scale / 2;
    const size = span * scale;
    const wanted: [number, number][] = [];
    for (let i = Math.floor(left / span); i <= Math.floor((left + width / scale) / span); i++)
      for (let j = Math.floor(top / span); j <= Math.floor((top + height / scale) / span); j++) wanted.push([i, j]);
    // Primero los mosaicos del centro.
    wanted.sort((a, b) => Math.hypot((a[0] + 0.5) * span - center.x, (a[1] + 0.5) * span - center.y) - Math.hypot((b[0] + 0.5) * span - center.x, (b[1] + 0.5) * span - center.y));
    const started = performance.now();
    let pending = false;
    for (const [i, j] of wanted) {
      const key = `${level}:${i}:${j}`;
      let tile = cache.get(key);
      if (!tile && performance.now() - started < 24) {
        tile = document.createElement("canvas");
        tile.width = tile.height = Math.round(TILE * dpr);
        paintTile(tile.getContext("2d")!, map, i * span, j * span, span, levelScale, dpr);
        cache.set(key, tile);
        if (cache.size > 160) cache.delete(cache.keys().next().value!);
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
          const f = 2 ** up, parent = cache.get(`${level - up}:${Math.floor(i / f)}:${Math.floor(j / f)}`);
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
