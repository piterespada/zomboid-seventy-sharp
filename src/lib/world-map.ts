export const WORLD_WIDTH = 18688;
export const WORLD_HEIGHT = 14592;
export type MapFeature = { type: string; rings: Float32Array[]; properties: Record<string, string>; bounds: [number, number, number, number]; layer: number };
export type WorldMap = { version: number; cellSize: number; cellsX: number; cellsY: number; features: MapFeature[]; cells: Map<string, MapFeature[]> };
export type MapView = { x: number; y: number; zoom: number };
export const clampZoom = (zoom: number) => Math.max(-6, Math.min(5, zoom));
export function parseViewHash(hash: string): MapView | null {
  const match = /^#(-?\d+(?:\.\d+)?)x(-?\d+(?:\.\d+)?)x(-?\d+(?:\.\d+)?)$/.exec(hash);
  if (!match) return null;
  const x = Number(match[1]), y = Number(match[2]), zoom = Number(match[3]);
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(zoom) && Math.abs(x) <= 1e7 && Math.abs(y) <= 1e7 ? { x, y, zoom: clampZoom(zoom) } : null;
}
export function viewHash(view: MapView): string { return `#${view.x.toFixed(1)}x${view.y.toFixed(1)}x${view.zoom.toFixed(3)}`; }
export function zoomAt(view: MapView, zoom: number, px: number, py: number, width: number, height: number): MapView {
  const next = clampZoom(zoom), oldScale = 2 ** view.zoom, newScale = 2 ** next;
  return { x: view.x + (px - width / 2) * (1 / oldScale - 1 / newScale), y: view.y + (py - height / 2) * (1 / oldScale - 1 / newScale), zoom: next };
}
export function parseWorldMap(buffer: ArrayBuffer): WorldMap {
  const data = new DataView(buffer); let offset = 0;
  const need = (n: number) => { if (offset + n > data.byteLength) throw new Error('El archivo del mapa está incompleto.'); };
  const i32 = () => { need(4); const n = data.getInt32(offset, true); offset += 4; return n; };
  const u16 = () => { need(2); const n = data.getUint16(offset, true); offset += 2; return n; };
  const i16 = () => { need(2); const n = data.getInt16(offset, true); offset += 2; return n; };
  const u8 = () => { need(1); return data.getUint8(offset++); };
  need(24);
  if (String.fromCharCode(...new Uint8Array(buffer, 0, 4)) !== 'IGMB') throw new Error('El archivo no es un mapa IGMB.');
  offset = 4;
  const version = i32(), cellSize = i32(), cellsX = i32(), cellsY = i32(), stringCount = i32();
  if (cellSize !== 256 || cellsX <= 0 || cellsY <= 0 || cellsX * cellsY > 100000 || stringCount < 0 || stringCount > 65536) throw new Error('Cabecera de mapa no válida.');
  const strings: string[] = [], decoder = new TextDecoder('utf-8', { fatal: true });
  for (let i = 0; i < stringCount; i++) { const length = u16(); need(length); strings.push(decoder.decode(new Uint8Array(buffer, offset, length))); offset += length; }
  const string = () => { const value = strings[u16()]; if (value === undefined) throw new Error('Índice de texto no válido.'); return value; };
  const features: MapFeature[] = [], cells = new Map<string, MapFeature[]>();
  for (let record = 0; record < cellsX * cellsY; record++) {
    const cx = i32(); if (cx === -1) continue;
    const cy = i32(), count = i32();
    if (count < 0 || count > 100000) throw new Error('Número de elementos no válido.');
    for (let f = 0; f < count; f++) {
      const type = string(), ringCount = u8(), rings: Float32Array[] = [];
      const bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let r = 0; r < ringCount; r++) {
        const points = u16(), ring = new Float32Array(points * 2);
        for (let p = 0; p < points; p++) {
          const x = cx * cellSize + i16(), y = cy * cellSize + i16(); ring[p * 2] = x; ring[p * 2 + 1] = y;
          bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], y); bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], y);
        }
        rings.push(ring);
      }
      const properties: Record<string, string> = Object.create(null) as Record<string, string>;
      const propCount = u8(); for (let p = 0; p < propCount; p++) { const key = string(); properties[key] = string(); }
      const layer = properties['building'] ? 5 : properties['railway'] ? 4 : properties['highway'] ? 3 : properties['water'] || properties['waterway'] ? 2 : 1;
      const feature = { type, rings, properties, bounds, layer }; features.push(feature);
      // Index actual bounds, not just the source cell: cross-cell shapes remain visible.
      for (let ix = Math.floor(bounds[0] / cellSize); ix <= Math.floor(bounds[2] / cellSize); ix++) {
        for (let iy = Math.floor(bounds[1] / cellSize); iy <= Math.floor(bounds[3] / cellSize); iy++) {
          const key = `${ix},${iy}`; let bucket = cells.get(key); if (!bucket) { bucket = []; cells.set(key, bucket); } bucket.push(feature);
        }
      }
    }
  }
  if (offset !== buffer.byteLength) throw new Error('El mapa contiene datos adicionales no reconocidos.');
  return { version, cellSize, cellsX, cellsY, features, cells };
}
export function visibleFeatures(map: WorldMap, bounds: [number, number, number, number]): MapFeature[] {
  const result = new Set<MapFeature>();
  const minX = Math.max(-128, Math.floor(bounds[0] / map.cellSize)), maxX = Math.min(map.cellsX + 128, Math.floor(bounds[2] / map.cellSize));
  const minY = Math.max(-128, Math.floor(bounds[1] / map.cellSize)), maxY = Math.min(map.cellsY + 128, Math.floor(bounds[3] / map.cellSize));
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) for (const f of map.cells.get(`${x},${y}`) ?? []) {
    if (f.bounds[2] >= bounds[0] && f.bounds[0] <= bounds[2] && f.bounds[3] >= bounds[1] && f.bounds[1] <= bounds[3]) result.add(f);
  }
  return [...result].sort((a, b) => a.layer - b.layer);
}
