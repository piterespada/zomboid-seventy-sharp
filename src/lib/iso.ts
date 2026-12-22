import { zoomAt, type MapView } from "./world-map";

// Proyección isométrica: X = x - y, Y = (x + y) / 2.
export const project = (x: number, y: number) => ({ x: x - y, y: (x + y) / 2 });
export const unproject = (X: number, Y: number) => ({ x: Y + X / 2, y: Y - X / 2 });

/** Tile del mundo (a nivel del suelo) bajo un punto de la pantalla. */
export function screenToWorld(view: MapView, px: number, py: number, width: number, height: number) {
  const c = project(view.x, view.y), scale = 2 ** view.zoom;
  return unproject(c.x + (px - width / 2) / scale, c.y + (py - height / 2) / scale);
}
export function panBy(view: MapView, dx: number, dy: number): MapView {
  const c = project(view.x, view.y), scale = 2 ** view.zoom;
  return { ...unproject(c.x - dx / scale, c.y - dy / scale), zoom: view.zoom };
}
export function isoZoomAt(view: MapView, zoom: number, px: number, py: number, width: number, height: number): MapView {
  const next = zoomAt({ ...project(view.x, view.y), zoom: view.zoom }, zoom, px, py, width, height);
  return { ...unproject(next.x, next.y), zoom: next.zoom };
}
