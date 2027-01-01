import { describe, expect, it } from "vitest";
import { loadHeadFile } from "#real-heads";
import { readHead } from "./file.ts";
import { headLight, roomGain } from "./light.ts";

const MB = 1e6, people = ["man-b", "woman-a"];

describe("head files", () => {
  it.each(people)("%s stays small enough to load beside the flat", async (who) => {
    const near = (await loadHeadFile(who + "-near"))!, middle = (await loadHeadFile(who + "-middle"))!;
    expect(near.length + middle.length).toBeLessThan(6 * MB);
    expect(middle.length).toBeLessThan(.85 * MB); // a phone loads this one only
  });
  it.each(people.flatMap((who) => [who + "-near", who + "-middle"]))("%s opens and its points fill the picture they lie in", async (name) => {
    const { list, part } = await readHead((await loadHeadFile(name))!), base = part("base"), index = part("skinIdx");
    expect(base.length).toBe(2 * 4 * list.tw * list.th);
    expect(Array.from<number>(index).reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(list.tw * list.th);
    expect(base.every(Number.isFinite)).toBe(true);
    const hair = part("hair"), { width, rows, lashes } = list.hair;
    expect(hair.length).toBe(width * rows * 4);
    expect((lashes[0] + lashes[1]) * 12).toBeLessThanOrEqual(hair.length);
    for (const shape of ["eyeBlinkLeft", "eyeBlinkRight", "jawOpen"]) expect(list.shapes).toContain(shape);
  });
});

describe("light of the room on a head", () => {
  const room = (night: number, lights: number[] = []) => ({
    nightGlow: { value: night }, sunDir: { value: [.3, .8, -.5] }, sunAmbient: { value: [.5, .5, .5] }, sunColor: { value: [.6, .6, .5] },
    daylightGain: { value: [1, 1, 1] }, sunShadowParams: { value: [1, 0, 0, 0] }, roomCount: { value: lights.length / 4 }, roomLights: { value: lights },
  });
  const same = (d: [number, number, number]): [number, number, number] => d;
  it.each([["day", room(0)], ["night", room(1)], ["one lamp", room(1, [0, 2, 1, 1])], ["window", room(0, [3, 1, 0, -1])]] as const)("%s: every number is finite and not below zero", (_, uniforms) => {
    const { lamps, sky, ground } = headLight(uniforms, [0, 0, 0], same, .4);
    expect(lamps.length).toBeGreaterThan(0);
    for (const v of [...sky, ...ground, ...lamps.flatMap((l) => [...l.light, l.size])]) expect(v).toBeGreaterThanOrEqual(0);
    for (const v of lamps.flatMap((l) => l.at)) expect(Number.isFinite(v)).toBe(true);
  });
  it("comes from the lamp that the walls are lit by", () => {
    const uniforms = room(1, [0, 0, 2, 1]);
    expect(roomGain(uniforms, [0, 0, 0], [0, 0, 1])[0]).toBeGreaterThan(roomGain(uniforms, [0, 0, 0], [0, 0, -1])[0]);
    expect(headLight(uniforms, [0, 0, 0], same, .4).lamps[0]!.at[2]).toBeGreaterThan(0);
  });
  it("takes the light from above at the cheek of somebody who lies on the side", () => {
    const lying = ([x, y, z]: [number, number, number]): [number, number, number] => [y, -x, z];
    expect(headLight(room(1), [0, 0, 0], same, .4).up).toEqual([0, 1, 0]);
    expect(headLight(room(1), [0, 0, 0], lying, .4).up).toEqual([1, -0, 0]);
  });
  it("hangs the lamp of a room without a list of lights above two sleepers who face each other", () => {
    const share = (turn: (d: [number, number, number]) => [number, number, number]): number => { const [x, y, z] = headLight(room(1), [0, 0, 0], turn, .4).lamps[0]!.at; return z / Math.hypot(x, y, z); };
    // On the left and on the right side: how far the lamp stands before the face.
    const left = share(([x, y, z]) => [y, -z, x]), right = share(([x, y, z]) => [-y, -z, -x]);
    expect(Math.abs(left - right)).toBeLessThan(.25);
  });
});
