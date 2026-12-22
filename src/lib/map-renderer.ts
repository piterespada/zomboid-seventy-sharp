import { visibleFeatures, type WorldMap, type MapFeature, type MapView } from './world-map';
const BUILDING_COLORS: Record<string, string> = { Residential: '#be927c', CommunityServices: '#a7a376', Industrial: '#969baf', RetailAndCommercial: '#a87da4', RestaurantsAndEntertainment: '#d2a16c', Medical: '#bd7470', yes: '#be927c' };
const ROAD_WIDTHS: Record<string, number> = { primary: 12, secondary: 8, tertiary: 5, trail: 2 };
export function createMapRenderer(canvas: HTMLCanvasElement, map: WorldMap) {
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Este navegador no permite dibujar el mapa.');
  const paths = new WeakMap<MapFeature, Path2D>();
  return (view: MapView, width: number, height: number) => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#ded8bd'; ctx.fillRect(0, 0, width, height);
    const scale = 2 ** view.zoom, left = view.x - width / scale / 2, top = view.y - height / scale / 2;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, -left * scale * dpr, -top * scale * dpr);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const feature of visibleFeatures(map, [left - 20, top - 20, left + width / scale + 20, top + height / scale + 20])) {
      let path = paths.get(feature);
      if (!path) {
        path = new Path2D();
        for (const ring of feature.rings) {
          if (ring.length < 2) continue;
          path.moveTo(ring[0] ?? 0, ring[1] ?? 0);
          for (let i = 2; i < ring.length; i += 2) path.lineTo(ring[i] ?? 0, ring[i + 1] ?? 0);
          if (feature.type === 'Polygon') path.closePath();
        }
        paths.set(feature, path);
      }
      const properties = feature.properties;
      const color = feature.layer === 5 ? BUILDING_COLORS[properties['building'] ?? 'yes'] ?? BUILDING_COLORS['yes']! : feature.layer === 4 ? '#6f6b63' : feature.layer === 3 ? (properties['highway'] === 'trail' ? '#b5a98b' : '#f1eee0') : feature.layer === 2 ? '#7eabb8' : '#a2b18a';
      ctx.fillStyle = color; ctx.strokeStyle = color;
      if (feature.type === 'Polygon') ctx.fill(path, 'evenodd');
      else { ctx.lineWidth = feature.layer === 3 ? ROAD_WIDTHS[properties['highway'] ?? 'tertiary'] ?? 4 : feature.layer === 4 ? 2 : 1; ctx.stroke(path); }
      if (feature.layer === 4) { ctx.strokeStyle = '#4e4f49'; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.stroke(path); ctx.setLineDash([]); }
    }
  };
}
