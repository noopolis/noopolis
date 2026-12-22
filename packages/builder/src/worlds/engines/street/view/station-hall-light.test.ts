import { afterEach, describe, expect, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMesh, noteLandmark, type TrafficInstance } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { birHakeimLocalToWorld } from "../layout/paris-bir-hakeim-track.ts";
import { BIR_HAKEIM_HALL, isParisBirHakeimViaductBlocker, parisBirHakeimFrameForTest, underBirHakeimHall } from "../three/station-place-paris.ts";
import { lightHall } from "./station-hall-light.ts";

const map = cityMap("paris"), hall = parisBirHakeimFrameForTest(map)!;
const body = (id: string, s: number, t: number, h: number, mode: TrafficInstance["mode"] = "walk"): TrafficInstance => {
  const [x, z] = birHakeimLocalToWorld(hall, s, t);
  return { id, mode, model: "robot", mesh: cityMesh(), at: [x, hall.platY + h / CITY_UNIT, z], heading: 0, turn: [1, 0], scale: 1, step: 0, ink: [1, 1, 1] };
};
const lit = (glow: number) => lightHall([body("traveller", 10, 5, 0), body("train", -20, 1.6, -0.768, "train"), body("walker below", 10, 5, -6.72),
  body("train outside", 60, 1.6, -0.768, "train")], map, glow).filter((item) => item.roomLight === 4).map((item) => item.id);

afterEach(() => { pinLook(null); noteLandmark(BIR_HAKEIM_HALL, "loading"); });

describe("the light in the hall of Bir-Hakeim", () => {
  it("lights the trains in the hall at any hour and its travellers after dusk, not the street below nor the line outside", () => {
    pinLook("detailed");
    expect(lit(0.5)).toEqual(["traveller", "train"]);
    expect(lit(0)).toEqual(["train"]);
  });

  it("changes nothing in the other looks or without the hall", () => {
    for (const look of ["current", "pixel"] as const) {
      pinLook(look);
      expect([...lit(1), ...lit(0)]).toEqual([]);
    }
    pinLook("detailed");
    noteLandmark(BIR_HAKEIM_HALL, "failed");
    expect(lit(1)).toEqual([]);
  });
});

describe("the ground under the hall", () => {
  const slabs = () => map.buildings.filter((b) => b.base > 0 && b.top < hall.platY && isParisBirHakeimViaductBlocker(map, b)).length;

  it("gives up the mapped fence and the thin slabs under the platforms in the Detailed look only", () => {
    const [x, z] = birHakeimLocalToWorld(hall, 20, -7), [fx, fz] = birHakeimLocalToWorld(hall, 20, -12);
    pinLook("detailed");
    expect(underBirHakeimHall(map, x, z)).toBe(true);
    expect(underBirHakeimHall(map, fx, fz)).toBe(false);
    expect(slabs()).toBe(2);
    for (const look of ["current", "pixel"] as const) {
      pinLook(look);
      expect(underBirHakeimHall(map, x, z)).toBe(false);
      expect(slabs()).toBe(0);
    }
  });
});
