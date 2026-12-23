import { afterEach, describe, expect, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { noteLandmark } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { BIR_HAKEIM_PLAN } from "../layout/paris-bir-hakeim-plan.ts";
import { hallFarBody } from "./station-hall-far.ts";
import { hallOpen, stationPlaceGlbDraws } from "./station-place-glb.ts";
import { BIR_HAKEIM_HALL, parisBirHakeimFrameForTest } from "./station-place-paris.ts";

const map = cityMap("paris"), hall = parisBirHakeimFrameForTest(map)!;
const cameraAt = (metres: number) => ({ center: [hall.cx + metres / CITY_UNIT, hall.platY, hall.cz] as [number, number, number], w: 1280 });

afterEach(() => { pinLook(null); noteLandmark(BIR_HAKEIM_HALL, "loading"); });

describe("the hall of Bir-Hakeim from afar", () => {
  it("opens for people and boards only while the hall itself is drawn", () => {
    pinLook("detailed");
    expect(hallOpen(map, cameraAt(50)), "still loading").toBe(false);
    noteLandmark(BIR_HAKEIM_HALL, "ready");
    for (const [metres, drawn] of [[50, true], [600, true], [640, false], [2000, false]] as const) {
      expect(stationPlaceGlbDraws(map, cameraAt(metres)).length > 0, `${metres} m`).toBe(drawn);
      expect(hallOpen(map, cameraAt(metres)), `${metres} m`).toBe(drawn);
    }
    pinLook("current");
    expect(hallOpen(map, cameraAt(2000)), "the plain looks keep their people at any distance").toBe(true);
  });

  it("stands in as one light body of the hall's own size, closed on every side", () => {
    pinLook("detailed");
    const [body, ...more] = hallFarBody(map), faces = body!.mesh.faces;
    expect(more).toEqual([]);
    expect(hallFarBody(map)[0], "built once").toBe(body);
    expect(faces.length).toBeLessThan(500);
    const local = faces.map(({ points }) => points.map(([x = 0, y = 0, z = 0]) => [(x * hall.ux + z * hall.uz) * CITY_UNIT, (x * hall.vx + z * hall.vz) * CITY_UNIT, y * CITY_UNIT] as const));
    const inHall = local.filter((points) => points.every(([s]) => Math.abs(s) <= BIR_HAKEIM_PLAN.half + 0.1));
    expect(Math.max(...inHall.flat().map(([s]) => s))).toBeCloseTo(BIR_HAKEIM_PLAN.half, 0);
    expect(Math.max(...inHall.flat().map(([, , h]) => h))).toBeCloseTo(6.95, 1);
    // A ray from any side, and from above, meets the body before it can pass through the hall.
    const covers = (a: 0 | 1 | 2, b: 0 | 1 | 2, x: number, y: number): boolean => inHall.some((points) => {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const p = points[i]!, q = points[j]!;
        if ((p[b] > y) !== (q[b] > y) && x < (q[a] - p[a]) * (y - p[b]) / (q[b] - p[b]) + p[a]) inside = !inside;
      }
      return inside;
    });
    for (let s = -36.3; s < 37; s += 3.1) {
      for (let h = -0.9; h < 6.9; h += 0.7) expect(covers(0, 2, s, h), `side ${s} ${h}`).toBe(true);
      for (let t = -7.4; t < 7.5; t += 0.9) expect(covers(0, 1, s, t), `roof ${s} ${t}`).toBe(true);
    }
    for (let t = -7.3; t < 7.4; t += 0.9) for (let h = -0.9; h < 4.6; h += 0.7) expect(covers(1, 2, t, h), `end ${t} ${h}`).toBe(true);
  });

  it("exists in the Detailed look only, and not where the map draws its own station", () => {
    for (const look of ["current", "pixel"] as const) { pinLook(look); expect(hallFarBody(map)).toEqual([]); }
    pinLook("detailed");
    expect(hallFarBody(cityMap("berlin"))).toEqual([]);
    noteLandmark(BIR_HAKEIM_HALL, "failed");
    expect(hallFarBody(map)).toEqual([]);
  });
});
