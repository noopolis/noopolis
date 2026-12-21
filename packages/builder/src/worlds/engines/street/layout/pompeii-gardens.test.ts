// Citywide guards for Pompeii peristyle and garden rooms: footprint, portico walk, click access, one garden per space
// (V2/V3), no base lawn slab under any new garden, documented attested features with 11-field records, variation (V1),
// modest kitchen gardens, and far-shell LOD drop.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { pointInRing, type Point2 } from "../../../shared/layout/index.ts";
import { around, contains, holds, inset, overlaps } from "./ancient-garden-geometry.ts";
import { planGarden } from "./ancient-garden-layout.ts";
import type { GardenInput, GardenPlan, Rect } from "./ancient-garden-types.ts";
import { cityMap } from "./city-map-data.ts";
import { nearestOnRing } from "./city-map-plane.ts";
import { POMPEII_HOSPITIA_SPECS } from "./pompeii-food-trade-data.ts";
import { GARDEN_SPECS, gardenInput, gardenSpaces, GOLDEN_CUPIDS } from "./pompeii-garden-houses.ts";
import { gardenOwnedRooms, pompeiiGardenLabels, pompeiiGardens } from "./pompeii-garden-kit.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { pompeiiHouse, type PompeiiHouse } from "./pompeii-house-plan.ts";

const map = cityMap("pompeii");
const houseById = (id: string): PompeiiHouse => {
  const b = map.buildings.find((lot) => pompeiiHouse(lot)?.id === id);
  assert.ok(b, `missing building for ${id}`);
  return pompeiiHouse(b)!;
};
const bounds = (p: readonly Point2[]): Rect => [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))];
const inflateRect = ([l, r, a, b]: Rect, d: number): Rect => [l - d, r + d, a - d, b + d];

test("citywide footprint: every bed, plant, path, basin and piece across all Pompeii gardens lies inside its court", () => {
  let housesWithGardens = 0, totalGardens = 0;
  for (const b of map.buildings) {
    const plan = pompeiiHouse(b);
    if (!plan) continue;
    const paved = new Set(POMPEII_HOSPITIA_SPECS[plan.id]?.yardRooms ?? []);
    const gardens = pompeiiGardens(plan);
    if (gardens.length) housesWithGardens++;
    for (const garden of gardens) {
      totalGardens++;
      const roomId = garden.id.split("/")[1]!;
      assert.ok(!paved.has(roomId), `${garden.id} must not plant over a hospitium wagon yard`);
      const room = plan.rooms.find((r) => r.id === roomId)!;
      const walkClear = inset(garden.court, .1);
      for (const bed of garden.beds) assert.ok(contains(walkClear, bounds(bed.ring)), `${garden.id} ${bed.id}`);
      for (const p of garden.plants) assert.ok(contains(garden.court, around(p.at, p.radius * .35)), `${garden.id} ${p.id}`);
      for (const p of garden.paths) assert.ok(contains(garden.court, p.rect), `${garden.id} ${p.id}`);
      for (const bs of garden.basins) assert.ok(contains(garden.court, [bs.rect[0] - bs.rim, bs.rect[1] + bs.rim, bs.rect[2] - bs.rim, bs.rect[3] + bs.rim]), `${garden.id} ${bs.id}`);
      for (const piece of garden.pieces) {
        if (piece.mount === "free") assert.ok(contains(walkClear, piece.footprint), `${garden.id} ${piece.id}`);
        else if (piece.mount === "hung") {
          const [l, r, a, b2] = garden.court;
          assert.ok(Math.min(Math.abs(piece.at[0] - l), Math.abs(piece.at[0] - r), Math.abs(piece.at[1] - a), Math.abs(piece.at[1] - b2)) < .02, `${garden.id} ${piece.id}`);
        } else assert.ok(nearestOnRing(piece.at, room.ring).distance < .05, `${garden.id} ${piece.id}`);
      }
    }
  }
  assert.ok(totalGardens >= 415 && housesWithGardens >= 340, `scaled to ${totalGardens} gardens in ${housesWithGardens} houses`);
  // Praedia of Julia Felix great peristyle (r2-i4-p3/9, 3385 m2) is rescued by fallbackCourtOpening.
  const jf = pompeiiGardens(houseById("r2-i4-p3")).find((g) => g.id === "r2-i4-p3/9");
  assert.ok(jf && jf.beds.length >= 2 && jf.basins.some((b) => b.id === "jf-euripus"), "Julia Felix peristyle 9 planted");
});

test("drawn gardens lie inside their rooms and drop to cheap far shell when detail is false", () => {
  for (const [id, roomId] of [[GOLDEN_CUPIDS, "f"], ["r6-i15-p1", "l"], ["r6-i12-p2", "36"], ["r9-i13-p1", "cc"], ["r1-i21-p2", "12"]] as const) {
    const plan = houseById(id), garden = pompeiiGardens(plan).find((g) => g.id === `${id}/${roomId}`)!;
    const room = plan.rooms.find((r) => r.id === roomId)!;
    const mesh = pompeiiHouseMesh(plan, true), prefix = `${id}/${roomId}/garden/`;
    const wallPieces = garden.pieces.filter((p) => p.mount !== "free");
    for (const part of ["floor", "beds", "plants"]) {
      const owner = mesh.owners.get(prefix + part);
      assert.ok(owner && owner.faces.length > 0, `${prefix}${part} is drawn`);
      for (const face of owner.faces) {
        const cx = face.points.reduce((s, p) => s + p[0]!, 0) / face.points.length, cz = face.points.reduce((s, p) => s + p[2]!, 0) / face.points.length;
        assert.ok(pointInRing([cx, cz], room.ring), `${prefix}${part} inside room`);
        if (!wallPieces.some((p) => Math.hypot(p.at[0] - cx, p.at[1] - cz) < .5)) {
          assert.ok(holds(inset(garden.court, -.15), [cx, cz]), `${prefix}${part} inside court`);
        }
      }
    }
    const far = pompeiiHouseMesh(plan, false);
    assert.ok(![...far.owners.keys()].some((k) => k.includes("/garden/")), `${id} far shell drops detail plants`);
  }
});

test("no double planting across all plans, and no base lawn slab under any new garden", () => {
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
  assert.ok(checked > 500 && nested >= 1, `checked ${checked} plans, ${nested} with nested gardens`);
  for (const [id, roomId] of [[GOLDEN_CUPIDS, "f"], ["r6-i15-p1", "l"], ["r6-i12-p2", "36"], ["r1-i6-p15", "h"], ["r9-i13-p1", "cc"], ["r1-i21-p2", "12"]] as const) {
    const plan = houseById(id);
    assert.ok(gardenOwnedRooms(plan).has(roomId), `${id}/${roomId} garden owned`);
    const court = pompeiiHouseMesh(plan, true).owners.get(`${id}/${roomId}/court`);
    const lawn = (court?.faces ?? []).filter((f) => /rgb\(10[0-9],11[0-9],6[0-9]\)|#647340|#65733e/i.test(f.paint.css));
    assert.equal(lawn.length, 0, `${id}/${roomId} has no base lawn slab under new garden`);
  }
});

test("citywide door and sightline clearance, plus BFS walkability on documented peristyles", () => {
  for (const b of map.buildings) {
    const plan = pompeiiHouse(b);
    if (!plan) continue;
    for (const g of pompeiiGardens(plan)) {
      const roomId = g.id.split("/")[1]!;
      const doors = plan.doors.filter(([from, to]) => from === roomId || to === roomId);
      const obstacles: Rect[] = [
        ...g.beds.map((bed) => bed.rect),
        ...g.basins.map((x): Rect => [x.rect[0] - x.rim, x.rect[1] + x.rim, x.rect[2] - x.rim, x.rect[3] + x.rim]),
        ...g.pieces.filter((p) => p.mount === "free").map((p) => p.footprint),
      ];
      for (const d of doors) for (const o of obstacles) {
        assert.ok(!holds(inflateRect(o, .05), [d[2], d[3]]), `${g.id} no planting on door ${d[0]}-${d[1]}`);
      }
      for (const p of g.plants) if (p.height > .7) for (const lane of g.lanes) {
        assert.ok(!overlaps(lane, around(p.at, p.radius)), `${g.id} ${p.id} clears sightline lane`);
      }
    }
  }
  // Full 0.2 m grid BFS portico walkability on key documented houses.
  for (const [id, roomId] of [[GOLDEN_CUPIDS, "f"], ["r6-i15-p1", "l"], ["r6-i12-p2", "36"], ["r9-i13-p1", "cc"], ["r1-i6-p15", "h"]] as const) {
    const plan = houseById(id), garden = pompeiiGardens(plan).find((g) => g.id === `${id}/${roomId}`)!;
    const room = plan.rooms.find((r) => r.id === roomId)!, step = .2;
    const [l, r, a, b2] = bounds(room.ring);
    const nx = Math.ceil((r - l) / step) + 1, nz = Math.ceil((b2 - a) / step) + 1;
    const obstacles: Rect[] = [
      ...garden.beds.map((bed) => bed.rect),
      ...garden.basins.map((x): Rect => [x.rect[0] - x.rim, x.rect[1] + x.rim, x.rect[2] - x.rim, x.rect[3] + x.rim]),
      ...garden.pieces.filter((p) => p.mount === "free").map((p) => p.footprint),
      ...garden.plants.filter((p) => p.cls === "tree").map((p) => around(p.at, .12)),
    ];
    const [cl, cr, ca, cb] = garden.court, dx = cr - cl, dz = cb - ca;
    if (garden.kind === "peristyle") {
      const nZ = Math.max(2, Math.min(12, Math.round(dz / 2.6))), nX = Math.max(2, Math.min(10, Math.round(dx / 2.6)));
      for (const u of [cl, cr]) for (let i = 0; i <= nZ; i++) obstacles.push(around([u, ca + dz * i / nZ], .26));
      for (const v of [ca, cb]) for (let i = 1; i < nX; i++) obstacles.push(around([cl + dx * i / nX, v], .26));
    }
    const open = (x: number, z: number): boolean => pointInRing([x, z], room.ring) && !obstacles.some((o) => holds(o, [x, z]));
    const cell = ([x, z]: Point2): [number, number] => [Math.round((x - l) / step), Math.round((z - a) / step)];
    const seen = new Set<number>(), key = (i: number, j: number): number => i * nz + j;
    const doors = plan.doors.filter(([from, to]) => from === roomId || to === roomId);
    const near = (x: number, z: number): [number, number] => {
      const [ci, cj] = cell([x, z]);
      for (let rad = 0; rad < 8; rad++) for (let i = ci - rad; i <= ci + rad; i++) for (let j = cj - rad; j <= cj + rad; j++) {
        if (open(l + i * step, a + j * step)) return [i, j];
      }
      throw new Error(`${id}/${roomId} point has no open cell`);
    };
    const queue = [near(doors[0]![2], doors[0]![3])];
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
    for (const d of doors) assert.ok(seen.has(key(...near(d[2], d[3]))), `${id}/${roomId} door ${d[0]}-${d[1]} reachable`);
  }
});

test("attested features of every documented garden are present, labelled, and carry full 11-field records", () => {
  for (const [plotId, rooms] of Object.entries(GARDEN_SPECS)) {
    const plan = houseById(plotId), gardens = pompeiiGardens(plan);
    const labels = pompeiiGardenLabels(plan).map((x) => x.name).join("|");
    assert.ok(labels.length > 0, `${plotId} has viewer labels`);
    for (const [roomKey, spec] of Object.entries(rooms)) {
      for (const f of spec.features ?? []) {
        assert.ok(["attested", "reconstructed", "hypothesis"].includes(f.provenance.basis), `${plotId}/${f.id}`);
        assert.ok(f.provenance.source.length > 10, `${plotId}/${f.id} names source`);
        assert.ok(f.record, `${plotId}/${f.id} has 11-field record`);
        for (const [field, val] of Object.entries(f.record)) assert.ok(String(val).length > 0, `${plotId}/${f.id}.${field}`);
      }
      const g = gardens.find((x) => x.id === `${plotId}/${roomKey}` || roomKey === "garden");
      assert.ok(g, `${plotId}/${roomKey} planned`);
    }
  }
  // Polybius: NW fig cavity, 5 more large cavities, east/south small cavities attested; generic beds and other species reconstructed.
  const polybius = pompeiiGardens(houseById("r9-i13-p1"))[0]!;
  assert.equal(polybius.mode, "reused");
  const figNw = polybius.plants.find((p) => p.id === "polybius-fig-nw");
  assert.ok(figNw && figNw.species === "fig" && figNw.staked && figNw.provenance.basis === "attested", "Polybius NW fig attested");
  assert.equal(polybius.plants.filter((p) => p.id.startsWith("polybius-cavity-") && p.provenance.basis === "attested").length, 5, "5 large cavities");
  assert.equal(polybius.plants.filter((p) => p.id.startsWith("polybius-edge-") && p.provenance.basis === "attested").length, 6, "east/south small cavities");
  for (const bed of polybius.beds) assert.equal(bed.provenance.basis, "reconstructed", "Polybius generic beds reconstructed");
  for (const p of polybius.plants) if (!p.id.startsWith("polybius-")) assert.equal(p.provenance.basis, "reconstructed", `Polybius filler ${p.id} reconstructed`);
  const fugitives = pompeiiGardens(houseById("r1-i21-p2"))[0]!;
  assert.equal(fugitives.mode, "production");
  assert.equal(fugitives.cropKind, "vineyard");
  assert.ok(fugitives.plants.some((p) => p.species === "vine"), "Fugitives staked vines");
  const cupids = pompeiiGardens(houseById(GOLDEN_CUPIDS))[0]!;
  const [l, r, a, b2] = cupids.court, mx = (l + r) / 2, mz = (a + b2) / 2;
  const at = (id: string): Point2 => cupids.pieces.find((p) => p.id === id)!.at;
  assert.ok(at("boy-statuette")[0] > mx && at("boy-statuette")[1] < mz, "Golden Cupids boy NE corner");
  assert.ok(at("dog-boar")[0] < mx && at("dog-bird")[0] < mx, "Golden Cupids animals south side");
  assert.ok(at("satyr-relief-post")[0] < mx && at("satyr-relief-post")[1] < mz, "Golden Cupids relief post SE corner");
});

test("cutaway garden labels are unique for House of the Faun and every Pompeii house", () => {
  const faunLabels = pompeiiGardenLabels(houseById("r6-i12-p2")).map((l) => l.name);
  assert.ok(faunLabels.length >= 3, "Faun emits labels for both peristyles");
  assert.equal(new Set(faunLabels).size, faunLabels.length, "Faun garden labels unique: " + faunLabels.join(", "));
  for (const b of map.buildings) {
    const plan = pompeiiHouse(b);
    if (!plan) continue;
    const names = pompeiiGardenLabels(plan).map((l) => l.name);
    assert.equal(new Set(names).size, names.length, `${plan.id} garden labels unique`);
  }
});

test("same-size generated recon houses get distinct structural layouts", () => {
  const structSig = (g: GardenPlan): string => JSON.stringify([
    g.beds.map((b) => [b.shape, Math.round((b.rect[1] - b.rect[0]) * 5), Math.round((b.rect[3] - b.rect[2]) * 5)]),
    g.basins.length,
    g.pieces.map((p) => p.kind),
    g.plants.filter((p) => p.cls === "tree").length,
    [...new Set(g.plants.map((p) => p.species))].sort(),
  ]);
  const reconIds = ["recon-1424", "recon-1353", "recon-1419"];
  const sigs = reconIds.map((id) => structSig(pompeiiGardens(houseById(id))[0]!));
  assert.equal(new Set(sigs).size, reconIds.length, "recon-1424, recon-1353, recon-1419 must differ structurally");

  // Identical court geometry across distinct seeds must vary by seed and hit all four layout archetypes.
  const court: GardenInput["court"] = [-5, 5, -6, 6];
  const ring: GardenInput["ring"] = [[-7, -8], [7, -8], [7, 8], [-7, 8]];
  const reconPlan = houseById("recon-1424"), reconSpace = gardenSpaces(reconPlan)[0]!;
  const baseInput: GardenInput = {
    ...gardenInput(reconPlan, reconSpace),
    court, ring, doors: [], features: [], mode: "ornamental", wealth: "comfortable",
  };
  const identicalPlans = Array.from({ length: 24 }, (_, i) =>
    planGarden({ ...baseInput, id: `recon-identical-${i}/garden`, seed: `recon-seed-${i}` }),
  );
  const identicalSigs = identicalPlans.map(structSig);
  assert.ok(new Set(identicalSigs).size >= 12, "identical-geometry recon seeds must produce distinct structural layouts");
  assert.ok(identicalPlans.some((g) => g.basins.length > 0), "identical-geometry recon set must include pool archetype (0)");
  assert.ok(
    identicalPlans.some((g) => g.basins.length === 0 && g.pieces.some((p) => p.id.startsWith("focal-"))),
    "identical-geometry recon set must include focal-piece archetype (1)",
  );
  assert.ok(
    identicalPlans.some((g) => g.basins.length === 0 && g.pieces.length === 0 && g.paths.filter((p) => p.kind === "cross").length === 1),
    "identical-geometry recon set must include asymmetric cross archetype (2)",
  );
  assert.ok(
    identicalPlans.some((g) => g.basins.length === 0 && g.pieces.length === 0 && g.paths.filter((p) => p.kind === "cross").length === 2),
    "identical-geometry recon set must include terraced strip archetype (3)",
  );
});

test("modest small houses get simple kitchen gardens, not rich ornament", () => {
  let modestKitchen = 0;
  for (const b of map.buildings) {
    const plan = pompeiiHouse(b);
    if (!plan) continue;
    for (const g of pompeiiGardens(plan)) {
      if (g.wealth === "modest" && g.mode === "production" && g.cropKind === "kitchen") {
        modestKitchen++;
        assert.equal(g.basins.length, 0, `${g.id} modest kitchen garden has no pool`);
        for (const bed of g.beds) assert.equal(bed.shape, "plain", `${g.id} plain kitchen beds`);
      }
    }
  }
  assert.ok(modestKitchen >= 40, `found ${modestKitchen} modest kitchen gardens`);
});

test("V1 variation on one court: documented houses differ by their own inputs, not only by court size", () => {
  const court: GardenInput["court"] = [-6, 6, -7, 7];
  const ring: GardenInput["ring"] = [[-8, -9], [8, -9], [8, 9], [-8, 9]];
  const sig = (g: GardenPlan): string => JSON.stringify([
    g.mode, g.cropKind, g.beds.map((b) => [b.shape, b.row, b.rect.map((v) => Math.round(v * 10))]),
    g.plants.map((p) => [p.species, p.at.map((v) => Math.round(v * 10))]),
    g.pieces.map((p) => p.id), g.basins.map((b) => b.rect.map((v) => Math.round(v * 10))),
  ]);
  const normalised = (plotId: string, room: string): GardenPlan => {
    const plan = houseById(plotId), space = gardenSpaces(plan).find((s) => s.room.id === room || s.room.use === room);
    assert.ok(space, plotId + "/" + room);
    return planGarden({ ...gardenInput(plan, space), court, ring, doors: [] });
  };
  const set: Record<string, GardenPlan> = {
    cupids: normalised(GOLDEN_CUPIDS, "f"), vettii: normalised("r6-i15-p1", "l"), faun36: normalised("r6-i12-p2", "36"),
    faun39: normalised("r6-i12-p2", "39"), ceii: normalised("r1-i6-p15", "h"), polybius: normalised("r9-i13-p1", "cc"),
    fugitives: normalised("r1-i21-p2", "12"), quartio: normalised("r2-i2-p2", "l"),
  };
  const sigs = Object.entries(set).map(([k, g]) => [k, sig(g)] as const);
  assert.equal(new Set(sigs.map(([, s]) => s)).size, sigs.length, "layouts on identical court: " + sigs.map(([k]) => k).join(","));
  const cupids = gardenInput(houseById(GOLDEN_CUPIDS), gardenSpaces(houseById(GOLDEN_CUPIDS))[0]!);
  const base: GardenInput = { ...cupids, court, ring, doors: [] };
  assert.notEqual(sig(planGarden(base)), sig(planGarden({ ...base, wealth: "modest" })), "wealth matters");
  assert.notEqual(sig(planGarden(base)), sig(planGarden({ ...base, mode: "production" })), "use matters");
  assert.notEqual(sig(planGarden(base)), sig(planGarden({ ...base, features: [] })), "attested features matter");
  assert.notEqual(sig(planGarden({ ...base, features: [] })), sig(planGarden({ ...base, features: [], seed: "another-house" })), "seed matters");
  const out = process.env["GARDEN_DUMP"];
  if (out) writeFileSync(out, JSON.stringify(Object.fromEntries(Object.entries(set).map(([k, g]) => [k, { id: g.id, mode: g.mode, beds: g.beds.length, plants: g.plants.length }])), null, 1));
});

test("V2 overlap: a peristyle and a garden room whose openings overlap yield one garden space", () => {
  const plan = houseById(GOLDEN_CUPIDS), f = plan.rooms.find((r) => r.id === "f")!;
  const clone = { ...plan, rooms: [...plan.rooms, { ...f, id: "zz", use: "garden" as const }] } as PompeiiHouse;
  assert.equal(gardenSpaces(clone).filter((s) => s.room.id === "f" || s.room.id === "zz").length, 1);
});

test("V3 overlap: the dropped room of an overlapping pair draws no base planting under the new garden", () => {
  const plan = houseById(GOLDEN_CUPIDS), f = plan.rooms.find((r) => r.id === "f")!;
  const clone = { ...plan, rooms: [...plan.rooms, { ...f, id: "zz", use: "garden" as const }] } as PompeiiHouse;
  const mesh = pompeiiHouseMesh(clone, true);
  const lawn = (mesh.owners.get(plan.id + "/zz/court")?.faces ?? []).filter((x) => /rgb\(10[0-9],11[0-9],6[0-9]\)|#647340|#65733e/i.test(x.paint.css));
  assert.equal(lawn.length, 0, "no base lawn from the dropped room (" + lawn.length + " faces)");
});
