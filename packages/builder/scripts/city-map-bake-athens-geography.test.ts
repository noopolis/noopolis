// Holds the Classical Athens map to the measured geography in athens-geography.ts: the Themistoklean wall on
// Theocharaki's course, the Eridanos through its excavated stretches, the Panathenaic Way on the excavated road and
// the great landmarks on their mapped footprints.
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { footprintOverlap, inFootprint } from "../src/worlds/shared/layout/index.ts";
import { cityById } from "../src/worlds/engines/street/layout/city-registry.ts";
import {
  ERIDANOS_MEASURED, FOOTPRINT_BEARING, LANDMARK_CENTRES, PANATHENAIC_WAY_AGORA, STOA_ZEUS, WALL_COURSE, type LatLon,
} from "./athens-geography.ts";

type XZ = readonly [number, number];
const { projection } = cityById("athens");
const at = (ll: LatLon): XZ => projection.point([ll[0], ll[1]]);
const metres = (units: number): number => units * CITY_UNIT;

function toSegment(p: XZ, a: XZ, b: XZ): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}

function toLine(p: XZ, line: readonly XZ[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) best = Math.min(best, toSegment(p, line[i]!, line[i + 1]!));
  return best;
}

test("the city wall follows Theocharaki's excavated course and nothing else", () => {
  const map = cityMap("athens"), course = WALL_COURSE.map(at);
  const walls = map.barriers.filter((b) => b.kind === "wall");
  assert.ok(walls.length >= 1, "a wall barrier is drawn");
  for (const wall of walls) for (const p of wall.points) assert.ok(metres(toLine(p, course)) < 2, `barrier point ${p.join(",")}`);
  // Wall and tower pieces are the map's only unnamed civic buildings; none may stand off the course.
  const pieces = map.buildings.filter((b) => !b.name && b.use === "civic");
  assert.ok(pieces.length >= 40, `wall pieces drawn: ${pieces.length}`);
  for (const piece of pieces) {
    const off = metres(toLine(piece.centre, course));
    assert.ok(off < 6, `wall piece ${piece.index} is ${off.toFixed(1)} m off the course`);
  }
});

test("the Eridanos runs through its exposed stretches", () => {
  const map = cityMap("athens");
  const stream = map.canals.find((c) => c.name === "Eridanos");
  assert.ok(stream, "Eridanos channel");
  for (const ll of ERIDANOS_MEASURED) assert.ok(metres(toLine(at(ll), stream.points)) < 4, `Eridanos at ${ll.join(",")}`);
});

test("the Panathenaic Way crosses the Agora on the excavated road", () => {
  const map = cityMap("athens");
  const way = map.ways.find((w) => w.name === "Panathenaic Way");
  assert.ok(way, "Panathenaic Way");
  for (const ll of PANATHENAIC_WAY_AGORA) assert.ok(metres(toLine(at(ll), way.points)) < 8, `Way at ${ll.join(",")}`);
});

test("landmarks stand on their mapped footprints", () => {
  const map = cityMap("athens");
  for (const { name, at: ll, reachM } of LANDMARK_CENTRES) {
    const building = map.buildings.find((b) => b.name === name);
    assert.ok(building, `missing ${name}`);
    const off = metres(Math.hypot(building.centre[0] - at(ll)[0], building.centre[1] - at(ll)[1]));
    assert.ok(off <= reachM, `${name} is ${off.toFixed(1)} m from its footprint (reach ${reachM} m)`);
  }
});

test("excavated footprints set the long axes of the Hephaisteion, Stoa of Zeus, Royal Stoa and New Bouleuterion", () => {
  const map = cityMap("athens");
  for (const [name, bearing] of [
    ["Temple of Hephaistos", FOOTPRINT_BEARING.hephaisteion], ["Stoa of Zeus Eleutherios", FOOTPRINT_BEARING.stoaZeus],
    ["Royal Stoa", FOOTPRINT_BEARING.royalStoa], ["New Bouleuterion", FOOTPRINT_BEARING.bouleuterion],
  ] as const) {
    const building = map.buildings.find((b) => b.name === name);
    assert.ok(building, name);
    const ring = building.rings[0]!;
    let longest = 0, axis = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len > longest) { longest = len; axis = Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI; }
    }
    const off = (((axis - bearing) % 180) + 270) % 180 - 90;
    assert.ok(Math.abs(off) < 5, `${name} long axis bearing ${axis.toFixed(1)}, want ${bearing}`);
  }
});

test("the Agora buildings stand clear of each other and of the streets", () => {
  const map = cityMap("athens");
  const agora = ["Royal Stoa", "Stoa of Zeus Eleutherios", "Stoa Poikile", "Altar of the Twelve Gods", "New Bouleuterion", "Tholos",
    "Temple of Hephaistos", "Monument of the Eponymous Heroes", "Heliaia", "South Stoa I", "Southeast Fountain House", "Athenian Mint"]
    .map((name) => { const b = map.buildings.find((x) => x.name === name); assert.ok(b, name); return b; });
  for (let i = 0; i < agora.length; i++) {
    for (let j = i + 1; j < agora.length; j++) {
      const shared = footprintOverlap(agora[i]!.rings, agora[j]!.rings) * CITY_UNIT * CITY_UNIT;
      assert.ok(shared < 0.5, `${agora[i]!.name} and ${agora[j]!.name} share ${shared.toFixed(1)} m2`);
    }
  }
  // Each street's centreline, sampled every half metre, keeps half its width off every Agora footprint.
  for (const w of map.ways) {
    const half = (w.width ?? 0) / 2;
    for (let k = 1; k < w.points.length; k++) {
      const [a, c] = [w.points[k - 1]!, w.points[k]!], steps = Math.ceil(metres(Math.hypot(c[0] - a[0], c[1] - a[1])) * 2);
      for (let t = 0; t <= steps; t++) {
        const p: [number, number] = [a[0] + ((c[0] - a[0]) * t) / steps, a[1] + ((c[1] - a[1]) * t) / steps];
        const hit = agora.find((b) => inFootprint(p, b.rings) || toLine(p, [...b.rings[0]!, b.rings[0]![0]!]) < half);
        assert.ok(!hit, `${w.name ?? "a street"} runs into ${hit?.name} at ${projection.unproject(p[0], p[1]).map((v) => v.toFixed(5)).join(",")}`);
      }
    }
  }
  // OSM node 8262155401 marks the excavated west part of the Stoa Poikile; its full length is unknown.
  const poikile = agora[2]!;
  assert.ok(inFootprint([...at([37.97641, 23.72262])], poikile.rings), "the Stoa Poikile covers its excavated west end");
  // Stoa of Zeus Eleutherios carries its 8-vertex Pi-shaped Classical stylobate (Thompson 1937; Agora XIV), excluding the Roman annex.
  const zeus = agora[1]!;
  const ring = zeus.rings[0]!;
  assert.equal(ring.length, 8, "Stoa of Zeus footprint has 8 vertices for its Pi-shaped wings");
  const edges = ring.map((a, i) => metres(Math.hypot(ring[(i + 1) % ring.length]![0] - a[0], ring[(i + 1) % ring.length]![1] - a[1])));
  assert.ok(Math.abs(Math.max(...edges) - STOA_ZEUS.lengthM) < 0.6, `Stoa of Zeus back wall ${Math.max(...edges).toFixed(2)} m, want ${STOA_ZEUS.lengthM} m`);
  assert.ok(edges.filter((e) => Math.abs(e - STOA_ZEUS.wingWidthM) < 0.6).length === 2, "Stoa of Zeus has two 10.60 m wing fronts");
  assert.ok(edges.filter((e) => Math.abs(e - STOA_ZEUS.wingProjectionM) < 0.6).length === 2, "Stoa of Zeus wings project 5.86 m east");
});
