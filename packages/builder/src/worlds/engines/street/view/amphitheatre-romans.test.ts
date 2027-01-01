import { beforeAll, describe, expect, it } from "vitest";
import { setRenderLook } from "../../../core/index.ts";
import { standInCanvas } from "../../../core/canvas-test-support.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { framesOf, guest, holding, type HouseFrame } from "../../../shared/three/library/house-test-support.ts";
import { romansIn } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { amphitheatreSeats } from "../layout/pompeii-amphitheatre-seats.ts";
import { spectatorsAt } from "../layout/pompeii-amphitheatre-stands.ts";
import { AMPHITHEATRE, venueBuilding } from "../layout/pompeii-venue-schedule.ts";
import { seatAmphitheatre } from "./amphitheatre-romans.ts";

const map = cityMap("pompeii"), b = venueBuilding(map, AMPHITHEATRE)!, none = (): (() => boolean) => () => false;
// High over the middle of the house, looking down: every range lies in the picture.
const [x, , z] = amphitheatreSeats(map, b).reduce(([u, v, w], { at }, _, { length }) => [u + at[0] / length, v + at[1] / length, w + at[2] / length], [0, 0, 0] as [number, number, number]);
const camera = { right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale: 1, ox: 0, oy: 0, w: 4000, h: 4000, perspective: { eye: [x, 90, z], focal: 1200, near: .1, far: 2000 } } as unknown as SceneCamera;
const canvas = standInCanvas();
const houseAt = (minute: number): HouseFrame | undefined => { guest.now = undefined; seatAmphitheatre(map, minute, camera, none as never, () => {}, canvas); const { now } = guest as { now?: { figures: HouseFrame["walkers"] } }; return now && framesOf.get(now.figures); };
const far = { ...camera, perspective: { ...camera.perspective!, eye: [x, 900, z] } } as unknown as SceneCamera;
beforeAll(async () => {
  setRenderLook("detailed"); seatAmphitheatre(map, 905, far, none as never, () => {}, canvas);
  expect(guest.waiting, "from high over the city nothing is fetched").toBeFalsy(); expect(guest.library).toBeUndefined();
 setRenderLook("detailed"); while (!romansIn(() => {})) await new Promise((ok) => setTimeout(ok, 10));
  holding.set(canvas, guest.library!.data); }, 60_000);

describe("the house of the amphitheatre", () => {
  it("seats everybody the day knows once: on the seats or on the way", () => {
    for (const minute of [840, 905]) {
      const ids = new Set<number>(); let sellers = 0;
      spectatorsAt(map, b, minute, ({ index, sells }) => { if (sells) sellers++; else ids.add(index); });
      const { there, walkers, staged } = houseAt(minute)!, guests = walkers.filter(({ id }) => id.startsWith("amphitheatre.guest."));
      expect(there.reduce((n, is) => n + is, 0) + guests.length, String(minute)).toBe(ids.size);
      expect(walkers.length - guests.length - staged!.size).toBe(sellers);
    }
  });
  it("shows the pairs, umpires and horn players of the sand armed, and nobody else draws them", () => {
    const { walkers, staged } = houseAt(905)!, sand = walkers.filter(({ id }) => staged!.has(id));
    expect(staged!.size).toBe(sand.length); expect(sand.filter(({ id }) => id.includes(".gladiator.")).length).toBe(6); expect(sand).toHaveLength(6 + 3 + 4);
    for (const { id, bears, pose } of sand) { expect(bears!.wears.person.id, id).toMatch(/^roman-arms-[3-6]$/); expect(pose!.every(Number.isFinite), id).toBe(true); expect(bears!.pose.every(Number.isFinite), id).toBe(true); }
    expect(houseAt(869)!.staged!.size, "the procession").toBeGreaterThan(16);
  });
  it("is empty at night and hands nothing over", () => { expect(houseAt(180)).toBeUndefined(); });
  it("lets the seat of a guest lie on the step, whatever its height", () => {
    const { house } = houseAt(905)!, heights = new Map<string, number>();
    for (const { at: [u, v, w], step } of amphitheatreSeats(map, b)) heights.set([u, v - step, w].map((n) => n.toFixed(2)).join(), step);
    let found = 0;
    for (let i = 0; i < house.who.length; i++) {
      const step = heights.get([0, 1, 2].map((k) => house.at[i * 3 + k]!.toFixed(2)).join());
      if (step !== undefined) { found++; expect(house.sink![i]!).toBeCloseTo(.41 / M - step, 4); }
    }
    expect(found).toBeGreaterThan(house.who.length * .9);
  });
  it("asks for fewer full figures than the Colosseum", () => { expect(houseAt(905)!.house.most).toEqual([160, 700]); });
  it("shows few togas", () => {
    const { house, there } = houseAt(905)!, men = [...house.who].filter((_, i) => there[i]), toga = men.filter(({ person }) => person.id.startsWith("roman-toga-")).length / men.length;
    expect(toga).toBeGreaterThan(.02); expect(toga).toBeLessThan(.2);
  });
});
