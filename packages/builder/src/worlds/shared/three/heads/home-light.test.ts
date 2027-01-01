import { DataTexture, Vector3, Vector4 } from "three";
import { describe, expect, it } from "vitest";
import { homeLight } from "../flat-light.ts";
import { homeSpot } from "./home-light.ts";
import { headLight } from "./light.ts";

// A room of 8 by 8 metres, turned a quarter: the sky comes from plan +x, a pendant hangs at plan (6, 4).
const size = 32, data = new Uint8Array(size * size * 4);
for (let j = 0, i = 0; j < size; j++) for (let k = 0; k < size; k++, i += 4) {
  const x = 8 * (k + .5) / size, z = 8 * (j + .5) / size;
  data.set([254, 128, 40 + x * 20, 255 / (1 + .62 * ((x - 6) ** 2 + (z - 4) ** 2))], i);
}
const room = (night: number, lamps = 1) => ({
  homeField: { value: new DataTexture(data, size, size) }, homeBase: { value: new Vector3() }, homeAxis: { value: new Vector3(0, 1, 1) }, homeBounds: { value: new Vector4(0, 0, 1 / 8, 1 / 8) },
  homeGlass: { value: [new Vector4(), new Vector4(), new Vector4()] }, homeLamps: { value: lamps }, homeCeiling: { value: 2.65 }, nightGlow: { value: night }, sunGrade: { value: [1, 1, 1, 1] },
  sunDir: { value: [.3, .8, -.5] }, roomLights: { value: [] }, roomCount: { value: 0 },
});
// Plan (4, 4) at the height of a face. A quarter turn: plan x is world z, plan z is world -x.
const place = [-4, 1.6, 4] as [number, number, number];

describe("light of the finished flat on a head", () => {
  it("is the formula that lights the walls and the clothes", () => {
    for (const part of [".65+.37*dot(n,field.xy*2.-1.)+.18*N.y,.18,1.)", "vec3(.342,.312,.286)*(.9+.1*N.y)", "vec3(.95,1.,1.09)*key*(.09+1.26*field.z)", "vec3(1.,.686,.398)*pow(field.w,.81)*(.91+.14*N.y)",
      "vec3(.196,.187,.178)+vec3(.296,.29,.286)*field.z*(.36+.64*key)", "street+lamp*homeLamps*1.06,bounce+sky+beam,day", "vec3(.94,.775,.535)*direct"]) expect(homeLight).toContain(part);
  });
  it("comes from the window by day and from the pendant in the evening", () => {
    const day = homeSpot(room(0), place)!, evening = homeSpot(room(1), place)!;
    expect(day.lamp).toBe(false); expect(day.way[2]).toBeGreaterThan(.8);
    expect(day.gain([0, 0, 1])[0]).toBeGreaterThan(day.gain([0, 0, -1])[0] * 1.3);
    expect(evening.lamp).toBe(true); expect(evening.way[2]).toBeGreaterThan(.5); expect(evening.way[1]).toBeGreaterThan(.2); expect(Math.abs(evening.way[0])).toBeLessThan(.1);
    expect(evening.metres).toBeGreaterThan(1.5); expect(evening.metres).toBeLessThan(2.7);
    const [red, , blue] = evening.gain([0, 1, 0]);
    expect(red).toBeGreaterThan(blue * 1.3);
  });
  it("is dark and comes through the window when the lamps are off", () => {
    const off = homeSpot(room(1, 0), place)!;
    expect(off.lamp).toBe(false); expect(off.way[2]).toBeGreaterThan(.8);
    expect(off.gain([0, 0, 1])[0]).toBeLessThan(homeSpot(room(1), place)!.gain([0, 0, 1])[0] * .8);
  });
  it("reaches a head, and a head outside the finished flat keeps the light of its room", () => {
    const { lamps, sky, ground } = headLight(room(1), place, (d) => d, .4);
    expect(lamps[0]!.at[2]).toBeGreaterThan(0);
    for (const v of [...sky, ...ground, ...lamps.flatMap((l) => [...l.light, l.size])]) expect(v).toBeGreaterThanOrEqual(0);
    expect(homeSpot({}, place)).toBeUndefined();
  });
});
