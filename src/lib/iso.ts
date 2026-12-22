import { zoomAt, type MapView } from "./world-map";

export type MapProjection = "isometric" | "topdown";
export type MapMode = "textured" | "symbolic" | "topdown";
export const projectionFor = (mode: MapMode): MapProjection => mode === "topdown" ? "topdown" : "isometric";

// Ambos modos usan exactamente las mismas coordenadas del mundo.
export const project = (x: number, y: number, projection: MapProjection = "isometric") =>
  projection === "topdown" ? { x, y } : { x: x - y, y: (x + y) / 2 };
export const unproject = (X: number, Y: number, projection: MapProjection = "isometric") =>
  projection === "topdown" ? { x: X, y: Y } : { x: Y + X / 2, y: Y - X / 2 };

export function screenToWorld(view: MapView, px: number, py: number, width: number, height: number, projection: MapProjection = "isometric") {
  const c = project(view.x, view.y, projection), scale = 2 ** view.zoom;
  return unproject(c.x + (px - width / 2) / scale, c.y + (py - height / 2) / scale, projection);
}
export function panBy(view: MapView, dx: number, dy: number, projection: MapProjection = "isometric"): MapView {
  const c = project(view.x, view.y, projection), scale = 2 ** view.zoom;
  return { ...unproject(c.x - dx / scale, c.y - dy / scale, projection), zoom: view.zoom };
}
export function isoZoomAt(view: MapView, zoom: number, px: number, py: number, width: number, height: number, projection: MapProjection = "isometric"): MapView {
  const next = zoomAt({ ...project(view.x, view.y, projection), zoom: view.zoom }, zoom, px, py, width, height);
  return { ...unproject(next.x, next.y, projection), zoom: next.zoom };
}
export function fitZoom(width: number, height: number, worldWidth: number, worldHeight: number, projection: MapProjection) {
  const w = projection === "isometric" ? worldWidth + worldHeight : worldWidth;
  const h = projection === "isometric" ? (worldWidth + worldHeight) / 2 : worldHeight;
  return Math.log2(Math.min(width / w, height / h) * 0.96);
}
