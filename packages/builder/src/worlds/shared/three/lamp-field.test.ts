import { RawShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { facadeDetailedFragmentShader, facadeFragmentShader } from "./facade-shader.ts";
import { groundDetailedFragmentShader, groundFragmentShader } from "./ground-shader.ts";
import { boundsRound, FIELD_REACH, FIELD_TEXEL, groundGlowChunk, groundLampChunk, lampFall, lampFieldChunk, lampFieldInSteps, lampShare, layPart, type LampField, type LitFront } from "./lamp-field.ts";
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
    const fronts: LitFront[] = [[[-2.8, 0], [2.8, 0], 0.8]];
    const field = run(lampFieldInSteps([-14, 14, -14, 14], [], () => [], undefined, fronts));
    const [foot, near, far] = [0, 1.4, 4.2].map((z) => spot(field, 0, z)[3]!) as [number, number, number];
    expect(foot).toBeCloseTo(204, -1);
    expect(near).toBeLessThan(foot);
    expect(near).toBeGreaterThan(40);
    expect(far).toBe(0);
    const hills = run(lampFieldInSteps([-14, 14, -14, 14], [[0, 0]], () => [], { rise: 1, at: () => 0 }, fronts));
    expect(spot(hills, 0, 0)[3]).toBe(0);
  });

  it("gives an old city's flames their short reach and a street lamp a long one", () => {
    const lit = (hills?: { rise: number; at: () => number }): number => spot(run(lampFieldInSteps([-14, 14, -14, 14], [[0, 0]], () => [], hills)), 5.6, 0)[2]!;
    expect(lit()).toBeGreaterThan(5);
    expect(lit({ rise: 1, at: () => 0 })).toBe(0);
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

  it("lights no wall before the night programs are linked beside the frames and have drawn once, frames apart", async () => {
    const given: unknown[] = [], made = (): object => ({});
    const materials = { lightWith: (light: { lamps?: unknown } | null) => given.push(light?.lamps), model: made, facade: made, ground: made, groundSunken: made, groundTerrain: made } as unknown as SceneMaterials;
    const map: LightMap = { width: 1, height: 1, data: new Uint8Array(4), frame: [0, 0, 1, 1], floor: 0, sources: [1, 1],
      lamps: { all: () => lampFieldInSteps([-3, 3, -3, 3], [[0, 0]], () => []), more: () => undefined, later: () => [], lay: () => [] } };
    const night = new NightLight();
    let linked = (): void => {}, asked = 0;
    const drawn: unknown[] = [];
    const frame = (): unknown => {
      night.apply(materials, map, true, true);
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
    expect(new Set(drawn).size).toBe(4);
    for (const [i, n] of at.slice(1).entries()) expect(n - at[i]!).toBeGreaterThan(10);
    expect(frame()).toBeDefined();
    expect(asked).toBe(1);
    expect(night.pending()).toBe(false);
    night.dispose();
  });

  it("lights a wall without windows as the fronts beside it", () => {
    // That wall leaves the shader early (style 0): what comes before its colour is all the night it gets.
    const blank = (shader: string): string => /if\(style<\.5\)\{([\s\S]*?)return;/.exec(shader)![1]!;
    expect(blank(facadeDetailedFragmentShader)).toContain("nightKnee(nightWall(color,wallAlbedo)");
    expect(blank(facadeFragmentShader)).not.toContain("nightWall");
  });

  it("reaches only the Detailed look's night programs", () => {
    // The define is set by night alone (scene-material.ts). Without it no program holds any of this.
    const without = (shader: string): string => shader.replace(/#if(def NIGHT_LAMPS| defined\(NIGHT_LAMPS\))[\s\S]*?#(else|endif)/g, "");
    for (const shader of [facadeFragmentShader, groundFragmentShader, sceneFragmentShader, facadeDetailedFragmentShader, groundDetailedFragmentShader, photoFacadeFragmentShader])
      expect(/lampField|lampsNear|night(Wall|Knee|Model)|NIGHT_GROUND|groundLamp/.test(without(shader))).toBe(false);
    for (const shader of [facadeDetailedFragmentShader, groundDetailedFragmentShader, photoFacadeFragmentShader]) expect(shader.includes("uniform sampler2D lampField")).toBe(true);
  });

  it("a lamp-lit street has pools: the ground under a lamp has 1.5 to 7.5 times the light of the ground between two, as in photos", () => {
    const read = (from: string, what: RegExp): number => Number(what.exec(from)?.[1]);
    const pool = read(groundGlowChunk, /nightLamp\*lamp\.x\*([\d.]+)\+/), moonlight = read(groundGlowChunk, /mix\(1\.,([\d.]+),nightGlow\)/);
    const street = read(lampFieldChunk, /NIGHT_STREET=([\d.]+)/), share = read(groundLampChunk, /groundLamp\(world\.xz\)\*([\d.]+)/);
    // The grey of a paving (dark asphalt, clinker, light slabs) as the shader lights it, then as the screen shows it.
    const shown = (grey: number, lamp: number): number => {
      const lamplit = 0.83, sum = grey * 0.42 * moonlight + Math.sqrt(grey) * lamplit * (lamp * share * pool + street);
      const v = (sum / (1 + Math.max(0, sum - 0.35) * 1.2)) ** 2.2 * 1.6;
      return v / (v + 0.85);
    };
    for (const grey of [0.2, 0.4, 0.6]) {
      const ratio = shown(grey, lampFall(0.5)) / shown(grey, lampFall(6));
      expect(ratio).toBeGreaterThan(1.5);
      expect(ratio).toBeLessThan(7.5);
    }
    // White lines and kerbs stay readable on the darkest road.
    expect(shown(0.85, 0) / shown(0.2, 0)).toBeGreaterThan(3);
  });

  it("coloured lanes do not shine by themselves: between two lamps they stand out from the asphalt no more than by day and are far less colourful", () => {
    const [between = 1, under = 1] = /NIGHT_HUE=vec2\(([\d.]+),([\d.]+)\)/.exec(lampFieldChunk)?.slice(1).map(Number) ?? [];
    const root = Number(/NIGHT_ROOT=([\d.]+)/.exec(lampFieldChunk)?.[1]);
    expect(groundGlowChunk).toMatch(/worn=nightPaint\(c,hue\)\*pow\(max\(nightLuma\(c\),\.01\),NIGHT_ROOT-1\.\)/);
    const luma = (c: number[]): number => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;
    const colourful = (c: number[]): number => (Math.max(...c) - Math.min(...c)) / luma(c);
    const night = (c: number[], hue: number): number[] => c.map(v => (luma(c) + (v - luma(c)) * hue) * luma(c) ** (root - 1));
    const asphalt = [0.31, 0.294, 0.286];
    // The red lane of Amsterdam, the green lane and the yellow corner of New York.
    for (const lane of [[0.612, 0.267, 0.212], [0.23, 0.56, 0.42], [0.83, 0.66, 0.1]]) {
      expect(luma(night(lane, between)) / luma(night(asphalt, between))).toBeLessThanOrEqual(luma(lane) / luma(asphalt));
      expect(colourful(night(lane, between))).toBeLessThan(colourful(lane) * 0.6);
      expect(colourful(night(lane, under))).toBeGreaterThan(colourful(night(lane, between)) * 1.3);
    }
  });

  it("crowns over a lamp-lit street lose the moon's blue, the others keep it to the last digit", () => {
    const tint = /mix\(vec3\(\.56,\.65,\.76\),vec3\(([\d.,]+)\),streetNight\)/.exec(new TreeLayer(new RawShaderMaterial()).colour.fragmentShader)?.[1]?.split(",").map(Number) ?? [];
    expect(tint).toHaveLength(3);
    expect(tint[2]!).toBeLessThan(tint[0]!);
  });
});
