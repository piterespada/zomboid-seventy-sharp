import { unproject, type MapProjection } from "./iso";

/**
 * Ground distance along the horizontal screen axis, in world tiles per CSS pixel.
 * The canvas bitmap's device pixel ratio is deliberately not part of this calculation.
 */
export function horizontalTilesPerPixel(zoom: number, projection: MapProjection) {
  const origin = unproject(0, 0, projection);
  const end = unproject(1, 0, projection);
  return Math.hypot(end.x - origin.x, end.y - origin.y) / 2 ** zoom;
}

/** Select a readable 1/2/5 distance without exceeding the allotted CSS width. */
export function horizontalMapScale(zoom: number, projection: MapProjection, maxWidth = 112) {
  const tilesPerPixel = horizontalTilesPerPixel(zoom, projection);
  const maximum = maxWidth * tilesPerPixel;
  const power = 10 ** Math.floor(Math.log10(maximum));
  const normalized = maximum / power;
  const tiles = Math.max(1, (normalized >= 5 ? 5 : normalized >= 2 ? 2 : 1) * power);
  return { tiles, pixels: tiles / tilesPerPixel };
}

// A game-distance convention, not a georeferenced real-world measurement.
export function formatMapDistance(tiles: number) {
  const format = new Intl.NumberFormat("es-HN", { maximumFractionDigits: 2 });
  return tiles >= 1000 ? `${format.format(tiles / 1000)} km` : `${format.format(tiles)} m`;
}
