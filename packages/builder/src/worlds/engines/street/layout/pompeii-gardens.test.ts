// Guards for the Pompeii peristyle gardens (pilot: House of the Golden Cupids, VI.16.7): footprint, one garden per space,
// click access, attested features with their basis, variation between houses, and no change outside the pilot.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { pointInRing, type Point2 } from "../../../shared/layout/index.ts";
import { around, contains, holds, inset, overlaps } from "./ancient-garden-geometry.ts";
import { planGarden } from "./ancient-garden-layout.ts";
import type { GardenInput, GardenPlan, Rect } from "./ancient-garden-types.ts";
import { cityMap } from "./city-map-data.ts";
import { nearestOnRing } from "./city-map-plane.ts";
import { gardenInput, gardenSpaces, GOLDEN_CUPIDS, RENDERED_GARDEN_HOUSES } from "./pompeii-garden-houses.ts";
import { gardenOwnedRooms, pompeiiGardenLabels, pompeiiGardens } from "./pompeii-garden-kit.ts";
import { GOLDEN_CUPIDS_FEATURES, GOLDEN_CUPIDS_OSCILLA, GOLDEN_CUPIDS_PINAKES } from "./pompeii-garden-records.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { pompeiiHouse, type PompeiiHouse } from "./pompeii-house-plan.ts";

const map = cityMap("pompeii");
const houseById = (id: string): PompeiiHouse => {
  const b = map.buildings.find((lot) => pompeiiHouse(lot)?.id === id);
  assert.ok(b, `missing building for ${id}`);
  return pompeiiHouse(b)!;
};
const pilot = (): { plan: PompeiiHouse; garden: GardenPlan } => {
  const plan = houseById(GOLDEN_CUPIDS), garden = pompeiiGardens(plan)[0];
  assert.ok(garden, "the Golden Cupids peristyle has a garden");
  return { plan, garden };
};
const bounds = (p: readonly Point2[]): Rect => [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))];

test("every bed, plant, path, basin and piece lies inside the garden court, outside the portico walk and its wall", () => {
  const { plan, garden } = pilot();
  const room = plan.rooms.find((r) => r.id === "f")!;
  const walkClear = inset(garden.court, .2);
  for (const bed of garden.beds) assert.ok(contains(walkClear, bounds(bed.ring)), bed.id);
  for (const p of garden.plants) assert.ok(contains(walkClear, around(p.at, p.radius * .5)), p.id);
  for (const p of garden.paths) assert.ok(contains(garden.court, p.rect), p.id);
  for (const b of garden.basins) assert.ok(contains(walkClear, [b.rect[0] - b.rim, b.rect[1] + b.rim, b.rect[2] - b.rim, b.rect[3] + b.rim]), b.id);
  for (const piece of garden.pieces) {
    if (piece.mount === "free") assert.ok(contains(walkClear, piece.footprint), piece.id);
    else if (piece.mount === "hung") {
      const [l, r, a, b] = garden.court;
      assert.ok(Math.min(Math.abs(piece.at[0] - l), Math.abs(piece.at[0] - r), Math.abs(piece.at[1] - a), Math.abs(piece.at[1] - b)) < .01, `${piece.id} hangs on the colonnade line`);
    } else assert.ok(nearestOnRing(piece.at, room.ring).distance < .05, `${piece.id} sits on the room wall`);
  }
  assert.ok(garden.plants.length > 20 && garden.beds.length >= 3, "a planted garden, not a token one");
});

test("the drawn garden lies inside the room and keeps the court's own edge clear", () => {
  const { plan, garden } = pilot();
  const mesh = pompeiiHouseMesh(plan, true), id = plan.id + "/f/garden/";
  const room = plan.rooms.find((r) => r.id === "f")!;
  const wallPieces = garden.pieces.filter((p) => p.mount !== "free");
  for (const part of ["floor", "water", "beds", "plants", "sculpture"]) {
    const owner = mesh.owners.get(id + part);
    assert.ok(owner && owner.faces.length > 0, `${part} is drawn`);
    for (const face of owner.faces) {
      const cx = face.points.reduce((s, p) => s + p[0]!, 0) / face.points.length, cz = face.points.reduce((s, p) => s + p[2]!, 0) / face.points.length;
      assert.ok(pointInRing([cx, cz], room.ring), `${part} face inside the peristyle room`);
      if (part !== "sculpture" || !wallPieces.some((p) => Math.hypot(p.at[0] - cx, p.at[1] - cz) < .5)) {
        assert.ok(holds(inset(garden.court, -.1), [cx, cz]), `${part} face inside the court (${cx.toFixed(2)}, ${cz.toFixed(2)})`);
      }
    }
  }
});

test("one garden per space: no ground is planted twice across the peristyle and garden room types", () => {
  let checked = 0, nested = 0;
  for (const b of map.buildings) {
    const plan = pompeiiHouse(b);
    if (!plan) continue;
    const spaces = gardenSpaces(plan);
    for (let i = 0; i < spaces.length; i++) for (let j = i + 1; j < spaces.length; j++) {
      assert.ok(!overlaps(spaces[i]!.opening, spaces[j]!.opening), `${plan.id}: ${spaces[i]!.room.id} and ${spaces[j]!.room.id} overlap`);
    }
    if (plan.rooms.some((r) => r.use === "peristyle" && r.holes?.length)) nested++;
    checked++;
  }
  assert.ok(checked > 500 && nested >= 1, `checked ${checked} plans, ${nested} with a nested garden`);
  // The pilot's old planting is gone: the new garden owns the space and the base slab and beds are not drawn under it.
  const { plan } = pilot();
  assert.ok(gardenOwnedRooms(plan).has("f"));
  const court = pompeiiHouseMesh(plan, true).owners.get(plan.id + "/f/court");
  assert.ok(court && !court.faces.some((f) => f.paint.css === "rgb(101,115,62)"), "no base lawn slab under the new garden");
});

test("door and click access: every door of the peristyle reaches every other, the pool walk and the stair axis", () => {
  const { plan, garden } = pilot();
  const room = plan.rooms.find((r) => r.id === "f")!, step = .2;
  const [l, r, a, b] = bounds(room.ring);
  const nx = Math.ceil((r - l) / step) + 1, nz = Math.ceil((b - a) / step) + 1;
  const obstacles: Rect[] = [
    ...garden.beds.map((bed) => bed.rect),
    ...garden.basins.map((x): Rect => [x.rect[0] - x.rim, x.rect[1] + x.rim, x.rect[2] - x.rim, x.rect[3] + x.rim]),
    ...garden.pieces.filter((p) => p.mount === "free").map((p) => p.footprint),
    ...garden.plants.filter((p) => p.cls === "tree").map((p) => around(p.at, .12)),
  ];
  const [cl, cr, ca, cb] = garden.court, dx = cr - cl, dz = cb - ca;
  // Columns on the colonnade line, with the same rounding the peristyle kit uses.
  const nZ = Math.max(2, Math.min(12, Math.round(dz / 2.6))), nX = Math.max(2, Math.min(10, Math.round(dx / 2.6)));
  for (const u of [cl, cr]) for (let i = 0; i <= nZ; i++) obstacles.push(around([u, ca + dz * i / nZ], .26));
  for (const v of [ca, cb]) for (let i = 1; i < nX; i++) obstacles.push(around([cl + dx * i / nX, v], .26));
  const open = (x: number, z: number): boolean => pointInRing([x, z], room.ring) && !obstacles.some((o) => holds(o, [x, z]));
  const cell = ([x, z]: Point2): [number, number] => [Math.round((x - l) / step), Math.round((z - a) / step)];
  const seen = new Set<number>(), key = (i: number, j: number): number => i * nz + j;
  const doors = plan.doors.filter(([from, to]) => from === "f" || to === "f");
  assert.ok(doors.length >= 8, `${doors.length} doors open on the peristyle`);
  // A door sits on the room wall: start from the nearest open cell inside the room.
  const near = ([, , x, z]: (typeof doors)[number]): [number, number] => {
    const [ci, cj] = cell([x, z]);
    for (let rad = 0; rad < 8; rad++) for (let i = ci - rad; i <= ci + rad; i++) for (let j = cj - rad; j <= cj + rad; j++) {
      if (open(l + i * step, a + j * step)) return [i, j];
    }
    throw new Error("door has no open cell");
  };
  const queue = [near(doors[0]!)];
  seen.add(key(...queue[0]!));
  for (let q = 0; q < queue.length; q++) {
    const [i, j] = queue[q]!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di!, nj = j + dj!;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= nz || seen.has(key(ni, nj)) || !open(l + ni * step, a + nj * step)) continue;
      seen.add(key(ni, nj));
      queue.push([ni, nj]);
    }
  }
  for (const d of doors) assert.ok(seen.has(key(...near(d))), `door ${d[0]}-${d[1]} reaches the first door`);
  const targets: Point2[] = [[(cl + cr) / 2, (ca + cb) / 2], [(cl + cr) / 2, cb - 1], [cr - .6, ca + .6], [cl + .6, cb - .6]];
  for (const t of targets) assert.ok(seen.has(key(...near(["", "", t[0], t[1], 0]))), `court point ${t.map((v) => v.toFixed(1))} is reachable`);
  // No planting stands on a door, and the stair axis carries no tall plant.
  for (const d of doors) for (const o of obstacles) assert.ok(!holds(inflateRect(o, .1), [d[2], d[3]]), `no planting on door ${d[0]}-${d[1]}`);
  assert.ok(garden.lanes.length >= 2);
  for (const p of garden.plants) if (p.height > .7) for (const lane of garden.lanes) assert.ok(!overlaps(lane, around(p.at, p.radius)), p.id);
});
const inflateRect = ([l, r, a, b]: Rect, d: number): Rect => [l - d, r + d, a - d, b + d];

test("attested features of the Golden Cupids are present, each labelled with its basis and a full record", () => {
  const { garden } = pilot();
  assert.ok(garden.basins.some((x) => x.id === "pool" && x.provenance.basis === "attested"), "pool");
  assert.ok(garden.paths.some((p) => p.id === "gutter" && p.provenance.basis === "attested"), "gutter with lead pipe");
  for (const id of ["boy-statuette", "dog-boar", "dog-bird", "satyr-relief-post", "sundial", "bust-poppaeus", "herm-a", "herm-b"]) {
    assert.ok(garden.pieces.some((p) => p.id === id), id);
  }
  assert.ok(garden.pieces.filter((p) => p.kind === "oscillum" || p.kind === "mask").length >= 7, "oscilla and masks hang between columns");
  assert.ok(garden.pieces.filter((p) => p.kind === "pinax" && p.mount === "wall").length >= 3, "pinakes sit in the south wall");
  const all = [...GOLDEN_CUPIDS_FEATURES, ...GOLDEN_CUPIDS_OSCILLA, ...GOLDEN_CUPIDS_PINAKES];
  for (const f of all) {
    assert.ok(["attested", "reconstructed", "hypothesis"].includes(f.provenance.basis), f.id);
    assert.ok(f.provenance.source.length > 10, `${f.id} names its source`);
    for (const [field, value] of Object.entries(f.record ?? {})) assert.ok(String(value).length > 0, `${f.id} record field ${field}`);
    assert.ok(f.record, `${f.id} has a record`);
  }
  assert.equal(garden.apron?.provenance.basis, "hypothesis", "the stair forecourt is marked as a hypothesis");
  for (const bed of garden.beds) assert.equal(bed.provenance.basis, "reconstructed");
  for (const p of garden.plants) assert.ok(p.provenance.basis === "reconstructed" && (p.provenance.note ?? "").length > 3, p.id);
  const labels = pompeiiGardenLabels(houseById(GOLDEN_CUPIDS)).map((x) => x.name).join("|");
  for (const word of ["attested", "reconstructed", "hypothesis"]) assert.ok(labels.includes(word), `viewer label says ${word}`);
});

test("recorded positions are kept: the boy in the north-east corner, animals on the south side, the bust in the third gap from the south-west", () => {
  const { garden } = pilot();
  const [l, r, a, b] = garden.court, mx = (l + r) / 2, mz = (a + b) / 2, at = (id: string): Point2 => garden.pieces.find((p) => p.id === id)!.at;
  assert.ok(at("boy-statuette")[0] > mx && at("boy-statuette")[1] < mz, "NE corner");
  assert.ok(at("dog-boar")[0] < mx && at("dog-bird")[0] < mx, "south side");
  assert.ok(at("satyr-relief-post")[0] < mx && at("satyr-relief-post")[1] < mz, "SE corner");
  const nZ = Math.max(2, Math.min(12, Math.round((b - a) / 2.6))), third = a + (b - a) * (nZ - 2.5) / nZ;
  assert.ok(Math.abs(at("bust-poppaeus")[1] - third) < .05, "third gap of the south portico counted from the west end");
  assert.ok(at("sundial")[0] > mx, "near the north portico");
});

test("two other documented houses get different layouts, and only the pilot house changes", () => {
  const plans = (id: string): GardenPlan[] => {
    const plan = houseById(id);
    return gardenSpaces(plan).map((s) => planGarden(gardenInput(plan, s)));
  };
  const sig = (g: GardenPlan): string => JSON.stringify([g.wealth, g.mode, g.court.map((v) => Math.round(v)), g.beds.length, g.plants.length, g.basins.length, g.pieces.length, g.beds.map((x) => x.shape)]);
  const gardens: Record<string, GardenPlan[]> = { pilot: plans(GOLDEN_CUPIDS), vettii: plans("r6-i15-p1"), faun: plans("r6-i12-p2"), ceii: plans("r1-i6-p15") };
  const sigs = Object.entries(gardens).flatMap(([name, list]) => list.map((g) => [name + "/" + g.id, sig(g)] as const));
  assert.equal(new Set(sigs.map(([, s]) => s)).size, sigs.length, "every garden has its own layout: " + sigs.map(([n]) => n).join(", "));
  assert.deepEqual(planGarden(gardenInput(houseById("r6-i15-p1"), gardenSpaces(houseById("r6-i15-p1"))[0]!)), gardens.vettii![0], "deterministic");
  // No render change outside the pilot: the other houses own no garden room and draw no garden tags.
  for (const id of ["r6-i15-p1", "r6-i12-p2", "r1-i6-p15", "r6-i8-p5"]) {
    const plan = houseById(id);
    assert.ok(!RENDERED_GARDEN_HOUSES.has(id) && gardenOwnedRooms(plan).size === 0 && pompeiiGardens(plan).length === 0, id);
    const mesh = pompeiiHouseMesh(plan, true);
    assert.ok(![...mesh.owners.keys()].some((k) => k.includes("/garden/")), `${id} draws the base garden`);
  }
  const out = process.env["GARDEN_DUMP"];
  if (out) writeFileSync(out, JSON.stringify(Object.fromEntries(Object.entries(gardens).map(([k, list]) => [k, list.map((g) => ({
    id: g.id, kind: g.kind, mode: g.mode, wealth: g.wealth, court: g.court, beds: g.beds.map((x) => ({ shape: x.shape, row: x.row, rect: x.rect })),
    plants: g.plants.length, species: Object.fromEntries([...new Set(g.plants.map((p) => p.species))].map((s) => [s, g.plants.filter((p) => p.species === s).length])),
    basins: g.basins.map((x) => ({ id: x.id, rect: x.rect, basis: x.provenance.basis })), pieces: g.pieces.map((p) => ({ id: p.id, kind: p.kind, mount: p.mount, at: p.at, basis: p.provenance.basis })),
    apron: g.apron && { rect: g.apron.rect, basis: g.apron.provenance.basis },
  }))])), null, 1));
});

test("V1 variation on one court: documented houses differ by their own inputs, not only by court size", () => {
  const court: GardenInput["court"] = [-6, 6, -7, 7];
  const ring: GardenInput["ring"] = [[-8, -9], [8, -9], [8, 9], [-8, 9]];
  const sig = (g: GardenPlan): string => JSON.stringify([
    g.beds.map((b) => [b.shape, b.row, b.rect.map((v) => Math.round(v * 10))]),
    g.plants.map((p) => [p.species, p.at.map((v) => Math.round(v * 10))]),
    g.pieces.map((p) => p.id),
    g.basins.map((b) => b.rect.map((v) => Math.round(v * 10))),
  ]);
  const normalised = (plotId: string, room: string): GardenPlan => {
    const plan = houseById(plotId), space = gardenSpaces(plan).find((s) => s.room.id === room || s.room.use === room);
    assert.ok(space, plotId + "/" + room);
    return planGarden({ ...gardenInput(plan, space), court, ring, doors: [] });
  };
  const set: Record<string, GardenPlan> = {
    cupids: normalised(GOLDEN_CUPIDS, "f"), vettii: normalised("r6-i15-p1", "l"), faun36: normalised("r6-i12-p2", "36"),
    faun39: normalised("r6-i12-p2", "39"), ceii: normalised("r1-i6-p15", "h"),
  };
  const sigs = Object.entries(set).map(([k, g]) => [k, sig(g)] as const);
  assert.equal(new Set(sigs.map(([, s]) => s)).size, sigs.length, "layouts on an identical court: " + sigs.map(([k]) => k).join(","));
  const cupids = gardenInput(houseById(GOLDEN_CUPIDS), gardenSpaces(houseById(GOLDEN_CUPIDS))[0]!);
  const base: GardenInput = { ...cupids, court, ring, doors: [] };
  assert.notEqual(sig(planGarden(base)), sig(planGarden({ ...base, wealth: "modest" })), "wealth matters");
  assert.notEqual(sig(planGarden(base)), sig(planGarden({ ...base, mode: "production" })), "use matters");
  assert.notEqual(sig(planGarden(base)), sig(planGarden({ ...base, features: [] })), "attested features matter");
  assert.notEqual(sig(planGarden({ ...base, features: [] })), sig(planGarden({ ...base, features: [], seed: "another-house" })), "the house seed matters");
});

test("V2 overlap: a peristyle and a garden room whose openings overlap yield one garden space", () => {
  const plan = houseById(GOLDEN_CUPIDS), f = plan.rooms.find((r) => r.id === "f")!;
  const twin = { ...f, id: "zz", use: "garden" as const };
  const clone = { ...plan, rooms: [...plan.rooms, twin] } as PompeiiHouse;
  const spaces = gardenSpaces(clone).filter((s) => s.room.id === "f" || s.room.id === "zz");
  assert.equal(spaces.length, 1, "one garden for the overlapping pair");
});

test("V3 overlap: the dropped room of an overlapping pair draws no base planting under the new garden", () => {
  const plan = houseById(GOLDEN_CUPIDS), f = plan.rooms.find((r) => r.id === "f")!;
  const clone = { ...plan, rooms: [...plan.rooms, { ...f, id: "zz", use: "garden" as const }] } as PompeiiHouse;
  const mesh = pompeiiHouseMesh(clone, true);
  const lawn = (mesh.owners.get(plan.id + "/zz/court")?.faces ?? []).filter((x) => /rgb\(10[0-9],11[0-9],6[0-9]\)|#647340|#65733e/i.test(x.paint.css));
  assert.equal(lawn.length, 0, "no base lawn from the dropped room (" + lawn.length + " faces)");
});
