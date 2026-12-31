import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { RawShaderMaterial, type Texture } from "three";
import { describe, expect, it, vi } from "vitest";
import { facadeDetailedFragmentShader, facadeFragmentShader } from "./facade-shader.ts";
import { groundDetailedFragmentShader, groundFragmentShader, Surface } from "./ground-shader.ts";
import { LampFieldTexture } from "./lamp-field-texture.ts";
import { boundsRound, FIELD_REACH, FIELD_TEXEL, groundGlowChunk, groundLampChunk, lampFall, lampFieldChunk, lampFieldInSteps, lampShare, layPart, leafNightChunk, streetNightChunk, streetNightLitChunk, type LampField, type LitFront } from "./lamp-field.ts";
import { photoFacadeFragmentShader } from "./photo-facade-shader.ts";
import type { LightMap } from "./light-map.ts";
import type { SceneMaterials } from "./scene-material.ts";
import { NightLight } from "./scene-renderer-parts.ts";
import { sceneFragmentShader } from "./shader-chunks.ts";
import { TreeLayer } from "./tree-material.ts";
import type { Point2 } from "../layout/index.ts";

const run = (steps: Generator<void, LampField>): LampField => {
  for (;;) { const step = steps.next(); if (step.done) return step.value; }
};
const house: [Point2, Point2][] = [[[2, -20], [2, 20]], [[2, 20], [8, 20]], [[8, 20], [8, -20]], [[8, -20], [2, -20]]];
const spot = (field: LampField, x: number, z: number): number[] => {
  const i = Math.round((x - field.frame[0]) / FIELD_TEXEL - .5), j = Math.round((z - field.frame[1]) / FIELD_TEXEL - .5);
  return [...field.data.subarray((j * field.width + i) * 4, (j * field.width + i) * 4 + 4)];
};

describe("lamp field", () => {
  it("lets no light through a house into the yard behind it", () => {
    expect(lampShare([0, 0], [1.9, 0], house)).toBe(1);
    expect(lampShare([0, 0], [2.6, 0], house)).toBe(1);
    expect(lampShare([0, 0], [6, 0], house)).toBe(0);
    expect(lampShare([0, 0], [10, 3], house)).toBe(0);
  });

  it("gives every lamp a pool that fades to nothing at its reach", () => {
    expect(lampFall(0)).toBe(1);
    expect(lampFall(1.5)).toBeGreaterThan(lampFall(3));
    expect(lampFall(3)).toBeGreaterThan(0);
    expect(lampFall(FIELD_REACH)).toBe(0);
  });

  it("keeps the way to the lamp and its share on every side the light reaches", () => {
    const field = run(lampFieldInSteps([-14, 14, -14, 14], [[1.4, 0]], () => house));
    const [east, south, light] = spot(field, 0, 0);
    expect(east).toBeGreaterThan(135);
    expect(Math.abs(south! - 127.5)).toBeLessThan(2);
    expect(light).toBeGreaterThan(90);
    expect(spot(field, 5.6, 0)[2]).toBe(0);
    expect(spot(field, 14, 14)[2]).toBe(0);
  });

  it("places no light halfway between two lamps that both stand out of reach", () => {
    const field = run(lampFieldInSteps([-14, 14, -14, 14], [[-FIELD_REACH - 1.4, 0], [FIELD_REACH + 1.4, 0]], () => []));
    for (const x of [-1.4, 0, 1.4]) expect(spot(field, x, 0)[2]).toBeLessThan(2);
  });

  it("lays the light of a lit shop front on the pavement before it, and none on hills", () => {
    const fronts: LitFront[] = [[[-2.8, 0], [2.8, 0], 0.8]], open = 64;
    const field = run(lampFieldInSteps([-14, 14, -14, 14], [], () => [], {}, fronts));
    const [foot, near, far] = [0, 1.4, 4.2].map((z) => spot(field, 0, z)[3]!) as [number, number, number];
    expect(foot).toBeCloseTo(open + 191 * 0.8, -1);
    expect(near).toBeLessThan(foot);
    expect(near).toBeGreaterThan(open + 30);
    expect(far).toBe(open);
    // The house stands to the left of the way: the light ends inside its front rooms and never comes out at the back.
    expect(spot(field, 0, -1.4 * 2)[3]).toBe(open);
    expect(spot(field, 0, -1.4)[3]).toBe(open);
    const hills = run(lampFieldInSteps([-14, 14, -14, 14], [[0, 0]], () => [], { hills: { rise: 1, at: () => 0 } }, fronts));
    expect(spot(hills, 0, 0)[3]).toBe(0);
  });

  it("gives an old city's flames their short reach and a street lamp a long one", () => {
    const lit = (hills?: { rise: number; at: () => number; old?: boolean }): number => spot(run(lampFieldInSteps([-14, 14, -14, 14], [[0, 0]], () => [], hills && { hills })), 5.6, 0)[2]!;
    expect(lit()).toBeGreaterThan(5);
    expect(lit({ rise: 1, at: () => 0, old: true })).toBe(0);
    expect(lit({ rise: 1, at: () => 0 })).toBeGreaterThan(5);
  });

  it("gives a lawn, a bed and bare soil a third to 0.6 of the light of the paving beside them, and no gloss, as in photos", () => {
    const soft = Number(/NIGHT_SOFT=([\d.]+)/.exec(lampFieldChunk)?.[1]);
    // Berlin and Paris at night: 0.31, 0.37 and 0.73 in linear light. The picture shows about the power 2.2 of the shader's light.
    expect(soft ** 2.2).toBeGreaterThan(0.3);
    expect(soft ** 2.2).toBeLessThan(0.6);
    expect(groundGlowChunk).toMatch(/if\(softGround\(code\)\)lit\*=mix\(1\.,NIGHT_SOFT,nightGlow\*\(code<1\.\?smoothstep\(\.02,\.06,c\.r-c\.b\):1\.\)\);\s+else lit\+=nightSheen\(/);
    const rule = /bool softGround\(float code\)\{return (.*?);\}/.exec(lampFieldChunk)![1]!;
    const isSoft = (code: number): boolean => new Function("code", "return " + rule)(code) as boolean;
    const { plain, grass, bed, woods, gravel, pit, ...paved } = Surface;
    for (const code of [plain, grass, bed, woods, gravel, pit]) expect(isSoft(code)).toBe(true);
    for (const code of Object.values(paved)) expect(isSoft(code)).toBe(false);
  });

  it("keeps the light of the street out from under a station's roof, and marks the roof for the ground there", () => {
    const fronts: LitFront[] = [[[4, 0], [10, 0], 1]], roofed = (x: number): boolean => x < 0;
    const field = run(lampFieldInSteps([-14, 14, -14, 14], [], () => [], { roofed }, fronts));
    expect(spot(field, -7, 0)[3]).toBe(0);
    expect(spot(field, 1.4, -7)[3]).toBe(64);
    expect(spot(field, 7, 0)[3]).toBeGreaterThan(200);
    // Nor does it draw cones on the vault above.
    expect(lampFieldChunk).toContain("s.z*=1.-nightRoof(before);");
  });

  it("lets street lamps on hills keep their long reach, and tells their hills from an old city's by the sign", () => {
    const rise = (old?: boolean): number | undefined => run(lampFieldInSteps([-3, 3, -3, 3], [[0, 0]], () => [], { hills: { rise: 20, at: () => 10, ...(old && { old }) } })).rise;
    expect([rise(), rise(true)]).toEqual([-20, 20]);
    const field = run(lampFieldInSteps([-3, 3, -3, 3], [[0, 0]], () => [], { hills: { rise: 20, at: () => 10 } }));
    expect(spot(field, 0, 0)[3]).toBe(128);
    expect(lampFieldChunk).toContain("s.a*abs(lampRise)");
  });

  it("works a large field out in bands, each lamp the same on both sides of a seam", () => {
    const lamps: Point2[] = [[0, 96 * FIELD_TEXEL], [3, 97 * FIELD_TEXEL]], bounds = [-14, 14, 0, 200 * FIELD_TEXEL] as const;
    const field = run(lampFieldInSteps(bounds, lamps, () => []));
    const moved = run(lampFieldInSteps([-14, 14, 0, 60 * FIELD_TEXEL], lamps.map(([x, z]) => [x, z - 70 * FIELD_TEXEL]), () => []));
    for (let row = 18; row < 36; row++) for (const x of [-7, 0, 2.8]) expect(spot(field, x, (row + 70) * FIELD_TEXEL)).toEqual(spot(moved, x, row * FIELD_TEXEL));
  });

  it("gives a finished field back once the card has it, where no lamp comes in later, and works it out again for a new context", () => {
    const source = (fixed: boolean): LightMap => ({ width: 1, height: 1, data: new Uint8Array(4), frame: [0, 0, 1, 1], floor: 0, sources: [1, 1],
      lamps: { all: () => lampFieldInSteps([-3, 3, -3, 3], [[0, 0]], () => []), more: () => undefined, fixed: () => fixed, later: () => [], lay: () => [] } });
    const upload = (texture: Texture): void => texture.onUpdate?.(texture);
    for (const fixed of [true, false]) {
      const field = new LampFieldTexture(), map = source(fixed);
      let ready = field.of(map);
      for (let i = 0; i < 50 && !ready; i++) ready = field.of(map);
      const { texture } = ready!, bytes = (): number => (texture.image as { data: Uint8Array }).data.length;
      expect(bytes()).toBeGreaterThan(0);
      upload(texture);
      expect(bytes() > 0).toBe(!fixed);
      expect(texture.source.dataReady).toBe(!fixed);
      expect(field.of(map)?.texture).toBe(texture);
      // The card lost it: the same texture goes up a second time, now empty.
      upload(texture);
      let again = field.of(map);
      for (let i = 0; i < 50 && !again; i++) again = field.of(map);
      expect(again!.texture === texture).toBe(!fixed);
    }
  });

  it("holds no copy of a field the card has", async () => {
    setFlagsFromString("--expose-gc");
    const gc = runInNewContext("gc") as () => void, field = new LampFieldTexture();
    let data: WeakRef<Uint8Array> | undefined;
    const map = { width: 1, height: 1, data: new Uint8Array(4), frame: [0, 0, 1, 1], floor: 0, sources: [1, 1], lamps: { more: () => undefined, fixed: () => true, later: () => [], lay: () => [],
      *all(): Generator<void, LampField> { const made = yield* lampFieldInSteps([-3, 3, -3, 3], [[0, 0]], () => []); data = new WeakRef(made.data); return made; } } } as LightMap;
    const texture = ((): Texture => { for (;;) { const ready = field.of(map); if (ready) return ready.texture; } })();
    texture.onUpdate?.(texture);
    for (let i = 0; i < 20 && data!.deref(); i++) { await new Promise((next) => setImmediate(next)); gc(); }
    expect(data!.deref()).toBeUndefined();
    expect(field.of(map)?.texture).toBe(texture);
  });

  it("takes lamps that come in later as if they had been there from the start", () => {
    const bounds = [-31, 32, -27, 29] as const, first: Point2[] = [[-9, 1], [12, 6]], late: Point2[] = [[1.4, 0], [5, -24]];
    const field = run(lampFieldInSteps(bounds, first, () => house));
    const rows = late.flatMap((lamp, i) =>
      layPart(field, run(lampFieldInSteps(boundsRound(bounds, [lamp]), [...first, ...late.slice(0, i + 1)], () => house))));
    expect([...field.data]).toEqual([...run(lampFieldInSteps(bounds, [...first, ...late], () => house)).data]);
    // One upload range is one row: it never runs on into the next.
    for (const [start, count] of rows) expect(Math.floor(start / 4 / field.width)).toBe(Math.floor((start + count - 1) / 4 / field.width));
  });

  it("leaves no work waiting when day comes or the look changes before the field is done", () => {
    const night = new NightLight(), materials = { lightWith() {} } as unknown as SceneMaterials;
    const never = function* (): Generator<void, LampField> { for (;;) yield; };
    const map: LightMap = { width: 1, height: 1, data: new Uint8Array(4), frame: [0, 0, 1, 1], floor: 0, sources: [1, 1],
      lamps: { all: never, more: () => undefined, later: () => [], lay: () => [] } };
    const pending = (detailed: boolean, dark: boolean): boolean => { night.apply(materials, map, detailed, dark); return night.pending(); };
    expect(pending(true, true)).toBe(true);
    expect(pending(true, false)).toBe(false);
    expect(pending(true, true)).toBe(true);
    expect(pending(false, true)).toBe(false);
  });

  it.each([[false, "frames apart at dusk"], [true, "with the next frame after a jump into the night"]])("lights no wall before the night programs are linked beside the frames and, at dusk, have drawn once (jump %s: %s)", async (jump) => {
    const given: unknown[] = [], made = (): object => ({});
    const materials = { lightWith: (light: { lamps?: unknown } | null) => given.push(light?.lamps), model: made, facade: made, ground: made, groundSunken: made, groundTerrain: made } as unknown as SceneMaterials;
    const map: LightMap = { width: 1, height: 1, data: new Uint8Array(4), frame: [0, 0, 1, 1], floor: 0, sources: [1, 1],
      lamps: { all: () => lampFieldInSteps([-3, 3, -3, 3], [[0, 0]], () => []), more: () => undefined, later: () => [], lay: () => [] } };
    const night = new NightLight();
    let linked = (): void => {}, asked = 0;
    const drawn: unknown[] = [];
    const frame = (): unknown => {
      night.apply(materials, map, true, true, jump ? 1 : 0.01);
      const lamps = given.at(-1);
      night.link(materials, {}, () => { asked++; return new Promise<void>((done) => { linked = done; }); }, (_geometry, material) => { drawn.push(material); });
      return lamps;
    };
    for (let i = 0; i < 200 && !asked; i++) expect(frame()).toBeUndefined();
    expect(frame()).toBeUndefined();
    expect(given.at(-1)).toBeUndefined();
    expect(night.pending()).toBe(true);
    linked();
    await Promise.resolve();
    const at: number[] = [];
    for (let i = 0; night.pending() && i < 1000; i++) {
      const before = drawn.length;
      expect(frame()).toBeUndefined();
      if (drawn.length > before) at.push(i);
      expect(drawn.length - before).toBeLessThan(2);
    }
    // The plain walls, the house walls, the merged blocks and the flat ground: this city has no sunken water, hills or photos.
    expect(new Set(drawn).size).toBe(jump ? 0 : 4);
    for (const [i, n] of at.slice(1).entries()) expect(n - at[i]!).toBeGreaterThan(10);
    expect(frame()).toBeDefined();
    expect(asked).toBe(1);
    expect(night.pending()).toBe(false);
    night.dispose();
  });

  it("links the night programs of a lamp-lit city by day already, without a lamp on any wall, and never for an old city", () => {
    for (const lamp of [[1, 0.8, 0.5] as const, undefined]) {
      const given: unknown[] = [], made = (): object => ({});
      const materials = { lightWith: (light: { lamps?: unknown } | null) => given.push(light?.lamps), model: made, facade: made, ground: made, groundSunken: made, groundTerrain: made } as unknown as SceneMaterials;
      const map: LightMap = { width: 1, height: 1, data: new Uint8Array(4), frame: [0, 0, 1, 1], floor: 0, sources: [1, 1], ...(lamp && { lamp }),
        lamps: { all: () => { throw Error("the field waits for the night"); }, more: () => undefined, later: () => [], lay: () => [] } };
      const night = new NightLight(), link = vi.fn(() => Promise.resolve()), draw = vi.fn();
      for (let i = 0; i < 400; i++) { night.apply(materials, map, true, false, 0); night.link(materials, {}, link, draw); expect(given.at(-1)).toBeUndefined(); expect(night.pending() && i > 5).toBe(false); }
      expect(link).toHaveBeenCalledTimes(lamp ? 1 : 0);
      expect(draw).not.toHaveBeenCalled();
      night.dispose();
    }
  });

  it("lights a wall without windows as the fronts beside it", () => {
    // That wall leaves the shader early (style 0): what comes before its colour is all the night it gets.
    const blank = (shader: string): string => /if\(style<\.5\)\{([\s\S]*?)return;/.exec(shader)![1]!;
    expect(blank(facadeDetailedFragmentShader)).toContain("nightKnee(nightWall(color,wallAlbedo)");
    expect(blank(facadeFragmentShader)).not.toContain("nightWall");
  });

  it("reaches only the Detailed look's night programs", () => {
    // The define is set by night alone (scene-material.ts). Without it no program holds any of this.
    const without = (shader: string): string => shader.replace(/#if(def NIGHT_LAMPS| defined\(NIGHT_LAMPS\)|ndef STATIC_EXTERIOR)[\s\S]*?\n#(else|endif)/g, "");
    for (const shader of [facadeFragmentShader, groundFragmentShader, sceneFragmentShader, facadeDetailedFragmentShader, groundDetailedFragmentShader, photoFacadeFragmentShader])
      expect(/lampField|lampsNear|night(Wall|Knee|Model)|NIGHT_GROUND|groundLamp/.test(without(shader))).toBe(false);
    for (const shader of [facadeDetailedFragmentShader, groundDetailedFragmentShader, photoFacadeFragmentShader]) expect(shader.includes("uniform sampler2D lampField")).toBe(true);
  });

  it("adds soft orthographic aerial street-lamp glow only to detailed ground shaders without duplicate uniforms", () => {
    expect(groundDetailedFragmentShader).toContain("aerialStreetGlow(world.xz,px,code,viewEye.w)");
    expect(groundDetailedFragmentShader).toContain("eyeMode > 0.5");
    expect(groundFragmentShader).not.toContain("aerialStreetGlow");
    for (const shader of [groundFragmentShader, groundDetailedFragmentShader]) {
      const seen = new Set<string>();
      for (const m of shader.matchAll(/\buniform\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+([^;]+);/g)) {
        for (const raw of m[1]!.split(",")) {
          const name = raw.trim().replace(/\[.*$/, "");
          expect(seen.has(name), `duplicate uniform ${name}`).toBe(false);
          seen.add(name);
        }
      }
    }
  });

  it("a lamp-lit street has pools: the ground under a lamp has 3 to 7.5 times the light of the ground between two, as in the photos with the clearest pools", () => {
    const read = (from: string, what: RegExp): number => Number(what.exec(from)?.[1]);
    const pool = read(groundGlowChunk, /nightLamp\*lamp\.x\*([\d.]+)\+/), moonlight = read(groundGlowChunk, /mix\(1\.,([\d.]+),nightGlow\)/);
    const street = read(lampFieldChunk, /NIGHT_STREET=([\d.]+)/), share = read(groundLampChunk, /groundLamp\(world\.xz\)\*([\d.]+)/);
    const root = read(lampFieldChunk, /NIGHT_ROOT=([\d.]+)/), pivot = read(lampFieldChunk, /NIGHT_PIVOT=([\d.]+)/);
    const [knee = 1, press = 1] = /nightLuma\(lit\)-([\d.]+)\)\*([\d.]+)/.exec(groundGlowChunk)?.slice(1).map(Number) ?? [];
    // The grey of a paving (dark asphalt, clinker, light slabs) as the shader lights it, then as the screen shows it.
    const shown = (grey: number, lamp: number): number => {
      const lamplit = 0.83, sum = grey * 0.42 * moonlight + pivot * grey ** root * lamplit * (lamp * share * pool + street);
      const v = (sum / (1 + Math.max(0, sum - knee) * press)) ** 2.2 * 1.6;
      return v / (v + 0.85);
    };
    for (const grey of [0.2, 0.4, 0.6]) {
      const ratio = shown(grey, lampFall(0.5)) / shown(grey, lampFall(6));
      expect(ratio).toBeGreaterThan(3);
      expect(ratio).toBeLessThan(7.5);
    }
    // A white stripe on dark setts has 2.11 times their light in a picture at 13:00. At night it stays readable and does not shine.
    const stripe = shown(0.88, 0) / shown(0.327, 0);
    expect(stripe).toBeGreaterThan(2.11 * 0.85);
    expect(stripe).toBeLessThan(2.11 * 1.2);
  });

  it("coloured lanes are dull between two lamps and get their colour back under one", () => {
    const [between = 1, under = 1] = /NIGHT_HUE=vec2\(([\d.]+),([\d.]+)\)/.exec(lampFieldChunk)?.slice(1).map(Number) ?? [];
    expect(groundGlowChunk).toContain("worn=nightPaint(c,hue)*(NIGHT_PIVOT*pow(max(nightLuma(c),.01),NIGHT_ROOT-1.))");
    const luma = (c: number[]): number => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;
    const colourful = (c: number[]): number => (Math.max(...c) - Math.min(...c)) / luma(c);
    const night = (c: number[], hue: number): number[] => c.map(v => luma(c) + (v - luma(c)) * hue);
    // The red lane of Amsterdam, the green lane and the yellow corner of New York.
    for (const lane of [[0.612, 0.267, 0.212], [0.23, 0.56, 0.42], [0.83, 0.66, 0.1]]) {
      expect(colourful(night(lane, between))).toBeLessThan(colourful(lane) * 0.6);
      expect(colourful(night(lane, under))).toBeGreaterThan(colourful(night(lane, between)) * 1.3);
    }
  });

  it("every kind of leaf over a lamp-lit street loses the moon's blue, and elsewhere keeps it to the last digit", () => {
    const [moon = [], street = []] = [...(/vec3 leafNight\(.*\n/.exec(leafNightChunk)?.[0] ?? "").matchAll(/vec3\((\.5[\d.,]+|\.6[\d.,]+)\)/g)].map(m => m[1]!.split(",").map(Number));
    expect(moon).toEqual([0.56, 0.65, 0.76]);
    expect(street[2]!).toBeLessThan(street[0]!);
    expect(leafNightChunk).toContain("mix(vec3(.56,.65,.76),vec3(.62,.63,.56),streetNight)");
    const trees = new TreeLayer(new RawShaderMaterial()).colour.fragmentShader;
    const nights = (shader: string): string[] => [...shader.matchAll(/c=mix\(c,.*,nightGlow\);/g)].map(m => m[0]).filter(line => /leaf|mask\.x|isTraffic/.test(line));
    // Grown twigs and their bark, the picture of a far tree, the crowns: three statements. Bushes and flowers in the street: one.
    const crowns = nights(trees), plants = nights(sceneFragmentShader);
    expect(crowns).toHaveLength(3);
    expect(plants).toHaveLength(1);
    for (const line of [...crowns, ...plants]) expect(line).toContain("leafNight(c)");
    for (const line of crowns) expect(line).toContain("woodNight(c)");
    for (const shader of [trees, sceneFragmentShader]) expect(shader.replace(leafNightChunk, "")).not.toContain("vec3(.56,.65,.76)");
  });

  it("lights a bus, a tram and a car by the street and by the lamp beside them", () => {
    const [before, after] = [sceneFragmentShader.indexOf(streetNightChunk), sceneFragmentShader.indexOf(streetNightLitChunk)];
    expect(before).toBeGreaterThan(0);
    expect(after).toBeGreaterThan(before);
    const luma = (c: number[]): number => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;
    const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
    const [, own, sky, hue, glow, least] = /lit=mix\(vec3\(moon\),c,([\d.]+)\)\*([\d.]+)\+mix\(vec3\(paint\),ink,([\d.]+)\)\*mix\(vec3\(([\d.,]+)\),.*\+vec3\(([\d.]+)\);/.exec(streetNightChunk) ?? [];
    const knee = Number(/c\/=1\.\+nightLuma\(c\)\*([\d.]+)\*nightGlow/.exec(streetNightLitChunk)?.[1]);
    const spill = /c\+=max\(vec3\(0\.\),\(ink\+NIGHT_SHEEN\)\*nightSpill\(lightPoint,N\)/.test(streetNightLitChunk) ? 1 : 0;
    // The side of a vehicle in the moonlight of before, and the lamp's light that falls on it.
    const shown = (ink: number[], lamp: number): number => {
      const old = ink.map(v => v * 0.06), light = glow!.split(",").map(Number);
      const c = ink.map((v, i) => mix(luma(old), old[i]!, Number(own)) * Number(sky) + mix(luma(ink), v, Number(hue)) * light[i]! + Number(least) + spill * v * lamp);
      return luma(c) / (1 + luma(c) * knee);
    };
    // The yellow of Berlin, the white of Amsterdam, the green of Paris, dark paint.
    for (const paint of [[0.95, 0.72, 0.05], [0.9, 0.9, 0.9], [0.1, 0.45, 0.35], [0.08, 0.08, 0.09]]) {
      expect(shown(paint, 0)).toBeGreaterThan(luma(paint) * 0.06 * 2);
      expect(shown(paint, 0.4)).toBeGreaterThan(shown(paint, 0) * 1.25);
      expect(shown(paint, 2)).toBeLessThan(0.45);
    }
    // Boats, people and rooms keep their own light.
    expect(streetNightChunk).toMatch(/streetBody=streetNight>0\. && nightGlow>0\. && isTraffic<1\.5 && smoothLit<\.5 && abs\(indoorLit\)<\.5/);
  });
});

describe("the night light on a phone", () => {
  it("takes no memory by day and comes with the first lamp", () => {
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("location", { search: "" });
    try {
      const night = new NightLight(), given: { texture: Texture }[] = [];
      const materials = { lightWith(light: { texture: Texture }) { given.push(light); } } as unknown as SceneMaterials;
      const map: LightMap = { width: 64, height: 32, data: new Uint8Array(64 * 32 * 4), frame: [0, 0, 64, 32], floor: 0, sources: [1, 1] };
      const size = (): number[] => { const { width, height } = given.at(-1)!.texture.image as { width: number; height: number }; return [width, height]; };
      night.apply(materials, map, true, false, 0);
      expect(size()).toEqual([1, 1]);
      expect(night.pending()).toBe(false);
      night.apply(materials, map, true, true, .1);
      expect(size()).toEqual([64, 32]);
      vi.stubGlobal("innerWidth", 1440);
      night.apply(materials, map, true, false, 0);
      expect(size()).toEqual([64, 32]);
      night.dispose();
    } finally { vi.unstubAllGlobals(); }
  });
});
