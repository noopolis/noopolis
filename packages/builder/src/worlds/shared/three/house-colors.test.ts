import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { SceneFrame } from "./scene-frame.ts";
import { finishSteps } from "../../core/index.ts";
import { decodeRgbBase64, HouseColorSurface, orderedHousePolygons } from "./house-colors.ts";
import { houseColorFacadeChunk, houseColorGableChunk, houseColorMirrorChunk } from "./house-color-chunks.ts";
import { facadeInteriorChunkFor } from "./facade-interior-chunks.ts";
import { SceneMaterials } from "./scene-material.ts";

function makeFrame(withColors: boolean): SceneFrame {
  return {
    view: { right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale: 10, ox: 0, oy: 0, w: 640, h: 360 },
    reach: 100, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0 },
    base: null, traffic: [], layers: [], atmosphere: null, districts: null,
    backdrop: {
      tiles: [], released: [], ghosts: null,
      ...(withColors && {
        houseColors: {
          city: "amsterdam",
          bounds: [-100, 100, -100, 100] as const,
          polygons: () => [{ index: 0, rings: [[[0, 0], [10, 0], [10, 10], [0, 10]]] }],
        },
      }),
    },
  };
}

describe("HouseColorSurface", () => {
  it("decodes packed base64 RGB triples cleanly", () => {
    const encoded = Buffer.from([128, 104, 78, 214, 209, 196]).toString("base64");
    expect(Array.from(decodeRgbBase64(encoded))).toEqual([128, 104, 78, 214, 209, 196]);
  });

  it("stays inactive and loads zero bytes in Default and Pixel looks and non-opted-in cities", () => {
    const surface = new HouseColorSurface();
    surface.update(makeFrame(true), "current");
    expect(surface.uniforms.houseColorOn.value).toBe(0);
    expect(surface.pending()).toBe(false);

    surface.update(makeFrame(true), "pixel");
    expect(surface.uniforms.houseColorOn.value).toBe(0);
    expect(surface.pending()).toBe(false);

    surface.update(makeFrame(false), "detailed");
    expect(surface.uniforms.houseColorOn.value).toBe(0);
    expect(surface.pending()).toBe(false);
    surface.dispose();
  });

  it("exports valid GLSL facade and gable colour lookup helpers", () => {
    // Light glass and dark iron on a front stay as they are drawn (three/city-backdrop-open-front.ts).
    expect(houseColorGableChunk).toContain("if(min(ink.r,min(ink.g,ink.b))>.56||max(ink.r,max(ink.g,ink.b))<.15)return plain;");
    expect(houseColorFacadeChunk).toContain("applyHouseWall");
    expect(houseColorFacadeChunk).toContain("applyHouseTrim");
    // Berlin (2) knows every wall, so that no thin corner turns to brick between plaster.
    expect(houseColorFacadeChunk).toContain("houseWallKnown=hw.a>.5||frontKnown||houseColorOn>1.5;");
    // Its frames follow the wall itself: one colour for all windows of a house.
    expect(houseColorFacadeChunk).toContain("if(houseColorOn>1.5)return min(houseWallSeen*1.08,vec3(1.));");
    expect(houseColorGableChunk).toContain("applyHouseGableWall");
    // The spire of a church does not wear the colour of its walls.
    expect(houseColorGableChunk).toContain("if(!dutch&&abs(N.y)>.08)return ink;");
  });

  it("keeps an unmeasured brick wall of Amsterdam from pure red, under a name no uniform of the look has", () => {
    expect(houseColorFacadeChunk).toContain("houseColorOn<1.5?dutchRed(base):base");
    const [low, high] = /smoothstep\(([\d.]+),([\d.]+),ink\.r\/max/.exec(houseColorFacadeChunk)!.slice(1).map(Number) as [number, number];
    const keep = Number(/dot\(ink,vec3\(\.299,\.587,\.114\)\)\),ink,([\d.]+)\)/.exec(houseColorFacadeChunk)![1]);
    const ratio = ([r, g, b]: readonly [number, number, number]) => {
      const t = Math.min(1, Math.max(0, (r / g - low) / (high - low))), red = t * t * (3 - 2 * t);
      const grey = .299 * r + .587 * g + .114 * b, to = (v: number) => v + (grey + (v - grey) * keep - v) * red;
      return to(r) / to(g);
    };
    // The reddest walls of the palette; the bricks of our photos have 1.1 to 1.57.
    for (const wall of [[.5, .2, .16], [.42, .2, .15], [.6, .3, .22]] as const) expect(ratio(wall)).toBeLessThan(1.6);
    const facade = new SceneMaterials().facade(true).fragmentShader;
    for (const [, name] of facade.matchAll(/^(?:vec[234]|float|bool) (\w+)\(/gm)) expect(facade).not.toMatch(new RegExp(`uniform \\w+ ${name};`));
  });

  it("gives the canal's mirror the measured colours, and leaves the plain walls of every other view alone", () => {
    const materials = new SceneMaterials(), mirror = materials.facade(false, false, false, true), plain = materials.facade();
    expect(mirror.defines["HOUSE_MIRROR"]).toBe(1);
    expect(plain.defines["HOUSE_MIRROR"]).toBeUndefined();
    expect(mirror.fragmentShader).toBe(plain.fragmentShader);
    // The plain program declares neither of these, so its colours may not read them.
    for (const name of ["frontKnown", "houseWallKnown"]) expect(plain.fragmentShader).not.toContain(name);
    expect(plain.fragmentShader).toContain("wallAlbedo=HOUSE_WALL(wallAlbedo)");
    expect(houseColorMirrorChunk).toMatch(/#else\n#define HOUSE_WALL\(c\) c\n#define HOUSE_TRIM\(c\) c\n#endif/);
    materials.dispose();
  });

  it("caps baked Amsterdam wall saturation below wine-red and keeps trim neutral", () => {
    const file = path.resolve(import.meta.dirname, "../../../../../registry/cities/amsterdam/house-colors.json");
    const payload = JSON.parse(readFileSync(file, "utf8")) as { version: number; count: number; wall: string; trim: string };
    const wall = decodeRgbBase64(payload.wall);
    const trim = decodeRgbBase64(payload.trim);
    expect(payload.version).toBe(1);
    expect(wall.length).toBe(payload.count * 3);
    expect(trim.length).toBe(payload.count * 3);
    let painted = 0;
    let wineRed = 0;
    let maxWallSat = 0;
    let maxTrimSat = 0;
    for (let i = 0; i < payload.count; i++) {
      const r = wall[i * 3]!, g = wall[i * 3 + 1]!, b = wall[i * 3 + 2]!;
      if ((r | g | b) === 0) continue;
      painted++;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const sat = mx > 0 ? (mx - mn) / mx : 0;
      if (sat > maxWallSat) maxWallSat = sat;
      if (r > g + 35 && sat > 0.5) wineRed++;
      const tr = trim[i * 3]!, tg = trim[i * 3 + 1]!, tb = trim[i * 3 + 2]!;
      const tmx = Math.max(tr, tg, tb), tmn = Math.min(tr, tg, tb);
      const tsat = tmx > 0 ? (tmx - tmn) / tmx : 0;
      if (tsat > maxTrimSat) maxTrimSat = tsat;
    }
    expect(painted).toBeGreaterThan(15000);
    expect(wineRed).toBe(0);
    expect(maxWallSat).toBeLessThanOrEqual(0.40);
    expect(maxTrimSat).toBeLessThanOrEqual(0.18);
  });

  it("enables calm dark shop windows only in Detailed look and leaves Default/Pixel untouched", () => {
    const detailed = facadeInteriorChunkFor(true);
    const standard = facadeInteriorChunkFor(false);
    expect(detailed).toContain("bool calmShop=(shop||office)&&amsterdamWater>.5;");
    expect(detailed).toContain("if(shop&&!calmShop)");
    expect(standard).toContain("const bool calmShop=false;");
    expect(standard).not.toContain("uniform float amsterdamWater;");
  });
});

it("reads each outline once when ordering an atlas", () => {
  let reads = 0;
  const polygons = [3, 5, 2, 5, 1, 4].map((size, index) => ({
    index,
    get rings() {
      reads++;
      return [[[0, 0], [size, 0], [size, size], [0, size]]] as const;
    },
  }));
  const ordered = finishSteps(orderedHousePolygons(polygons));
  expect(ordered.map(({ index }) => index)).toEqual([1, 3, 5, 0, 2, 4]);
  expect(reads).toBe(polygons.length);
});
