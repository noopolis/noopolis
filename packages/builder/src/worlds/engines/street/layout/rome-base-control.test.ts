// The control that earlier Rome districts stay byte-stable under a later one: the Aventine appends its buildings after
// the base fabric, grows the terrain grid south only and leaves the base trees and furniture where they were.
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { files } from "./city-map-files-rome.ts";
import { decodeRingGroups, type CityMapFile } from "./city-map-format.ts";
import control from "./rome-base-control.json" with { type: "json" };
import {
  ROME_BASE_BUILDINGS, ROME_BASE_COVERS, ROME_BASE_TERRAIN_COLS, ROME_BASE_TERRAIN_ROWS, ROME_GHOST_COVER, romeBaseControl, romeControlMismatches, supersededBuildings,
  type RomeBaseControl,
} from "./rome-base-control.ts";

const expected = control as RomeBaseControl;
const file = files.map;

/** The same map with the first `count` buildings repeated at the front: the shift an Aventine-first bake caused. */
function shifted(map: CityMapFile, count: number): CityMapFile {
  const front = (list: readonly number[]): number[] => [...list.slice(0, count), ...list];
  const rings = map.buildings.rings;
  let end = 0;
  for (let i = 0; i < count; i++) {
    const ringCount = rings[end++] ?? 0;
    for (let r = 0; r < ringCount; r++) end += 1 + 2 * (rings[end] ?? 0);
  }
  return {
    ...map,
    buildings: {
      ...map.buildings,
      rings: [...rings.slice(0, end), ...rings],
      use: front(map.buildings.use), roof: front(map.buildings.roof), height: front(map.buildings.height),
      base: front(map.buildings.base), year: front(map.buildings.year), status: front(map.buildings.status ?? []),
    },
  };
}

// The stored control was written new when the streets were led clear of walls and piers: against 7c1d9dfce it differs by the
// base houses that stood in a street (superseded in place), two wall ends of the Transtiberim, and the torches and trees that stood in a wall.
// It was written new again for the Quirinal, the first district in the north: the base houses on its ground gave way (superseded in
// place), its garden terraces grade the ground under and beside it, and its trees and torches joined those of the north.
// The trees of the Quirinal left the record when the yards of the other regions were laid: every tree it still reads stood there before.
test("Rome's base buildings, trees, furniture and terrain rows read as in the stored control", () => {
  assert.deepEqual(romeControlMismatches(romeBaseControl(file), expected), []);
});

test("the control fails when a district shifts the fabric index, as the Aventine-first bake did by 46", () => {
  const mismatches = romeControlMismatches(romeBaseControl(shifted(file, 46)), expected);
  assert.ok(mismatches.length > 10, `expected the shift to move most chunks, got ${mismatches.length}`);
});

test("the Aventine monuments are appended after the fabric and the base monuments keep their slots", () => {
  const map = cityMap("rome");
  const at = (name: string): number => map.buildings.find((b) => b.name === name)?.index ?? -1;
  assert.ok(at("Baths of Caracalla") >= ROME_BASE_BUILDINGS, "Aventine monuments follow the base city");
  assert.ok(at("Pantheon") >= 0 && at("Pantheon") < 130, "the Pantheon keeps its monument slot");
  assert.ok(map.buildings.length > ROME_BASE_BUILDINGS + 800, "the district fabric follows the base fabric");
});

/** Regiones VI and VII east of the Via Lata: the one district that was laid over the plain houses of the base city. */
const onQuirinal = ([x, z]: readonly number[]): boolean => x! > -205 && z! < -186;

test("a few dozen base buildings outside the Quirinal are superseded in place, only the replaced Caelian and Esquiline monuments and none drawn", () => {
  const superseded = supersededBuildings(file);
  const rings = decodeRingGroups(file.buildings.rings), outside = superseded.filter((i) => !onQuirinal(rings[i]![0]![0]!));
  assert.ok(outside.length > 0 && outside.length < 400, `${outside.length} superseded outside the Quirinal`);
  assert.deepEqual(superseded.filter((i) => i < 130), [14, 19, 20, 23, 25, 26, 27], "Caelian and Esquiline replace only their superseded base monument slots");
  const map = cityMap("rome");
  for (const index of superseded) assert.ok((map.buildings[index]?.rings[0]?.length ?? 0) < 3);
});

test("the terrain grid grew south and east at the base pitch, so every Campus Martius and Transtiberim vertex is untouched", () => {
  const terrain = file.terrain!;
  const [left, right, near, far] = file.bounds;
  assert.ok(terrain.rows > ROME_BASE_TERRAIN_ROWS);
  assert.ok(terrain.cols > ROME_BASE_TERRAIN_COLS, "the Caelian grew the grid east");
  assert.ok(Math.abs((far! - near!) / (terrain.rows - 1) - 1560 / 147) < 1e-9, "the row pitch is the base grid's");
  assert.ok(Math.abs((right! - left!) / (terrain.cols - 1) - 1324 / (ROME_BASE_TERRAIN_COLS - 1)) < 1e-9, "the column pitch is the base grid's");
});

test("the sky and weather stay laid over the base city's box, so a cloud shadow falls where it did before the Aventine", () => {
  const map = cityMap("rome"), [left, , near] = file.bounds;
  assert.deepEqual(map.core, [left, 467, near, 648], "map.core is the box of 7c1d9dfce");
  assert.ok(map.bounds[3] > 648, "the district grew the bounds past it");
});

test("the Caelian reaches past the Aventine-era box: map.inner is that box, the bounds grew east of it", () => {
  const map = cityMap("rome"), [left, , near] = file.bounds;
  assert.deepEqual(map.inner?.slice(0, 3), [left, 467, near], "map.inner keeps the Aventine's right edge");
  assert.ok(map.bounds[1] > 467 + 400, "the bounds grew east past it");
});

test("the base covers keep their slots: the grove the Aventine replaced is a one-point ring, not removed", () => {
  const groups = decodeRingGroups(file.cover.rings);
  assert.ok(groups.length > ROME_BASE_COVERS, "the district covers follow the base ones");
  assert.equal(groups[ROME_GHOST_COVER]?.[0]?.length, 1, "the replaced grove holds its slot");
  const dropped = { ...file, cover: { kind: file.cover.kind.filter((_, i) => i !== ROME_GHOST_COVER), name: file.cover.name.filter((_, i) => i !== ROME_GHOST_COVER), rings: dropGroup(file.cover.rings, ROME_GHOST_COVER) } };
  assert.ok(romeControlMismatches(romeBaseControl(dropped), expected).some((m) => m.includes("covers")), "a removed cover shifts the later slots");
});

/** An encoded ring-group stream without group `at`. */
function dropGroup(stream: readonly number[], at: number): number[] {
  const out: number[] = [];
  let i = 0, group = 0;
  while (i < stream.length) {
    const start = i, rings = stream[i++] ?? 0;
    for (let r = 0; r < rings; r++) i += 1 + 2 * (stream[i] ?? 0);
    if (group++ !== at) out.push(...stream.slice(start, i));
  }
  return out;
}
