import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { bedPillows, modernBedding } from "./city-beds.ts";
import { citySolids } from "./city-solids.ts";
import type { InteriorPlace, PlanRoom } from "./interior-types.ts";
import { furnishHome } from "./plan-furnish-home.ts";
import { passable } from "./plan-standing.ts";

const sleeper = (id: string): Person => ({
  id, name: id, role: "Resident", householdRole: "adult", teamIds: ["home"], tools: [], traits: [],
  story: "", goal: "", instructions: "", runtime: { name: "picoclaw" },
});

test("narrow two-person bedrooms narrow the double bed against the far wall so both sleepers can walk out past each other", () => {
  const place: InteriorPlace = { id: "home", kind: "house", use: "house", unitSites: [], plan: { floors: [] } };
  const room: PlanRoom = { type: "bedroom", name: "Bedroom", people: [sleeper("david"), sleeper("miriam")] };
  // Dimensions taken from Amsterdam's narrowest couple bedrooms (home-cohen 2.47x3.38, home-de-vries 2.23x3.39, home-van-dijk 2.20x3.53).
  const cases: [number, number, number][] = [
    [2.47, 3.38, 0.53],
    [2.23, 3.39, -0.41],
    [2.20, 3.53, -0.40],
  ];
  for (const [w, d, doorX] of cases) {
    const m = citySolids();
    const walk = { door: [doorX, d / 2] as [number, number], apron: 0.9 };
    const result = furnishHome({ m, w, d, back: -d / 2, front: d / 2 - 1.5 }, place, room, { index: 0, i: 0, width: w, depth: d, front: 1.5, walk });
    assert.ok(result, `${w}x${d} furnishes`);
    assert.equal(result.seats.length, 2);
    const [a, b] = result.seats;
    assert.ok(passable([a!.x, a!.z], [b!.x, b!.z], walk), `${w}x${d}: both sleepers have mutually passable exit paths`);
    for (const face of m.faces)
      for (const [x] of face.points)
        assert.ok(Math.abs(x!) <= w / 2 + 1e-6, `${w}x${d}: furniture stays inside walls (${x!.toFixed(2)} > ${(w / 2).toFixed(2)})`);
  }
});

test("a double bed keeps partners close on one mattress with two pillows", () => {
  const place: InteriorPlace = { id: "home", kind: "house", use: "house", unitSites: [], plan: { floors: [] } };
  const room: PlanRoom = { type: "bedroom", name: "Bedroom", people: [sleeper("ada"), sleeper("bo")] };
  const m = citySolids();
  const result = furnishHome({ m, w: 4, d: 4, back: -2, front: 1 }, place, room, { index: 0, i: 0, width: 4, depth: 4, front: 1 });
  const [a, b] = result!.beds!;
  assert.ok(a && b);
  assert.ok(b.at[0] - a.at[0] < .8, "pair within arm's reach");
  assert.equal(a.cover.id, b.cover.id);
  assert.ok(a.cover.width > 1.8);
  assert.ok(Math.abs((a.at[0] - a.cover.offset) - (b.at[0] - b.cover.offset)) < 1e-8);
});

test("a solo sleeper in a modern double bed lies on the open side with two pillows", () => {
  const place: InteriorPlace = { id: "home", kind: "house", use: "house", unitSites: [], plan: { floors: [] } };
  const room: PlanRoom = { type: "bedroom", name: "Bedroom", people: [sleeper("jonas")] };
  const m = citySolids();
  const result = furnishHome({ m, w: 3.4, d: 3.4, back: -1.7, front: 1.2 }, place, room, { index: 0, i: 0, width: 3.4, depth: 3.4, front: 1.2 });
  assert.ok(result?.beds?.length === 1);
  const bed = result.beds[0]!;
  assert.ok(bed.cover.width >= 1.2, "modern solo bedroom gets a double bed");
  assert.ok(Math.abs(bed.cover.offset) > .25, `solo sleeper lies on one side, not centered (offset=${bed.cover.offset})`);
  assert.equal(bed.cover.edge, Math.sign(bed.cover.offset));
  // Unkitted double bed also draws both pillows on opposite sides of the bed center.
  const plain = citySolids();
  bedPillows(plain, room, 0, 0, 1.35, modernBedding, false, true);
  const pillowFaces = plain.faces.filter(f => f.points.every(p => p[2]! < -.4));
  assert.ok(pillowFaces.some(f => f.points.every(p => p[0]! < 0)), "left pillow present");
  assert.ok(pillowFaces.some(f => f.points.every(p => p[0]! > 0)), "right pillow present");
});
