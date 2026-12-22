import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Crosshair, Minus, Plus, PanelLeftClose, PanelLeftOpen, ArrowUpRight, Maximize2 } from 'lucide-react';
import { parseWorldMap, parseViewHash, viewHash, WORLD_WIDTH, WORLD_HEIGHT, type MapView, type WorldMap } from '@/lib/world-map';
import { createMapRenderer, ROOFS } from '@/lib/map-renderer';
import { drawStreetHighlight, drawStreetLabels, findStreets, streetAt, type Street } from '@/lib/streets';
import { isoZoomAt, panBy, screenToWorld } from '@/lib/iso';

// Zona de San Pedro Sula con más edificios.
const BUILDING_LEGEND = [['Residential', 'Viviendas'], ['RetailAndCommercial', 'Comercios'], ['RestaurantsAndEntertainment', 'Restaurantes y entretenimiento'], ['CommunityServices', 'Servicios comunitarios'], ['Medical', 'Salud y hospitales'], ['Industrial', 'Industrias'], ['yes', 'Sin clasificar']] as const;
const START: MapView = { x: 9100, y: 7400, zoom: -0.5 };

type MapControl = { go: (x: number, y: number) => void; zoom: (delta: number) => void; fit: () => void };
export function GameMap() {
  const canvas = useRef<HTMLCanvasElement>(null), surface = useRef<HTMLDivElement>(null), controls = useRef<MapControl | null>(null);
  const [map, setMap] = useState<WorldMap | null>(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [view, setView] = useState<MapView>(START);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [sidebar, setSidebar] = useState(true);
  const [targetX, setTargetX] = useState(''), [targetY, setTargetY] = useState(''), [coordinateError, setCoordinateError] = useState('');

  const [streets, setStreets] = useState<Street[]>([]);
  const [query, setQuery] = useState(''), [searchInfo, setSearchInfo] = useState('');
  const search = useRef({ query: '', index: -1 });
  const selected = useRef<number[][] | null>(null);
  useEffect(() => {
    // Los nombres son opcionales: si fallan, el mapa sigue funcionando.
    fetch('/streets.json').then(r => (r.ok ? r.json() : [])).then(setStreets).catch(() => setStreets([]));
  }, []);
  useEffect(() => {
    const controller = new AbortController(); setError(''); setMap(null);
    fetch('/worldmap.bin', { signal: controller.signal }).then(response => { if (!response.ok) throw new Error('No se pudo descargar el mapa.'); return response.arrayBuffer(); }).then(buffer => { if (!controller.signal.aborted) setMap(parseWorldMap(buffer)); }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'No se pudo cargar el mapa.'); });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => {
    const el = surface.current, drawing = canvas.current; if (!map || !el || !drawing) return;
    const render = createMapRenderer(drawing, map);
    let current = parseViewHash(window.location.hash) ?? START;
    let width = el.clientWidth, height = el.clientHeight, frame = 0, hashTimer = 0;
    const updateHash = () => { window.clearTimeout(hashTimer); hashTimer = window.setTimeout(() => window.history.replaceState(window.history.state, '', viewHash(current)), 150); };
    const draw = () => { frame = 0; const pending = render(current, width, height); if (selected.current) drawStreetHighlight(drawing, selected.current, current, width, height); drawStreetLabels(drawing, streets, current, width, height); setView({ ...current }); updateHash(); if (pending) schedule(); };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(draw); };
    const fit = () => { current = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: Math.max(-6, Math.log2(Math.min(width, 2 * height) / (WORLD_WIDTH + WORLD_HEIGHT) * 0.96)) }; schedule(); };
    schedule();
    controls.current = {
      go: (x, y) => { current = { ...current, x, y, zoom: Math.max(current.zoom, -0.5) }; schedule(); },
      zoom: delta => { current = isoZoomAt(current, Math.min(3, current.zoom + delta), width / 2, height / 2, width, height); schedule(); },
      fit,
    };
    const resize = new ResizeObserver(() => { width = el.clientWidth; height = el.clientHeight; schedule(); }); resize.observe(el);
    const wheel = (event: WheelEvent) => { event.preventDefault(); const rect = el.getBoundingClientRect(); const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1); current = isoZoomAt(current, Math.min(3, current.zoom - delta * 0.0015 / Math.LN2), event.clientX - rect.left, event.clientY - rect.top, width, height); schedule(); };
    type Point = { x: number; y: number };
    const pointers = new Map<number, Point>();
    const point = (event: PointerEvent): Point => { const rect = el.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top }; };
    let press: Point | null = null;
    const down = (event: PointerEvent) => { if (event.button !== 0) return; press = pointers.size ? null : point(event); el.setPointerCapture(event.pointerId); pointers.set(event.pointerId, point(event)); el.classList.add('is-dragging'); };
    const move = (event: PointerEvent) => {
      const next = point(event), world = screenToWorld(current, next.x, next.y, width, height);
      setCursor({ x: Math.floor(world.x), y: Math.floor(world.y) });
      const previous = pointers.get(event.pointerId); if (!previous) return;
      const before = [...pointers.values()]; pointers.set(event.pointerId, next); const after = [...pointers.values()];
      if (before.length >= 2 && before[0] && before[1] && after[0] && after[1]) {
        const oldMid = { x: (before[0].x + before[1].x) / 2, y: (before[0].y + before[1].y) / 2 }, newMid = { x: (after[0].x + after[1].x) / 2, y: (after[0].y + after[1].y) / 2 };
        const distance = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y), newDistance = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
        if (distance > 0 && newDistance > 0) current = isoZoomAt(current, Math.min(3, current.zoom + Math.log2(newDistance / distance)), oldMid.x, oldMid.y, width, height);
        current = panBy(current, newMid.x - oldMid.x, newMid.y - oldMid.y);
      } else current = panBy(current, next.x - previous.x, next.y - previous.y);
      schedule();
    };
    const up = (event: PointerEvent) => {
      // Un toque sin arrastrar selecciona la calle (o quita la selección).
      const end = point(event);
      if (event.type === 'pointerup' && press && Math.hypot(end.x - press.x, end.y - press.y) < 6) {
        const world = screenToWorld(current, end.x, end.y, width, height);
        const match = streetAt(streets, world.x, world.y, 12 / 2 ** current.zoom);
        selected.current = match?.parts ?? null;
        setSearchInfo(match?.name ?? '');
        schedule();
      }
      press = null;
      pointers.delete(event.pointerId); if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId); if (!pointers.size) el.classList.remove('is-dragging'); };
    const hashChange = () => { const restored = parseViewHash(window.location.hash); if (restored) { current = restored; schedule(); } };
    const keyDown = (event: KeyboardEvent) => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) { event.preventDefault(); current = panBy(current, event.key === 'ArrowLeft' ? 80 : event.key === 'ArrowRight' ? -80 : 0, event.key === 'ArrowUp' ? 80 : event.key === 'ArrowDown' ? -80 : 0); schedule(); } else if (event.key === '+' || event.key === '-') { event.preventDefault(); controls.current?.zoom(event.key === '+' ? 0.5 : -0.5); } };
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('keydown', keyDown); window.addEventListener('hashchange', hashChange);
    return () => { resize.disconnect(); window.cancelAnimationFrame(frame); window.clearTimeout(hashTimer); controls.current = null; el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('keydown', keyDown); window.removeEventListener('hashchange', hashChange); };
  }, [map, streets]);
  const findStreet = (event: FormEvent) => {
    event.preventDefault();
    const results = findStreets(streets, query);
    if (!results.length) { selected.current = null; setSearchInfo('No hay calles con ese nombre.'); controls.current?.zoom(0); return; }
    // Buscar de nuevo el mismo nombre salta a la siguiente coincidencia.
    const index = search.current.query === query ? (search.current.index + 1) % results.length : 0;
    search.current = { query, index };
    const found = results[index]!;
    selected.current = found.parts;
    setSearchInfo(`${found.name} (${index + 1} de ${results.length})`);
    controls.current?.go(found.x, found.y);
  };
  const names = [...new Set(streets.map(s => s[0]))];
  const go = (event: FormEvent) => { event.preventDefault(); const x = Number(targetX), y = Number(targetY); if (!targetX.trim() || !targetY.trim() || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > WORLD_WIDTH || y > WORLD_HEIGHT) { setCoordinateError(`Usa X entre 0 y ${WORLD_WIDTH}, Y entre 0 y ${WORLD_HEIGHT}.`); return; } setCoordinateError(''); controls.current?.go(x, y); };
  const scale = 2 ** view.zoom;
  const scaleTiles = 2 ** Math.round(Math.log2(100 / scale));
  return (
    <main className="game-map">
      <header className="map-header">
        <div className="map-title"><span className="title-index">PZ / 67</span><div><h1>Project Zomboid Mod #67</h1><p>MAPA DEL MUNDO <span> / </span> VISTA 2.5D</p></div></div>
      </header>
      <div className="map-workspace">
        <aside className={`map-sidebar ${sidebar ? '' : 'sidebar-closed'}`} aria-label="Panel del mapa">
          <div className="sidebar-section sidebar-intro"><span className="eyebrow">EXPLORADOR</span><h2>El mundo, a tu alcance.</h2><p>Explora el territorio en vista isométrica.</p></div>
          <section className="sidebar-section"><h2 className="section-title">Buscar calle</h2><form onSubmit={findStreet}><div className="coordinate-fields" style={{ gridTemplateColumns: '1fr' }}><label><input aria-label="Nombre de calle o avenida" list="street-names" value={query} onChange={e => setQuery(e.target.value)} placeholder="Calle o avenida" /></label></div><datalist id="street-names">{names.map(name => <option key={name} value={name} />)}</datalist><button className="go-button" disabled={!map || !streets.length} type="submit">Buscar</button>{searchInfo && <p role="status">{searchInfo}</p>}</form></section>
          <section className="sidebar-section"><h2 className="section-title"><Crosshair size={16} /> Ir a coordenadas</h2><form onSubmit={go}><div className="coordinate-fields"><label>X<input aria-label="Coordenada X" inputMode="decimal" type="number" step="any" value={targetX} onChange={e => setTargetX(e.target.value)} placeholder="0" /></label><label>Y<input aria-label="Coordenada Y" inputMode="decimal" type="number" step="any" value={targetY} onChange={e => setTargetY(e.target.value)} placeholder="0" /></label></div><button className="go-button" disabled={!map} type="submit">Ir a ubicación <ArrowUpRight size={16} /></button>{coordinateError && <p className="coordinate-error" role="alert">{coordinateError}</p>}</form></section>
          <section className="sidebar-section legend"><h2 className="section-title">LEYENDA DEL MAPA</h2><div><i className="legend-forest" />Bosques y naturaleza</div><div><i className="legend-water" />Agua y ríos</div><div><i className="legend-road" />Carreteras y senderos</div><div><i className="legend-rail" />Ferrocarril</div><h3 className="section-title">EDIFICIOS</h3>{BUILDING_LEGEND.map(([kind, label]) => <div key={kind}><i style={{ background: ROOFS[kind] }} />{label}</div>)}</section>
        </aside>
        <div className="map-stage">
          <div className="map-surface" ref={surface} tabIndex={0} role="region" aria-label="Mapa interactivo" data-testid="map-surface"><canvas ref={canvas} aria-label="Mapa vectorial del mundo" /></div>
          <button className="panel-toggle map-tool" aria-label={sidebar ? 'Ocultar panel' : 'Mostrar panel'} onClick={() => setSidebar(!sidebar)}>{sidebar ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}</button>
          <div className="map-tools"><button className="map-tool" aria-label="Acercar" disabled={!map} onClick={() => controls.current?.zoom(0.5)}><Plus size={21} /></button><button className="map-tool" aria-label="Alejar" disabled={!map} onClick={() => controls.current?.zoom(-0.5)}><Minus size={21} /></button><button className="map-tool fit-tool" aria-label="Ver todo el mapa" disabled={!map} onClick={() => controls.current?.fit()}><Maximize2 size={18} /></button></div>
          <div className="map-scale"><span style={{ width: Math.min(180, scaleTiles * scale) }} />{scaleTiles.toLocaleString('es')} tiles</div>
          {!map && <div className="map-loading" role="status">{error ? <><h2>No se pudo cargar el mapa</h2><p>{error}</p><button onClick={() => setRetry(retry + 1)}>Reintentar</button></> : <><span className="loading-ring" /><h2>Cargando el mundo…</h2><p>Leyendo el mapa vectorial</p></>}</div>}
          <div className="map-hint">Arrastra para explorar <span>·</span> Desplaza o pellizca para acercar</div>
        </div>
      </div>
      <footer className="map-footer"><div><Crosshair size={13} /><span data-testid="cursor-coordinates">X {cursor?.x ?? Math.round(view.x)} <span>/</span> Y {cursor?.y ?? Math.round(view.y)}</span></div><span className="footer-center">18688 × 14592 tiles <span>·</span> Vista 2.5D · alturas aproximadas</span><span data-testid="map-zoom">Zoom {view.zoom.toFixed(2)}×</span></footer>
    </main>
  );
}
