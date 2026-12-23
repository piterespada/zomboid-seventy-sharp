import { describe, expect, it } from "vitest";
import { fitZoom, isoZoomAt, panBy, project, projectionFor, screenToWorld, unproject } from "@/lib/iso";
import { parseTextureManifest, textureBounds, textureLevel, textureSource } from "@/lib/texture-map";

describe("Map modes share world coordinates", () => {
  for (const viewMode of ["textured", "symbolic", "topdown"] as const) {
    it(`${viewMode}: projection round trip and anchored zoom`, () => {
      const projection=projectionFor(viewMode), view={x:4950,y:12630,zoom:1};
      const p=project(view.x,view.y,projection);
      expect(unproject(p.x,p.y,projection)).toEqual({x:view.x,y:view.y});
      const target=screenToWorld(view,200,120,1000,600,projection);
      const zoomed=isoZoomAt(view,2,200,120,1000,600,projection);
      expect(screenToWorld(zoomed,200,120,1000,600,projection)).toEqual(target);
      const panned=panBy(view,60,-30,projection);
      expect(screenToWorld(panned,560,270,1000,600,projection)).toEqual({x:view.x,y:view.y});
      expect(fitZoom(1000,600,18688,14592,projection)).toBeLessThan(0);
    });
  }
});
describe("Textured cell coordinates",()=>{
  it("projects the cell origin plus the measured asset offset",()=>{
    expect(textureBounds({x:19,y:49,left:-256,top:-2.5,width:512,height:258}))
      .toEqual({x:-7936,y:8701.5,width:512,height:258});
  });
  it("validates manifest and chooses appropriate levels",()=>{
    const m=parseTextureManifest({version:1,cellSize:256,levels:[8,2],cells:[],complete:false});
    expect(m.levels).toEqual([2,8]);
    expect(textureLevel(m.levels,4,2,3)).toBe(8);
    expect(textureLevel(m.levels,4,2,20)).toBe(2);
    expect(()=>parseTextureManifest({version:1,cellSize:300,levels:[8],cells:[],complete:false})).toThrow();
    expect(()=>parseTextureManifest({version:1,cellSize:256,levels:[0],cells:[],complete:false})).toThrow();
  });
});


describe("Texture source", () => {
  it("serves local renders on loopback hosts", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]", "::1"]) {
      expect(textureSource(host)).toBe("/textures");
    }
  });
  it("uses the public static endpoint for previews and published sites", () => {
    expect(textureSource("zomboid-seventy-sharp.lovable.app")).toBe("https://zomboid-seventy-sharp-textures.piterespada.workers.dev");
  });
  it("allows a build-time URL to override the default", () => {
    expect(textureSource("localhost", "https://assets.example.org/")).toBe("https://assets.example.org");
  });
});
