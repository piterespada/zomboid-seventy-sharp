import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Crosshair, Minus, Plus, Users, Compass, PanelLeftClose, PanelLeftOpen, Radio, ArrowUpRight, Maximize2 } from 'lucide-react';
import { parseWorldMap, parseViewHash, viewHash, zoomAt, WORLD_WIDTH, WORLD_HEIGHT, type MapView, type WorldMap } from '@/lib/world-map';
import { createMapRenderer } from '@/lib/map-renderer';
import { snapshotQuery } from '@/lib/positions-query';
import { onlinePlayers, type Player } from '@/lib/positions';

type MapControl = { go: (x: number, y: number) => void; zoom: (delta: number) => void; fit: () => void };
export function GameMap() {
  const canvas = useRef<HTMLCanvasElement>(null), surface = useRef<HTMLDivElement>(null), controls = useRef<MapControl | null>(null);
  const [map, setMap] = useState<WorldMap | null>(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [view, setView] = useState<MapView>({ x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: -4 });
  const [size, setSize] = useState({ width: 0, height: 0 }), [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [sidebar, setSidebar] = useState(true), [follow, setFollow] = useState<string | null>(null);
  const [now, setNow] = useState(0), [targetX, setTargetX] = useState(''), [targetY, setTargetY] = useState(''), [coordinateError, setCoordinateError] = useState('');
  const snapshot = useQuery(snapshotQuery);
  const players = snapshot.data ? onlinePlayers(snapshot.data, now) : [];
  const onManual = useCallback(() => setFollow(null), []);

  useEffect(() => {
    const controller = new AbortController(); setError(''); setMap(null);
    fetch('/worldmap.bin', { signal: controller.signal }).then(response => { if (!response.ok) throw new Error('No se pudo descargar el mapa.'); return response.arrayBuffer(); }).then(buffer => { if (!controller.signal.aborted) setMap(parseWorldMap(buffer)); }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'No se pudo cargar el mapa.'); });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => { setNow(Date.now()); const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  useEffect(() => {
    const el = surface.current, drawing = canvas.current; if (!map || !el || !drawing) return;
    const render = createMapRenderer(drawing, map);
    let current = parseViewHash(window.location.hash) ?? { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: -4 };
    let width = el.clientWidth, height = el.clientHeight, frame = 0, hashTimer = 0;
    const updateHash = () => { window.clearTimeout(hashTimer); hashTimer = window.setTimeout(() => window.history.replaceState(window.history.state, '', viewHash(current)), 150); };
    const draw = () => { frame = 0; render(current, width, height); setView({ ...current }); setSize({ width, height }); updateHash(); };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(draw); };
    const fit = () => { current = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: Math.max(-6, Math.min(5, Math.log2(Math.min(width / WORLD_WIDTH, height / WORLD_HEIGHT) * 0.94))) }; schedule(); };
    if (!parseViewHash(window.location.hash)) fit(); else schedule();
    controls.current = {
      go: (x, y) => { current = { ...current, x, y }; schedule(); },
      zoom: delta => { current = zoomAt(current, current.zoom + delta, width / 2, height / 2, width, height); schedule(); },
      fit,
    };
    const resize = new ResizeObserver(() => { width = el.clientWidth; height = el.clientHeight; schedule(); }); resize.observe(el);
    const wheel = (event: WheelEvent) => { event.preventDefault(); onManual(); const rect = el.getBoundingClientRect(); const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1); current = zoomAt(current, current.zoom - delta * 0.0015 / Math.LN2, event.clientX - rect.left, event.clientY - rect.top, width, height); schedule(); };
    type Point = { x: number; y: number };
    const pointers = new Map<number, Point>();
    const point = (event: PointerEvent): Point => { const rect = el.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top }; };
    const down = (event: PointerEvent) => { if (event.button !== 0) return; onManual(); el.setPointerCapture(event.pointerId); pointers.set(event.pointerId, point(event)); el.classList.add('is-dragging'); };
    const move = (event: PointerEvent) => {
      const next = point(event), scale = 2 ** current.zoom;
      setCursor({ x: Math.floor(current.x + (next.x - width / 2) / scale), y: Math.floor(current.y + (next.y - height / 2) / scale) });
      const previous = pointers.get(event.pointerId); if (!previous) return;
      const before = [...pointers.values()]; pointers.set(event.pointerId, next); const after = [...pointers.values()];
      if (before.length >= 2 && before[0] && before[1] && after[0] && after[1]) {
        const oldMid = { x: (before[0].x + before[1].x) / 2, y: (before[0].y + before[1].y) / 2 }, newMid = { x: (after[0].x + after[1].x) / 2, y: (after[0].y + after[1].y) / 2 };
        const distance = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y), newDistance = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
        if (distance > 0 && newDistance > 0) current = zoomAt(current, current.zoom + Math.log2(newDistance / distance), oldMid.x, oldMid.y, width, height);
        current = { ...current, x: current.x - (newMid.x - oldMid.x) / 2 ** current.zoom, y: current.y - (newMid.y - oldMid.y) / 2 ** current.zoom };
      } else current = { ...current, x: current.x - (next.x - previous.x) / scale, y: current.y - (next.y - previous.y) / scale };
      schedule();
    };
    const up = (event: PointerEvent) => { pointers.delete(event.pointerId); if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId); if (!pointers.size) el.classList.remove('is-dragging'); };
    const hashChange = () => { const restored = parseViewHash(window.location.hash); if (restored) { onManual(); current = restored; schedule(); } };
    const keyDown = (event: KeyboardEvent) => { const step = 80 / 2 ** current.zoom; if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) { event.preventDefault(); onManual(); current = { ...current, x: current.x + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0), y: current.y + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0) }; schedule(); } else if (event.key === '+' || event.key === '-') { event.preventDefault(); controls.current?.zoom(event.key === '+' ? 0.5 : -0.5); } };
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('keydown', keyDown); window.addEventListener('hashchange', hashChange);
    return () => { resize.disconnect(); window.cancelAnimationFrame(frame); window.clearTimeout(hashTimer); controls.current = null; el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('keydown', keyDown); window.removeEventListener('hashchange', hashChange); };
  }, [map, onManual]);
  const selected = players.find(player => player.name === follow);
  useEffect(() => { if (selected) controls.current?.go(selected.x, selected.y); }, [selected?.x, selected?.y, follow, map]);
  useEffect(() => { if (follow && snapshot.data && now && !players.some(player => player.name === follow)) setFollow(null); }, [follow, snapshot.data, now, players]);
  const followPlayer = (player: Player) => { setFollow(player.name); controls.current?.go(player.x, player.y); };
  const go = (event: FormEvent) => { event.preventDefault(); const x = Number(targetX), y = Number(targetY); if (!targetX.trim() || !targetY.trim() || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > WORLD_WIDTH || y > WORLD_HEIGHT) { setCoordinateError(`Usa X entre 0 y ${WORLD_WIDTH}, Y entre 0 y ${WORLD_HEIGHT}.`); return; } setCoordinateError(''); setFollow(null); controls.current?.go(x, y); };
  const scale = 2 ** view.zoom;
  const scaleTiles = 2 ** Math.round(Math.log2(100 / scale));
  return (
    <main className="game-map">
      <header className="map-header">
        <div className="map-title"><span className="title-index">PZ / 67</span><div><h1>Project Zomboid Mod #67</h1><p>MAPA DEL MUNDO <span> / </span> VISTA EN DIRECTO</p></div></div>
        <div className="header-live"><span className={`live-dot ${snapshot.isError ? 'disconnected' : ''}`} />{snapshot.isError ? 'Sin conexión' : 'En directo'}<span className="live-count">{players.length} en línea</span></div>
      </header>
      <div className="map-workspace">
        <aside className={`map-sidebar ${sidebar ? '' : 'sidebar-closed'}`} aria-label="Panel del mapa">
          <div className="sidebar-section sidebar-intro"><span className="eyebrow">EXPLORADOR</span><h2>El mundo, a tu alcance.</h2><p>Explora el territorio y encuentra a los supervivientes.</p></div>
          <section className="sidebar-section"><h2 className="section-title"><Crosshair size={16} /> Ir a coordenadas</h2><form onSubmit={go}><div className="coordinate-fields"><label>X<input aria-label="Coordenada X" inputMode="decimal" type="number" step="any" value={targetX} onChange={e => setTargetX(e.target.value)} placeholder="0" /></label><label>Y<input aria-label="Coordenada Y" inputMode="decimal" type="number" step="any" value={targetY} onChange={e => setTargetY(e.target.value)} placeholder="0" /></label></div><button className="go-button" disabled={!map} type="submit">Ir a ubicación <ArrowUpRight size={16} /></button>{coordinateError && <p className="coordinate-error" role="alert">{coordinateError}</p>}</form></section>
          <section className="sidebar-section player-section"><div className="section-title"><Users size={16} /><h2>Jugadores conectados</h2><span className="player-count">{players.length}</span></div>{players.length ? <ul className="player-list">{players.map((player, index) => <li key={`${player.name}-${index}`}><button className={follow === player.name ? 'player-selected' : ''} onClick={() => followPlayer(player)}><span className="player-avatar">{player.name.slice(0, 1).toUpperCase()}</span><span className="player-info"><strong>{player.name}</strong><span>{Math.round(player.x)}, {Math.round(player.y)} · Piso {player.z}</span></span><Crosshair size={15} /></button></li>)}</ul> : <div className="empty-players"><Users size={27} strokeWidth={1.2} /><p>sin jugadores conectados</p><span>Las posiciones se actualizan cada 3 s.</span></div>}{snapshot.isError && <p className="connection-error" role="status">No se pudo consultar el servidor. Reintentando…</p>}{follow && <button className="stop-follow" onClick={() => setFollow(null)}>Dejar de seguir</button>}</section>
          <section className="sidebar-section legend"><h2 className="section-title">LEYENDA DEL MAPA</h2><div><i className="legend-forest" />Bosques y naturaleza</div><div><i className="legend-water" />Agua y ríos</div><div><i className="legend-road" />Carreteras y senderos</div><div><i className="legend-rail" />Ferrocarril</div><div><i className="legend-building" />Edificios</div></section>
          <div className="sidebar-bottom"><Radio size={14} /><span>Sincronización automática<span>Fuera de línea después de 15 s.</span></span></div>
        </aside>
        <div className="map-stage">
          <div className="map-surface" ref={surface} tabIndex={0} role="region" aria-label="Mapa interactivo" data-testid="map-surface"><canvas ref={canvas} aria-label="Mapa vectorial del mundo" />{players.map((player, index) => { const x = size.width / 2 + (player.x - view.x) * scale, y = size.height / 2 + (player.y - view.y) * scale; return x >= -80 && y >= -50 && x <= size.width + 80 && y <= size.height + 50 ? <button key={`${player.name}-${index}`} className={`map-marker ${follow === player.name ? 'marker-selected' : ''}`} style={{ left: x, top: y }} aria-label={`Seguir a ${player.name}, piso ${player.z}`} onPointerDown={e => e.stopPropagation()} onClick={() => followPlayer(player)}><span className="marker-label">{player.name}<small>Piso {player.z}</small></span><span className="marker-pin" /></button> : null; })}</div>
          <button className="panel-toggle map-tool" aria-label={sidebar ? 'Ocultar panel' : 'Mostrar panel'} onClick={() => setSidebar(!sidebar)}>{sidebar ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}</button>
          <div className="map-top-label"><span className="live-dot" />{follow ? `Siguiendo a ${follow}` : 'Territorio de Knox'}</div>
          <div className="map-tools"><button className="map-tool" aria-label="Acercar" disabled={!map} onClick={() => controls.current?.zoom(0.5)}><Plus size={21} /></button><button className="map-tool" aria-label="Alejar" disabled={!map} onClick={() => controls.current?.zoom(-0.5)}><Minus size={21} /></button><button className="map-tool fit-tool" aria-label="Ver todo el mapa" disabled={!map} onClick={() => { setFollow(null); controls.current?.fit(); }}><Maximize2 size={18} /></button></div>
          <div className="map-compass"><Compass size={30} strokeWidth={1} /><span>N</span></div>
          <div className="map-scale"><span style={{ width: Math.min(180, scaleTiles * scale) }} />{scaleTiles.toLocaleString('es')} tiles</div>
          {!map && <div className="map-loading" role="status">{error ? <><h2>No se pudo cargar el mapa</h2><p>{error}</p><button onClick={() => setRetry(retry + 1)}>Reintentar</button></> : <><span className="loading-ring" /><h2>Cargando el mundo…</h2><p>Leyendo el mapa vectorial</p></>}</div>}
          <div className="map-hint">Arrastra para explorar <span>·</span> Desplaza o pellizca para acercar</div>
        </div>
      </div>
      <footer className="map-footer"><div><Crosshair size={13} /><span data-testid="cursor-coordinates">X {cursor?.x ?? Math.round(view.x)} <span>/</span> Y {cursor?.y ?? Math.round(view.y)}</span></div><span className="footer-center">18688 × 14592 tiles <span>·</span> Vista superior</span><span data-testid="map-zoom">Zoom {view.zoom.toFixed(2)}×</span></footer>
    </main>
  );
}
