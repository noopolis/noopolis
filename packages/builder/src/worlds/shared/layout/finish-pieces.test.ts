import { describe, expect, it } from "vitest";
import { citySolids } from "./city-solids.ts";
import { finishPieceBlocks } from "./finish-pieces.ts";
import type { InteriorFinish, InteriorPlace, PlanRoom } from "./interior-types.ts";
import { furnishHome } from "./plan-furnish-home.ts";

const ALTBAU: InteriorFinish = { stove: "#ece4d0" }, PLATTE: InteriorFinish = { wallUnit: "#5e3f2a" };
const room: PlanRoom = { type: "living", name: "Living room", people: [] };
const STRIP = 1.5;

// The gap between a point and a rectangle [l, r, n, f].
const gap = ([x, z]: readonly number[], [l, r, n, f]: readonly number[]): number =>
  Math.hypot(Math.max(l! - x!, 0, x! - r!), Math.max(n! - z!, 0, z! - f!));

describe("a typology's living-room pieces", () => {
  const rooms = [2.8, 3.4, 4.2, 4.8, 5.6, 7].flatMap((w) => [4.5, 5, 5.6, 6.4].flatMap((d) =>
    [-w / 2 + .8, 0, w / 2 - .8].map((door) => ({ w, d, door }))));

  for (const [name, finish] of [["Kachelofen", ALTBAU], ["Schrankwand", PLATTE]] as const)
    it(`stands the ${name} inside the room, clear of the door and of where people sit and stand`, () => {
      let stood = 0;
      for (const { w, d, door } of rooms) {
        const place: InteriorPlace = { id: "flat", kind: "house", use: "house", unitSites: [], plan: { floors: [] }, finish };
        const walk = { door: [door, d / 2] as [number, number], apron: .9 }, back = -d / 2, front = d / 2 - STRIP, m = citySolids();
        const furnished = furnishHome({ m, w, d, back, front }, place, room, { index: 0, i: 0, width: w, depth: d, front: STRIP, walk });
        const { stove, wallUnit } = finishPieceBlocks({ w, back, front }, finish, walk), block = stove ?? wallUnit;
        if (!block) continue;
        stood++;
        const [l, r, n, f] = block;
        expect(l).toBeGreaterThanOrEqual(-w / 2);
        expect(r).toBeLessThanOrEqual(w / 2);
        expect(n).toBeGreaterThanOrEqual(back);
        expect(f).toBeLessThanOrEqual(front);
        // The stove keeps to the corner away from the door; the wall unit to the left wall, behind the door's strip.
        if (stove && door) expect(Math.sign(l + r)).toBe(-Math.sign(door));
        if (wallUnit) expect(l + r).toBeLessThan(0);
        expect(gap(walk.door, block)).toBeGreaterThan(.9);
        for (const p of furnished?.homePlaces ?? []) expect(gap([p.at[0]!, p.at[2]!], block)).toBeGreaterThan(.2);
      }
      expect(stood).toBeGreaterThan(rooms.length / 2);
    });

  it("is drawn into the furnished living room", () => {
    for (const finish of [ALTBAU, PLATTE]) {
      const place: InteriorPlace = { id: "flat", kind: "house", use: "house", unitSites: [], plan: { floors: [] }, finish }, m = citySolids();
      furnishHome({ m, w: 5, d: 5.6, back: -2.8, front: 2.8 - STRIP }, place, room, { index: 0, i: 0, width: 5, depth: 5.6, front: STRIP });
      const hex = (finish.stove ?? finish.wallUnit)!, colour = "rgb(" + [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",") + ")";
      expect(m.faces.filter((face) => face.paint.css === colour).length).toBeGreaterThan(0);
    }
  });

  it("stands nothing for a finish without them", () => {
    expect(finishPieceBlocks({ w: 5, back: -3, front: 1.5 }, { tiles: "#ffffff" })).toEqual({});
  });
});
