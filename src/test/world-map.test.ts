import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { parseWorldMap, visibleFeatures, parseViewHash, viewHash, zoomAt } from '@/lib/world-map';
const bytes = readFileSync('public/worldmap.bin');
const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
describe('Committed IGMB map', () => {
  it('parses every real record, ring and property without trailing bytes', () => {
    const map = parseWorldMap(buffer);
    expect([map.version, map.cellSize, map.cellsX, map.cellsY]).toEqual([2, 256, 73, 57]);
    expect(map.features.length).toBeGreaterThan(1000);
    expect(new Set(map.features.flatMap(f => Object.keys(f.properties)))).toEqual(new Set(['highway', 'building', 'natural', 'water', 'railway']));
    expect(new Set(map.features.map(f => f.layer))).toEqual(new Set([1, 2, 3, 4, 5]));
    const feature = map.features.find(f => f.rings.length > 0 && f.bounds[0] > 256);
    expect(feature).toBeDefined();
    if (!feature) throw new Error('Real feature missing');
    const visible = visibleFeatures(map, feature.bounds);
    expect(visible).toContain(feature);
    expect(visible.map(f => f.layer)).toEqual(visible.map(f => f.layer).sort((a,b) => a-b));
    console.log(`Parsed ${map.features.length} real features across ${map.cells.size} indexed cells`);
  });
  it('rejects invalid magic and truncated data', () => {
    expect(() => parseWorldMap(buffer.slice(0, 100))).toThrow();
    const corrupt = buffer.slice(0); new Uint8Array(corrupt)[0] = 0;
    expect(() => parseWorldMap(corrupt)).toThrow('IGMB');
  });
});
describe('Tile coordinates and zoom', () => {
  it('restores X, south-positive Y and fractional zoom from the specified hash', () => {
    expect(parseViewHash('#10620x9420x-2.5')).toEqual({ x: 10620, y: 9420, zoom: -2.5 });
    const view = { x: 10620.1, y: 9420.2, zoom: -2.5 };
    expect(parseViewHash(viewHash(view))).toEqual(view);
    expect(parseViewHash('#bad')).toBeNull();
  });
  it('keeps the tile under the zoom cursor stationary', () => {
    const view = { x: 5000, y: 6000, zoom: -2 };
    const next = zoomAt(view, -1.5, 800, 400, 1000, 800);
    expect(next.x + (800-500) / 2 ** next.zoom).toBeCloseTo(view.x + (800-500) / 2 ** view.zoom);
    expect(next.y).toBe(view.y);
    expect(zoomAt(view, 100, 500, 400, 1000, 800).zoom).toBe(5);
    expect(zoomAt(view, -100, 500, 400, 1000, 800).zoom).toBe(-6);
  });
});
