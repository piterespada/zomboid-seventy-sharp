#!/usr/bin/env python3
"""Build local, transparent isometric cell assets from PZ Build 42 map/pack files.

Only user-supplied files are read. Nothing is uploaded. Install Pillow first.
"""
import argparse
import collections
import io
import json
import os
import re
import struct
from pathlib import Path

from PIL import Image

CELL = 256
PACKS = ("Tiles2x.pack", "Tiles2x.floor.pack", "JumboTrees2x.pack",
         "B42ChunkCaching2x.pack", "B42ChunkCaching2x.floor.pack")

def unpack(fmt, data, offset):
    return struct.unpack_from("<" + fmt, data, offset)

def read_header(path):
    raw = path.read_bytes()
    if raw[:4] != b"LOTH" or unpack("I", raw, 4)[0] != 1:
        raise ValueError(f"{path}: LOTH v1 (Build 42) expected")
    count = unpack("I", raw, 8)[0]
    p, names = 12, []
    for _ in range(count):
        end = raw.index(b"\n", p)
        names.append(raw[p:end].decode("utf-8").rstrip("\r"))
        p = end + 1
    w, h, min_z, max_z = unpack("4i", raw, p)
    if (w, h) != (8, 8) or not -32 <= min_z <= max_z <= 64:
        raise ValueError(f"{path}: unexpected chunk/floor range")
    return names, min_z, max_z

def read_cell(path, names, min_z, max_z):
    raw = path.read_bytes()
    if raw[:4] != b"LOTP" or unpack("2I", raw, 4) != (1, 1024):
        raise ValueError(f"{path}: LOTP v1 with 1024 chunks expected")
    offsets = unpack("1024Q", raw, 12)
    result = []
    expected = (max_z - min_z + 1) * 64
    for chunk, start in enumerate(offsets):
        if start == 0:
            continue # chunks absent from a sparse cell
        end = next((offset for offset in offsets[chunk+1:] if offset), len(raw))
        if not 8204 <= start <= end <= len(raw) or (end - start) % 4:
            raise ValueError(f"{path}: invalid chunk {chunk}")
        values = unpack(f"{(end - start)//4}i", raw, start)
        i = index = 0
        while i < len(values):
            count = values[i]
            i += 1
            if count == -1:
                if i == len(values) or values[i] < 0:
                    raise ValueError(f"{path}: invalid skip")
                index += values[i]
                i += 1
                continue
            if count < 0 or i + count > len(values):
                raise ValueError(f"{path}: invalid tile count")
            if count:
                ids = values[i+1:i+count] # first entry is the room id
                if any(n < 0 or n >= len(names) for n in ids):
                    raise ValueError(f"{path}: invalid tile id")
                if ids and index // 64 + min_z >= 0:
                    x = chunk // 32 * 8 + (index % 64) // 8
                    y = chunk % 32 * 8 + index % 8
                    result.append((x, y, index // 64 + min_z, ids))
            i += count
            index += 1
        if index != expected:
            raise ValueError(f"{path}: incomplete chunk {chunk}, {index}/{expected}")
    return result

class Atlas:
    """Scan sprite metadata once, then lazily decode only the pages being used."""
    def __init__(self, paths, scale):
        self.tiles, self.pages = {}, []
        self.decoded, self.sprites = collections.OrderedDict(), collections.OrderedDict()
        self.factor = scale / 64
        self.sprite_pixels = 0
        for path in paths:
            with path.open("rb") as f:
                def read(n):
                    b = f.read(n)
                    if len(b) != n:
                        raise ValueError(f"{path}: truncated pack")
                    return b
                def i32():
                    return struct.unpack("<I", read(4))[0]
                def string():
                    return read(i32()).decode("utf-8")
                if read(4) != b"PZPK" or i32() != 1:
                    raise ValueError(f"{path}: PZPK v1 expected")
                count = i32()
                for _ in range(count):
                    string()
                    n = i32()
                    i32() # alpha flag
                    entries = [(string(), struct.unpack("<8i", read(32))) for _ in range(n)]
                    length = i32()
                    offset = f.tell()
                    if read(8) != b"\x89PNG\r\n\x1a\n" or length < 8:
                        raise ValueError(f"{path}: bad page")
                    f.seek(offset + length)
                    page = len(self.pages)
                    self.pages.append((path, offset, length))
                    for name, coords in entries:
                        self.tiles.setdefault(name, (page, coords))
                if f.tell() != path.stat().st_size:
                    raise ValueError(f"{path}: trailing pack bytes")
    def dimensions(self, name):
        _, (_, _, w, h, dx, dy, ow, oh) = self.tiles[name]
        return (round((dx - ow/2)*self.factor), round((dy-oh+32)*self.factor),
                max(1, round(w*self.factor)), max(1, round(h*self.factor)))
    def sprite(self, name):
        if name in self.sprites:
            self.sprites.move_to_end(name)
            return self.sprites[name]
        page, (x,y,w,h,*_) = self.tiles[name]
        if page not in self.decoded:
            path, offset, length = self.pages[page]
            with path.open("rb") as f:
                f.seek(offset)
                self.decoded[page] = Image.open(io.BytesIO(f.read(length))).convert("RGBA")
            if len(self.decoded) > 8:
                self.decoded.popitem(last=False)
        self.decoded.move_to_end(page)
        dx,dy,dw,dh = self.dimensions(name)
        sprite = self.decoded[page].crop((x,y,x+w,y+h)).resize((dw,dh),Image.Resampling.LANCZOS)
        value = (sprite,dx,dy)
        self.sprites[name] = value
        self.sprite_pixels += dw*dh
        while self.sprite_pixels > 20_000_000 and len(self.sprites)>1:
            _, (old,_,_) = self.sprites.popitem(last=False)
            self.sprite_pixels -= old.width*old.height
        return value

def render_cell(header, pack, atlas, scale):
    names, min_z, max_z = read_header(header)
    squares = read_cell(pack, names, min_z, max_z)
    if not squares:
        return None, set()
    used = {names[i] for _,_,_,ids in squares for i in ids}
    missing = used - atlas.tiles.keys()
    matched = used - missing
    if not matched:
        return None, missing
    dims = [atlas.dimensions(name) for name in matched]
    left = -255*scale+min(t[0] for t in dims)
    top = -max(0,max_z)*3*scale+min(t[1] for t in dims)
    right = 255*scale+max(t[0]+t[2] for t in dims)
    bottom = 255*scale+max(t[1]+t[3] for t in dims)
    im = Image.new("RGBA", (right-left,bottom-top))
    squares.sort(key=lambda s:(s[2],s[0]+s[1],s[0]))
    sprites = {i: names[i] for i in range(len(names)) if names[i] in matched}
    for x,y,z,ids in squares:
        px,py=(x-y)*scale-left,round((x+y)*scale/2-z*3*scale)-top
        for idx in ids:
            name = sprites.get(idx)
            if name is None: continue
            sprite,dx,dy = atlas.sprite(name)
            im.alpha_composite(sprite,(px+dx,py+dy))
    box = im.getbbox()
    if not box:
        return None, missing
    x,y,_,_ = box
    im = im.crop(box)
    return (im,(left+x)/scale,(top+y)/scale), missing

def write_manifest(out, levels, cells, complete, missing):
    manifest = {"version":1,"cellSize":256,"levels":levels,"cells":cells,
                "complete":complete,"missingTiles":len(missing)}
    temp=out/"manifest.json.tmp"
    temp.write_text(json.dumps(manifest,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    os.replace(temp,out/"manifest.json")
    report=out/"missing-tiles.txt"
    report.write_text("\n".join(sorted(missing)),encoding="utf-8")

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--map",type=Path,required=True,help="directory containing X_Y.lotheader and world_X_Y.lotpack")
    parser.add_argument("--textures",type=Path,required=True,help="game media/texturepacks directory")
    parser.add_argument("--output",type=Path,default=Path("public/textures"))
    parser.add_argument("--scale",type=int,choices=(4,8,16),default=8,help="high-resolution pixels per projected map unit")
    parser.add_argument("--cell",action="append",default=[],help="optional X,Y example; repeat for multiple cells")
    parser.add_argument("--resume",action="store_true",help="reuse existing cells with matching resolution (same source files only)")
    parser.add_argument("--quality",type=int,default=82)
    args=parser.parse_args()
    levels=sorted({2,args.scale})
    if not 1 <= args.quality <=100:parser.error("--quality must be 1–100")
    if not args.map.is_dir() or not args.textures.is_dir():parser.error("--map and --textures must be existing directories")
    paths=[args.textures/name for name in PACKS if (args.textures/name).is_file()]
    if not paths:parser.error("none of the supported texture packs found")
    headers={}
    for path in args.map.glob("*.lotheader"):
        match=re.fullmatch(r"(-?\d+)_(-?\d+)\.lotheader",path.name)
        if match:headers[tuple(map(int,match.groups()))]=path
    if not headers:parser.error("no Build 42 lotheader files found")
    chosen=sorted(headers)
    if args.cell:
        try:chosen=sorted({tuple(map(int,value.split(","))) for value in args.cell})
        except ValueError:parser.error("--cell expects X,Y")
        if any(k not in headers for k in chosen):parser.error("requested cell has no lotheader")
    missing_pairs=[k for k in chosen if not (args.map/f"world_{k[0]}_{k[1]}.lotpack").is_file()]
    if missing_pairs:parser.error(f"missing matching lotpacks: {missing_pairs[:10]}")
    out=args.output;out.mkdir(parents=True,exist_ok=True)
    for level in levels:(out/str(level)).mkdir(exist_ok=True)
    cells={};missing=set();completed=set()
    manifest_path=out/"manifest.json"
    if manifest_path.exists() and args.resume:
        previous=json.loads(manifest_path.read_text(encoding="utf-8"))
        if previous.get("version")!=1 or previous.get("levels")!=levels:parser.error("resume requires same levels and version")
        for c in previous.get("cells",[]):
            k=(c["x"],c["y"])
            if k in headers and all((out/str(l)/f"{k[0]}_{k[1]}.webp").exists() for l in levels):
                cells[k]=c;completed.add(k)
        report=out/"missing-tiles.txt"
        if report.exists():missing.update(report.read_text(encoding="utf-8").splitlines())
    elif manifest_path.exists():parser.error("output already contains manifest; use --resume (same source) or a new directory")
    print(f"Indexing: {', '.join(p.name for p in paths)}",flush=True)
    atlas=Atlas(paths,args.scale)
    print(f"Rendering {len(chosen)} cells, levels {levels}. Full map generation may need hours and substantial disk space.",flush=True)
    write_manifest(out,levels,list(cells.values()),False,missing)
    for n,(x,y) in enumerate(chosen,1):
        if (x,y) in completed:continue
        rendered,unknown=render_cell(headers[(x,y)],args.map/f"world_{x}_{y}.lotpack",atlas,args.scale)
        missing.update(unknown)
        if rendered:
            im,left,top=rendered
            for l in levels:
                size=(max(1,round(im.width*l/args.scale)),max(1,round(im.height*l/args.scale)))
                image=im if l==args.scale else im.resize(size,Image.Resampling.LANCZOS)
                final=out/str(l)/f"{x}_{y}.webp";temp=final.with_suffix(".webp.tmp")
                image.save(temp,format="WEBP",quality=args.quality,method=4)
                os.replace(temp,final)
            cells[(x,y)]={"x":x,"y":y,"left":left,"top":top,"width":im.width/args.scale,"height":im.height/args.scale}
        completed.add((x,y))
        print(f"{n}/{len(chosen)} cell {x},{y}, missing sprites: {len(unknown)}",flush=True)
        if n%10==0:write_manifest(out,levels,list(cells.values()),False,missing)
    # Complete = every input pair processed. This does not certify that the supplied directory contains the entire custom map.
    complete=not args.cell and set(headers).issubset(completed)
    write_manifest(out,levels,list(cells.values()),complete,missing)
    print(f"Done: {len(cells)} rendered cells, {len(missing)} distinct missing sprite names. {manifest_path}")

if __name__=="__main__":
    main()
