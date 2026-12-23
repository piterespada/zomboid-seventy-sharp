import { project } from "./iso";
import type { MapView } from "./world-map";

export type TextureCell = { x: number; y: number; left: number; top: number; width: number; height: number };
export type TextureManifest = { version: 1; cellSize: 256; levels: number[]; cells: TextureCell[]; complete: boolean; missingTiles?: number };
type Entry = { image: HTMLImageElement; pixels: number; used: number };
const PUBLIC_TEXTURE_URL = "https://zomboid-seventy-sharp-textures.piterespada.workers.dev";
/** Keep the local generator usable while public and preview deployments use the static CDN. */
export function textureSource(hostname: string, override?: string): string {
  if (override?.trim()) return override.trim().replace(/\/+$/, "");
  return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname)
    ? "/textures"
    : PUBLIC_TEXTURE_URL;
}
const MAX_PIXELS = 48_000_000;
const MAX_REQUESTS = 4;
const isPositive = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
export function parseTextureManifest(value: unknown): TextureManifest {
  if (!value || typeof value !== "object") throw new Error("Manifiesto inválido");
  const m = value as Partial<TextureManifest>;
  if (m.version !== 1 || m.cellSize !== 256 || !Array.isArray(m.levels) || !m.levels.length || m.levels.length > 5 ||
      !m.levels.every(n => isPositive(n) && n <= 32 && Number.isInteger(n)) || !Array.isArray(m.cells) ||
      m.cells.length > 100000 || !m.cells.every(c => c && Number.isInteger(c.x) && Number.isInteger(c.y) &&
        [c.left,c.top].every(Number.isFinite) && isPositive(c.width) && isPositive(c.height) &&
        c.width <= 2048 && c.height <= 2048) || typeof m.complete !== "boolean") throw new Error("Manifiesto inválido");
  return { version: 1, cellSize: 256, levels: [...new Set(m.levels)].sort((a,b)=>a-b), cells: m.cells, complete: m.complete, ...(typeof m.missingTiles === "number" ? {missingTiles:m.missingTiles} : {}) };
}
export function textureBounds(cell: TextureCell) {
  const origin = project(cell.x * 256, cell.y * 256);
  return { x: origin.x + cell.left, y: origin.y + cell.top, width: cell.width, height: cell.height };
}
export function textureLevel(levels: number[], scale: number, dpr: number, count: number) {
  // At wide views, prefer the small images to bound decoded memory.
  const desired = count > 12 ? 2 : scale * dpr;
  return levels.find(n=>n >= desired) ?? levels[levels.length-1]!;
}
export type TextureStatus = "Cargando texturas…" | "Texturas sin instalar · simbología disponible" | "Acércate para ver texturas" | "Cargando celdas visibles…" | "Texturas originales" | "Cobertura parcial · simbología donde faltan texturas";
export function createTextureRenderer(canvas: HTMLCanvasElement, url: string, invalidate: () => void) {
  const root = url.replace(/\/+$/, "");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas no disponible");
  let manifest: TextureManifest | undefined, state: "idle"|"loading"|"ready"|"missing" = "idle";
  const abort = new AbortController(), cache = new Map<string,Entry>(), failed = new Set<string>(), loading = new Map<string,HTMLImageElement>();
  let pixels = 0, clock = 0, disposed = false, active = false;
  const load = () => {
    if (state !== "idle") return;
    state = "loading";
    fetch(root + "/manifest.json", {signal:abort.signal}).then(r=>{
      if (!r.ok) throw new Error("Manifiesto no disponible"); return r.json();
    }).then(raw=>{if(disposed)return;manifest=parseTextureManifest(raw);state="ready";if(active)invalidate();})
      .catch(()=>{if(disposed)return;state="missing";if(active)invalidate();});
  };
  const evict = (wanted: Set<string>) => {
    if (pixels <= MAX_PIXELS) return;
    for(const [key,entry] of [...cache].sort((a,b)=>a[1].used-b[1].used)) {
      if (pixels <= MAX_PIXELS) break;
      if(wanted.has(key))continue;
      cache.delete(key);pixels-=entry.pixels;
    }
  };
  let wanted = new Set<string>();
  const request = (key: string, cell: TextureCell, level: number) => {
    if (cache.has(key)||loading.has(key)||failed.has(key)||loading.size>=MAX_REQUESTS) return;
    const image = new Image();image.decoding="async";loading.set(key,image);
    image.onload=()=>{
      loading.delete(key);if(disposed)return;
      const n=image.naturalWidth*image.naturalHeight;
      if(n<=0||n>MAX_PIXELS){failed.add(key);} else {cache.set(key,{image,pixels:n,used:++clock});pixels+=n;evict(wanted);}
      if(active)invalidate();
    };
    image.onerror=()=>{loading.delete(key);if(!disposed){failed.add(key);if(active)invalidate();}};
    image.src=`${root}/${level}/${cell.x}_${cell.y}.webp`;
  };
  return {
    suspend(){active=false;wanted.clear();evict(wanted);},
    dispose(){disposed=true;active=false;abort.abort();for(const img of loading.values()){img.onload=null;img.onerror=null;img.src="";}loading.clear();cache.clear();failed.clear();},
    draw(view: MapView,width: number,height:number):TextureStatus {
      active=true;load();
      if(state==="missing")return "Texturas sin instalar · simbología disponible";
      if(!manifest)return "Cargando texturas…";
      if(view.zoom < -0.75){wanted.clear();evict(wanted);return "Acércate para ver texturas";}
      const scale=2**view.zoom, dpr=canvas.width/Math.max(1,width), center=project(view.x,view.y);
      const left=center.x-width/(scale*2),top=center.y-height/(scale*2),right=left+width/scale,bottom=top+height/scale;
      const cells=manifest.cells.map(c=>({c,b:textureBounds(c)})).filter(({b})=>b.x<right&&b.x+b.width>left&&b.y<bottom&&b.y+b.height>top);
      if(cells.length>64){wanted.clear();evict(wanted);return "Acércate para ver texturas";}
      let level=textureLevel(manifest.levels,scale,dpr,cells.length);
      // Ensure one viewport won't push the decode cache over budget.
      for(const l of [...manifest.levels].reverse()){
        if(l>level)continue;
        level=l;
        if(cells.reduce((sum,{b})=>sum+b.width*b.height*l*l,0)<=MAX_PIXELS)break;
      }
      if(cells.reduce((sum,{b})=>sum+b.width*b.height*level*level,0)>MAX_PIXELS){wanted.clear();evict(wanted);return "Acércate para ver texturas";}
      const key=(c:TextureCell,l:number)=>`${l}:${c.x}:${c.y}`;
      wanted=new Set(cells.map(({c})=>key(c,level)));
      evict(wanted);
      const byDistance=[...cells].sort((a,b)=>Math.hypot(a.b.x+a.b.width/2-center.x,a.b.y+a.b.height/2-center.y)-Math.hypot(b.b.x+b.b.width/2-center.x,b.b.y+b.b.height/2-center.y));
      for(const {c} of byDistance)request(key(c,level),c,level);
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.imageSmoothingEnabled=true;
      let drawn=0;
      for(const {c,b} of cells.sort((a,b)=>(a.c.x+a.c.y)-(b.c.x+b.c.y)||a.c.x-b.c.x)){
        let entry=cache.get(key(c,level));
        if(!entry){for(const l of manifest.levels){entry=cache.get(key(c,l));if(entry)break;}}
        if(entry){entry.used=++clock;ctx.drawImage(entry.image,(b.x-left)*scale,(b.y-top)*scale,b.width*scale,b.height*scale);drawn++;}
      }
      const pending=cells.some(({c})=>!cache.has(key(c,level))&&!failed.has(key(c,level)));
      if(pending)return "Cargando celdas visibles…";
      if(!manifest.complete||!cells.length||drawn<cells.length||(manifest.missingTiles??0)>0)return "Cobertura parcial · simbología donde faltan texturas";
      return "Texturas originales";
    }
  };
}
