import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Crosshair, Minus, Plus, PanelLeftClose, PanelLeftOpen, ArrowUpRight, Maximize2 } from 'lucide-react';
import { parseWorldMap, parseViewHash, viewHash, WORLD_WIDTH, WORLD_HEIGHT, type MapView, type WorldMap } from '@/lib/world-map';
import { createMapRenderer, ROOFS, MAP_COLORS } from '@/lib/map-renderer';
import { drawStreetHighlight, drawStreetLabels, findStreets, streetAt, type Street } from '@/lib/streets';
import { isoZoomAt, panBy, screenToWorld, projectionFor, fitZoom, type MapMode } from '@/lib/iso';
import { createTextureRenderer, textureSource, type TextureStatus } from '@/lib/texture-map';
import { drawLandmarkLabels, LANDMARKS, MAP_CREDITS, findLandmarks, type Landmark } from '@/lib/landmarks';

// Zona de San Pedro Sula con más edificios.
const BUILDING_LEGEND = [['Residential', 'Viviendas'], ['RetailAndCommercial', 'Comercios'], ['RestaurantsAndEntertainment', 'Restaurantes y entretenimiento'], ['CommunityServices', 'Servicios comunitarios'], ['Medical', 'Salud y hospitales'], ['Industrial', 'Industrias'], ['yes', 'Sin clasificar']] as const;
const START: MapView = { x: 9100, y: 7400, zoom: -0.5 };

const MODE_LABELS: Record<MapMode,string> = { textured:'Texturas', symbolic:'Plano isométrico', topdown:'2D' };

type MapControl = { redraw: () => void; go: (x: number, y: number) => void; zoom: (delta: number) => void; fit: () => void };
export function GameMap() {
  const canvas = useRef<HTMLCanvasElement>(null), surface = useRef<HTMLDivElement>(null), controls = useRef<MapControl | null>(null);
  const [map, setMap] = useState<WorldMap | null>(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [view, setView] = useState<MapView>(START);
  const [mode, setMode] = useState<MapMode>('symbolic'), modeRef = useRef<MapMode>('symbolic');
  const [textureStatus,setTextureStatus] = useState<TextureStatus>('Cargando texturas…');
  const switchMode = (next:MapMode)=>{modeRef.current=next;setMode(next);controls.current?.redraw();};
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [sidebar, setSidebar] = useState(true);
  const [targetX, setTargetX] = useState(''), [targetY, setTargetY] = useState(''), [coordinateError, setCoordinateError] = useState('');

  const [streets, setStreets] = useState<Street[]>([]);
  const [query, setQuery] = useState(''), [searchInfo, setSearchInfo] = useState('');
  const search = useRef({ query: '', index: -1 });
  const selected = useRef<number[][] | null>(null);
  const [showLandmarks, setShowLandmarks] = useState(true), showLandmarksRef = useRef(true);
  const [landmarkQuery, setLandmarkQuery] = useState(''), [landmarkInfo, setLandmarkInfo] = useState('');
  const selectedLandmark = useRef<Landmark | null>(null);
  const landmarkSearch = useRef({ query: '', index: -1 });
  const toggleLandmarks = (visible: boolean) => {
    showLandmarksRef.current = visible; setShowLandmarks(visible); controls.current?.redraw();
  };
  const findLandmark = (event: FormEvent) => {
    event.preventDefault();
    const results = findLandmarks(landmarkQuery);
    if (!results.length) {
      selectedLandmark.current = null; setLandmarkInfo('No hay puntos de referencia con ese nombre.');
      controls.current?.redraw(); return;
    }
    const index = landmarkSearch.current.query === landmarkQuery ? (landmarkSearch.current.index + 1) % results.length : 0;
    landmarkSearch.current = { query: landmarkQuery, index };
    const found = results[index]!;
    selectedLandmark.current = found; selected.current = null; setSearchInfo('');
    setLandmarkInfo(`${found.name} (${index + 1} de ${results.length})`);
    toggleLandmarks(true); controls.current?.go(found.x, found.y);
  };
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
    const projection = () => projectionFor(modeRef.current);
    const updateHash = () => { window.clearTimeout(hashTimer); hashTimer = window.setTimeout(() => window.history.replaceState(window.history.state, '', viewHash(current)), 150); };
    const draw = () => { frame = 0; if(width<=0||height<=0)return; const p=projection(); const pending = render(current, width, height, p); if(modeRef.current==='textured')setTextureStatus(textures.draw(current,width,height));else textures.suspend(); if (selected.current) drawStreetHighlight(drawing, selected.current, current, width, height,p); const reserved=showLandmarksRef.current?drawLandmarkLabels(drawing,current,width,height,p,selectedLandmark.current):[]; drawStreetLabels(drawing, streets, current, width, height,p,reserved); setView({ ...current }); updateHash(); if (pending) schedule(); };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(draw); };
    const textures=createTextureRenderer(drawing,textureSource(window.location.hostname,import.meta.env['VITE_MAP_TEXTURES_URL']),schedule);
    const fit = () => { current = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: Math.max(-6, fitZoom(width,height,WORLD_WIDTH,WORLD_HEIGHT,projection())) }; schedule(); };
    schedule();
    controls.current = {
      redraw:schedule,
      go: (x, y) => { current = { ...current, x, y, zoom: Math.max(current.zoom, -0.5) }; schedule(); },
      zoom: delta => { current = isoZoomAt(current, Math.min(4, current.zoom + delta), width / 2, height / 2, width, height, projection()); schedule(); },
      fit,
    };
    const resize = new ResizeObserver(() => { width = el.clientWidth; height = el.clientHeight; schedule(); }); resize.observe(el);
    const wheel = (event: WheelEvent) => { event.preventDefault(); const rect = el.getBoundingClientRect(); const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1); current = isoZoomAt(current, Math.min(4, current.zoom - delta * 0.0015 / Math.LN2), event.clientX - rect.left, event.clientY - rect.top, width, height, projection()); schedule(); };
    type Point = { x: number; y: number };
    const pointers = new Map<number, Point>();
    const point = (event: PointerEvent): Point => { const rect = el.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top }; };
    let press: Point | null = null;
    const down = (event: PointerEvent) => { if (event.button !== 0) return; press = pointers.size ? null : point(event); el.setPointerCapture(event.pointerId); pointers.set(event.pointerId, point(event)); el.classList.add('is-dragging'); };
    const move = (event: PointerEvent) => {
      const next = point(event), world = screenToWorld(current, next.x, next.y, width, height, projection());
      setCursor({ x: Math.floor(world.x), y: Math.floor(world.y) });
      const previous = pointers.get(event.pointerId); if (!previous) return;
      const before = [...pointers.values()]; pointers.set(event.pointerId, next); const after = [...pointers.values()];
      if (before.length >= 2 && before[0] && before[1] && after[0] && after[1]) {
        const oldMid = { x: (before[0].x + before[1].x) / 2, y: (before[0].y + before[1].y) / 2 }, newMid = { x: (after[0].x + after[1].x) / 2, y: (after[0].y + after[1].y) / 2 };
        const distance = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y), newDistance = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
        if (distance > 0 && newDistance > 0) current = isoZoomAt(current, Math.min(4, current.zoom + Math.log2(newDistance / distance)), oldMid.x, oldMid.y, width, height, projection());
        current = panBy(current, newMid.x - oldMid.x, newMid.y - oldMid.y, projection());
      } else current = panBy(current, next.x - previous.x, next.y - previous.y, projection());
      schedule();
    };
    const up = (event: PointerEvent) => {
      // Un toque sin arrastrar selecciona la calle (o quita la selección).
      const end = point(event);
      if (event.type === 'pointerup' && press && Math.hypot(end.x - press.x, end.y - press.y) < 6) {
        const world = screenToWorld(current, end.x, end.y, width, height, projection());
        const match = streetAt(streets, world.x, world.y, 12 / 2 ** current.zoom);
        selected.current = match?.parts ?? null;
        selectedLandmark.current = null; setLandmarkInfo(''); landmarkSearch.current = { query: '', index: -1 };
        setSearchInfo(match?.name ?? '');
        schedule();
      }
      press = null;
      pointers.delete(event.pointerId); if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId); if (!pointers.size) el.classList.remove('is-dragging'); };
    const hashChange = () => { const restored = parseViewHash(window.location.hash); if (restored) { current = restored; schedule(); } };
    const keyDown = (event: KeyboardEvent) => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) { event.preventDefault(); current = panBy(current, event.key === 'ArrowLeft' ? 80 : event.key === 'ArrowRight' ? -80 : 0, event.key === 'ArrowUp' ? 80 : event.key === 'ArrowDown' ? -80 : 0, projection()); schedule(); } else if (event.key === '+' || event.key === '-') { event.preventDefault(); controls.current?.zoom(event.key === '+' ? 0.5 : -0.5); } };
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('keydown', keyDown); window.addEventListener('hashchange', hashChange);
    return () => { textures.dispose(); resize.disconnect(); window.cancelAnimationFrame(frame); window.clearTimeout(hashTimer); controls.current = null; el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('keydown', keyDown); window.removeEventListener('hashchange', hashChange); };
  }, [map, streets]);
  const findStreet = (event: FormEvent) => {
    event.preventDefault();
    const results = findStreets(streets, query);
    if (!results.length) { selected.current = null; setSearchInfo('No hay calles con ese nombre.'); controls.current?.zoom(0); return; }
    // Buscar de nuevo el mismo nombre salta a la siguiente coincidencia.
    const index = search.current.query === query ? (search.current.index + 1) % results.length : 0;
    search.current = { query, index };
    const found = results[index]!;
    selected.current = found.parts; selectedLandmark.current = null; setLandmarkInfo(''); landmarkSearch.current = { query: '', index: -1 };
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
        <div className="map-title"><span className="title-index">PZ / 67</span><div><h1>Project Zomboid Mod #67</h1><p>MAPA DEL MUNDO <span> / </span> {MODE_LABELS[mode].toUpperCase()}</p></div></div>
      </header>
      <div className="map-workspace">
        <aside className={`map-sidebar ${sidebar ? '' : 'sidebar-closed'}`} aria-label="Panel del mapa">
          <div className="sidebar-section sidebar-intro"><span className="eyebrow">EXPLORADOR</span><h2>El mundo, a tu alcance.</h2><p>Explora el mapa completo del mundo.</p><p style={{fontSize:11,lineHeight:1.45,marginTop:12}}>Thanks to The Indie Stone for creating <a href="https://projectzomboid.com/" target="_blank" rel="noreferrer" style={{textDecoration:'underline'}}>Project Zomboid</a>, which made this possible. This is an unofficial fan production for non-commercial purposes made under the <a href="https://projectzomboid.com/blog/support/terms-conditions/" target="_blank" rel="noreferrer" style={{textDecoration:'underline'}}>Indie Stone Terms</a>.</p></div>
          <section className="sidebar-section"><h2 className="section-title">Vista del mapa</h2><div role="group" aria-label="Modo de visualización" style={{display:'grid',gap:6}}>{(Object.keys(MODE_LABELS) as MapMode[]).map(kind=><button type="button" key={kind} className="go-button" aria-pressed={mode===kind} onClick={()=>switchMode(kind)} style={{margin:0,opacity:mode===kind?1:0.65,outline:mode===kind?'2px solid currentColor':undefined}}>{MODE_LABELS[kind]}</button>)}</div>{mode==='textured'&&<p role="status">{textureStatus}</p>}</section>
          <section className="sidebar-section"><h2 className="section-title">Buscar calle</h2><form onSubmit={findStreet}><div className="coordinate-fields" style={{ gridTemplateColumns: '1fr' }}><label><input aria-label="Nombre de calle o avenida" list="street-names" value={query} onChange={e => setQuery(e.target.value)} placeholder="Calle o avenida" /></label></div><datalist id="street-names">{names.map(name => <option key={name} value={name} />)}</datalist><button className="go-button" disabled={!map || !streets.length} type="submit">Buscar</button>{searchInfo && <p role="status">{searchInfo}</p>}</form></section>
          <section className="sidebar-section">
            <h2 className="section-title">Puntos de referencia</h2>
            <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12,marginBottom:12}}><input type="checkbox" checked={showLandmarks} onChange={e=>toggleLandmarks(e.target.checked)} style={{accentColor:'var(--map-green)'}} /> Mostrar nombres</label>
            <form onSubmit={findLandmark}><div className="coordinate-fields" style={{gridTemplateColumns:'1fr'}}><label><input aria-label="Nombre del punto de referencia" list="landmark-names" value={landmarkQuery} onChange={e=>setLandmarkQuery(e.target.value)} placeholder="Edificio, parque, colonia…" /></label></div>
              <datalist id="landmark-names">{[...new Set(LANDMARKS.map(p=>p.name))].sort((a,b)=>a.localeCompare(b,'es')).map(name=><option key={name} value={name} />)}</datalist>
              <button className="go-button" disabled={!map} type="submit">Buscar lugar</button>{landmarkInfo&&<p role="status">{landmarkInfo}</p>}
            </form>
          </section>
          <section className="sidebar-section"><h2 className="section-title"><Crosshair size={16} /> Ir a coordenadas</h2><form onSubmit={go}><div className="coordinate-fields"><label>X<input aria-label="Coordenada X" inputMode="decimal" type="number" step="any" value={targetX} onChange={e => setTargetX(e.target.value)} placeholder="0" /></label><label>Y<input aria-label="Coordenada Y" inputMode="decimal" type="number" step="any" value={targetY} onChange={e => setTargetY(e.target.value)} placeholder="0" /></label></div><button className="go-button" disabled={!map} type="submit">Ir a ubicación <ArrowUpRight size={16} /></button>{coordinateError && <p className="coordinate-error" role="alert">{coordinateError}</p>}</form></section>
          <section className="sidebar-section legend"><h2 className="section-title">LEYENDA DEL MAPA</h2><div><i style={{background:MAP_COLORS.forest}} />Bosques y naturaleza</div><div><i style={{background:MAP_COLORS.water}} />Agua y ríos</div><div><i style={{background:MAP_COLORS.road}} />Carreteras y senderos</div><div><i style={{background:MAP_COLORS.rail}} />Ferrocarril</div><h3 className="section-title">EDIFICIOS</h3>{BUILDING_LEGEND.map(([kind, label]) => <div key={kind}><i style={{ background: ROOFS[kind] }} />{label}</div>)}</section>
          <section className="sidebar-section" style={{fontSize:10,lineHeight:1.5}} aria-label="Créditos del mapa"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" style={{textDecoration:'underline'}}>{MAP_CREDITS[0]}</a>{MAP_CREDITS.slice(1).map(credit=><div key={credit}>{credit}</div>)}</section>
        </aside>
        <div className="map-stage">
          <div className="map-surface" ref={surface} tabIndex={0} role="region" aria-label="Mapa interactivo" data-testid="map-surface"><canvas ref={canvas} aria-label={`Mapa del mundo · ${MODE_LABELS[mode]}`} /></div>
          <button className="panel-toggle map-tool" aria-label={sidebar ? 'Ocultar panel' : 'Mostrar panel'} onClick={() => setSidebar(!sidebar)}>{sidebar ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}</button>
          <div className="map-tools"><button className="map-tool" aria-label="Acercar" disabled={!map} onClick={() => controls.current?.zoom(0.5)}><Plus size={21} /></button><button className="map-tool" aria-label="Alejar" disabled={!map} onClick={() => controls.current?.zoom(-0.5)}><Minus size={21} /></button><button className="map-tool fit-tool" aria-label="Ver todo el mapa" disabled={!map} onClick={() => controls.current?.fit()}><Maximize2 size={18} /></button></div>
          <div className="map-scale"><span style={{ width: Math.min(180, scaleTiles * scale) }} />{scaleTiles.toLocaleString('es')} tiles</div>
          {!map && <div className="map-loading" role="status">{error ? <><h2>No se pudo cargar el mapa</h2><p>{error}</p><button onClick={() => setRetry(retry + 1)}>Reintentar</button></> : <><span className="loading-ring" /><h2>Cargando el mundo…</h2><p>Leyendo el mapa vectorial</p></>}</div>}
          <div className="map-hint">{mode==='textured'?textureStatus:MODE_LABELS[mode]} <span>·</span> Arrastra o pellizca para explorar</div>
        </div>
      </div>
      <footer className="map-footer"><div><Crosshair size={13} /><span data-testid="cursor-coordinates">X {cursor?.x ?? Math.round(view.x)} <span>/</span> Y {cursor?.y ?? Math.round(view.y)}</span></div><span className="footer-center">18688 × 14592 tiles <span>·</span> {MODE_LABELS[mode]}</span><span data-testid="map-zoom">Zoom {view.zoom.toFixed(2)}×</span></footer>
    </main>
  );
}
