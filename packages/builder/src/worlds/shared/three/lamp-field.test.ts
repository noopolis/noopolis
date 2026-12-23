import { describe, expect, it } from "vitest";
import { facadeDetailedFragmentShader, facadeFragmentShader } from "./facade-shader.ts";
import { groundDetailedFragmentShader, groundFragmentShader } from "./ground-shader.ts";
import { FIELD_REACH, FIELD_TEXEL, lampFall, lampFieldInSteps, lampShare, type LampField } from "./lamp-field.ts";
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
    const field = run(lampFieldInSteps([-14, 14, -14, 14], [[-6, 0], [6, 0]], () => []));
    for (const x of [-1.4, 0, 1.4]) expect(spot(field, x, 0)[2]).toBeLessThan(2);
  });

  it("reaches only the Detailed look's night programs", () => {
    // The define is set by night alone (scene-material.ts). Without it no program holds any of this.
    const without = (shader: string): string => shader.replace(/#ifdef NIGHT_LAMPS[\s\S]*?#(else|endif)/g, "");
    for (const shader of [facadeFragmentShader, groundFragmentShader, facadeDetailedFragmentShader, groundDetailedFragmentShader])
      expect(/lampField|lampsNear|nightWall|groundLamp/.test(without(shader))).toBe(false);
    for (const shader of [facadeDetailedFragmentShader, groundDetailedFragmentShader]) expect(shader.includes("uniform sampler2D lampField")).toBe(true);
  });
});
