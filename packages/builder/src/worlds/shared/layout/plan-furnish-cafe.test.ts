import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { robotSeatHeight } from "./robot-measures.ts";
import { citySolids } from "./city-solids.ts";
import type { PlanRoom } from "./interior-types.ts";
import { cafeTable, COUNTER_BACK, furnishCafe } from "./plan-furnish-cafe.ts";

const barista = (id: string): Person => ({
  id, name: id, role: "Barista", teamIds: ["cafe"], tools: [], traits: [],
  story: "", goal: "", instructions: "", runtime: { name: "picoclaw" },
});

const tops = (faces: ReturnType<typeof citySolids>["faces"]): number =>
  faces.filter((face) => face.points.length === 14).length;

test("a staffed cafe room gets a counter with its staff behind it, a lit menu bar, a bar with stools and tables", () => {
  const m = citySolids(), w = 7, d = 7;
  const room: PlanRoom = { type: "cafe", name: "Brewed Awakening", people: [barista("crema"), barista("max")] };
  const cafe = furnishCafe({ m, w, back: -d / 2, front: d / 2 - 1.2 }, room);
  assert.equal(cafe.label, "Brewed Awakening");
  assert.equal(cafe.seats.length, 2);
  for (const seat of cafe.seats) {
    assert.equal(seat.station, "counter");
    assert.ok(seat.z < -d / 2 + COUNTER_BACK - .6, "the staff stand behind the counter");
  }
  assert.ok(m.faces.some((face) => face.paint.emissive), "warm pendants hang over the counter");
  assert.ok(tops(m.faces) >= 2, `round tables fill the room (${tops(m.faces)})`);
  for (const face of m.faces) for (const [x, , z] of face.points) {
    assert.ok(Math.abs(x!) <= w / 2 + 1e-6, `furniture stays inside the side walls (${x})`);
    assert.ok(z! >= -d / 2 - 1e-6 && z! <= d / 2, `furniture stays inside the room (${z})`);
  }
});

test("a cafe room without staff is all tables, with no counter and no staff seats", () => {
  const m = citySolids();
  const cafe = furnishCafe({ m, w: 6.5, back: -2.5, front: 1.3 }, { type: "cafe", name: "Window seats", people: [] });
  assert.equal(cafe.seats.length, 0);
  assert.ok(tops(m.faces) >= 2);
  assert.ok(m.faces.some((face) => face.paint.emissive), "a warm pendant over each table");
});

test("a set table turns its chairs along its heading and hangs a lamp only when asked", () => {
  const along = citySolids(), across = citySolids(), lit = citySolids();
  cafeTable(along, 0, 0);
  cafeTable(across, 0, 0, Math.PI / 2);
  cafeTable(lit, 0, 0, 0, true);
  const span = (faces: typeof along.faces, axis: 0 | 2): number => Math.max(...faces.flatMap((f) => f.points.map((p) => Math.abs(p[axis]!))));
  assert.ok(span(along.faces, 0) > .75 && span(along.faces, 2) < .4, "chairs either side along x");
  assert.ok(span(across.faces, 2) > .75 && span(across.faces, 0) < .4, "turned a quarter, chairs either side along z");
  assert.ok(!along.faces.some((f) => f.paint.emissive) && lit.faces.some((f) => f.paint.emissive));
});

test("every bar stool puts the guest's pelvis on its leather top", () => {
  const m = citySolids();
  const cafe = furnishCafe({ m, w: 8, back: -4, front: 3 }, { type: "cafe", name: "Bar", people: [barista("max")] });
  const stools = cafe.guests.filter(p => p.seated && p.heading === Math.PI && p.at[0] < -4 + 1.2);
  assert.ok(stools.length > 0);
  for (const { at: [x, y, z] } of stools) {
    const top = m.faces.find(f => f.points.length === 10 && f.points.every(p => Math.abs(p[0]! - x) <= .201 && Math.abs(p[2]! - z) <= .201));
    assert.ok(top);
    assert.ok(Math.abs(top.points[0]![1]! - (y + robotSeatHeight)) < 1e-8);
  }
});

test("a barista built into the counter works beside the espresso machine, where the room sees it", () => {
  const m = citySolids(), w = 7, d = 7, counter = 4.6;
  const room: PlanRoom = { type: "cafe", name: "Brewed Awakening", people: [{ ...barista("crema"), stationary: true }, barista("max")] };
  const [maker, runner] = furnishCafe({ m, w, back: -d / 2, front: d / 2 - 1.2 }, room).seats;
  // The machine stands .43 m either side of .7 m in from the counter's left end; the maker's body is about .5 m wide.
  assert.ok(maker!.x - .25 > -counter / 2 + .7 + .43, `the maker stands clear of the machine (${maker!.x})`);
  assert.ok(Math.abs(runner!.x - counter / 2 + .6) < 1e-9, "the walking staff keep their place at the far end");
  const grinder = m.faces.filter((face) => face.paint.css === "rgb(46,49,51)" && face.points.every((p) => p[1]! > 1.2 && p[1]! < 1.8));
  assert.ok(grinder.length, "the grinder and the machine's dark top stand on the counter");
  for (const face of grinder) for (const [x] of face.points) assert.ok(Math.abs(x! - maker!.x) > .3, `nothing dark stands before the maker (${x})`);
});

test("the maker built into the counter stands clear behind it, and the runner walks behind it without squeezing", () => {
  const m = citySolids(), back = -3.5, room: PlanRoom = { type: "cafe", name: "Brewed Awakening", people: [{ ...barista("crema"), stationary: true }, barista("max")] };
  const [maker, runner] = furnishCafe({ m, w: 7, back, front: 2.3 }, room).seats;
  // The counter (its marble top the widest part) and the back bar, by their faces' depth either side of the staff.
  const zs = (y0: number, y1: number) => m.faces.filter((f) => f.points.every((p) => p[1]! >= y0 && p[1]! <= y1) && f.points.some((p) => Math.abs(p[0]!) > 2))
    .flatMap((f) => f.points.map((p) => p[2]!));
  const counterBack = Math.min(...zs(.9, 1.3).filter((z) => z > maker!.z)), backBar = Math.max(...zs(.1, 1.2).filter((z) => z < maker!.z));
  // Crema's widest part is its collar, .34 model units at 1.5 m a unit: .255 m before its middle.
  assert.ok(counterBack - (maker!.z + .255) >= .1, `Crema stands ${(counterBack - maker!.z - .255).toFixed(2)} m clear of the counter`);
  assert.ok(counterBack - backBar >= .9 - 1e-9, `a .9 m walk behind the counter (${(counterBack - backBar).toFixed(2)} m)`);
  assert.equal(runner!.z, maker!.z, "both stand on one line in that walk");
});
