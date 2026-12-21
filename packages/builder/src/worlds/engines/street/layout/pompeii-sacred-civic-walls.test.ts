// Guards for the painted walls of the Pompeii Basilica, Eumachia, Macellum and Apollo, and for P-LOD room sizes.
// A painting must sit on its building's real wall (footprint edge), never in the open interior, and no excavated
// space may be shrunk to fit the footprint.
import assert from "node:assert/strict";
import { test } from "vitest";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { floorInWorld, inFootprint } from "../../../shared/layout/index.ts";
import type { PaintingQuad } from "./ancient-paintings-types.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import { fitPlodSpace, matchPlodCivicSpec } from "./pompeii-civic-plod-plans.ts";
import { resolvePompeiiPaintings } from "./pompeii-paintings-placements.ts";
import { createPlanBridge } from "./pompeii-sacred-civic-kit.ts";

const BEHIND_M = 0.1;
const END_M = 0.1; // a painted wall must end on the footprint edge
const SKIRT_M = 0.25; // fixtures keep at least this margin from the footprint (see spanU/spanV margins)
const WALLS = ["Basilica of Pompeii", "Building of Eumachia", "Macellum"] as const;
const FORUM_LANDMARKS = [...WALLS, "Temple of Apollo", "Temple of Jupiter"] as const;

function named(map: ReturnType<typeof cityMap>, name: string): MapBuilding {
  const b = map.buildings.find((x) => !x.hidden && !x.outline && x.name === name);
  assert.ok(b, `map building ${name}`);
  return b;
}

const wallQuads = (quads: readonly PaintingQuad[], index: number) =>
  quads.filter((q) => q.buildingIndex === index && q.layer >= 0 && Math.abs(q.normal[1]) < 0.2);
const floorQuads = (quads: readonly PaintingQuad[], index: number) =>
  quads.filter((q) => q.buildingIndex === index && q.layer >= 0 && Math.abs(q.normal[1]) > 0.9);

function distToRing(x: number, z: number, ring: readonly (readonly [number, number])[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
    best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return best * M;
}

/** Interior fixture faces that stand on the outer side of a painted wall, hidden behind it, within the wall's span. */
function fixturesBehindPaintedWalls(map: ReturnType<typeof cityMap>, name: string): string[] {
  const scene = cityMapScene(pompeiiSociety(), false, false);
  const b = named(map, name), ring = b.rings[0]!, f = landmarkFrame(ring);
  const opened = mapVisits(map, scene.mapSkip ?? new Set<number>()).open(mapBuildingId(b.index));
  assert.ok(opened, `${name} opens`);
  const faces = floorInWorld(opened.building, 0).faces.filter((face) => {
    const ys = face.points.map((p) => p[1] ?? 0);
    return Math.max(...ys) - Math.min(...ys) > 0.1; // floor lips a few centimetres high are pavement edges, not fixtures
  });
  const hidden: string[] = [];
  for (const q of wallQuads(resolvePompeiiPaintings(map).quads, b.index)) {
    const [ax, az] = [q.corners[0][0], q.corners[0][2]], [bx, bz] = [q.corners[1][0], q.corners[1][2]];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
    let nx = -dz / len, nz = dx / len;
    if ((f.cx - ax) * nx + (f.cz - az) * nz < 0) { nx = -nx; nz = -nz; }
    for (const face of faces) {
      const n = face.points.length;
      const cx = face.points.reduce((s, p) => s + (p[0] ?? 0), 0) / n, cz = face.points.reduce((s, p) => s + (p[2] ?? 0), 0) / n;
      const along = ((cx - ax) * dx + (cz - az) * dz) / (len * len), depth = ((cx - ax) * nx + (cz - az) * nz) * M;
      // The low shell skirt that edges the floor on the footprint boundary is not a fixture.
      if (distToRing(cx, cz, ring) < SKIRT_M) continue;
      if (along > 0 && along < 1 && depth < -BEHIND_M && inFootprint([cx, cz], b.rings)) hidden.push(`${name}: fixture face ${depth.toFixed(2)} m behind a painted wall (${along.toFixed(2)} along it) at u=${(((cx - f.cx) * f.u[0] + (cz - f.cz) * f.u[1]) * M).toFixed(1)} v=${(((cx - f.cx) * f.v[0] + (cz - f.cz) * f.v[1]) * M).toFixed(1)} wallV=${(((ax - f.cx) * f.v[0] + (az - f.cz) * f.v[1]) * M).toFixed(1)} h=${face.points.map((p) => p[1] ?? 0).reduce((a2, y) => Math.max(a2, y), 0).toFixed(2)} ${String(face.paint?.css)}`);
    }
  }
  return hidden;
}

test("no fixture of the Basilica, Eumachia or Macellum stands hidden behind a painted wall", () => {
  const map = cityMap("pompeii");
  for (const name of WALLS) {
    const hidden = fixturesBehindPaintedWalls(map, name);
    assert.equal(hidden.length, 0, `${hidden.length} fixture faces hidden, e.g. ${hidden.filter((_, i) => i % 6 === 0).slice(0, 12).join(' | ')}`);
  }
});

test("each of the three halls keeps painted walls on both long sides", () => {
  const map = cityMap("pompeii"), quads = resolvePompeiiPaintings(map).quads;
  for (const name of WALLS) {
    const b = named(map, name), f = landmarkFrame(b.rings[0]!);
    const sides = new Set(wallQuads(quads, b.index).map((q) => Math.sign(((q.corners[0][0] - f.cx) * f.v[0] + (q.corners[0][2] - f.cz) * f.v[1]))));
    assert.equal(sides.size, 2, `${name} has painted walls on both long sides`);
  }
});

test("every painted wall of the three halls starts and ends on the footprint edge and stays inside it", () => {
  const map = cityMap("pompeii"), quads = resolvePompeiiPaintings(map).quads;
  for (const name of WALLS) {
    const b = named(map, name), ring = b.rings[0]!;
    const all = wallQuads(quads, b.index), width = (q: PaintingQuad): number => Math.hypot(q.corners[1][0] - q.corners[0][0], q.corners[1][2] - q.corners[0][2]);
    const walls = all.filter((q) => width(q) >= 0.5 * Math.max(...all.map(width))); // the wall itself, not the inset panels on it
    assert.ok(walls.length >= 2, `${name} has painted walls (${all.length} quads, widths ${all.map((q) => width(q).toFixed(1)).join(', ')})`);
    for (const q of walls) {
      for (const c of [q.corners[0], q.corners[1]]) {
        const d = distToRing(c[0], c[2], ring);
        assert.ok(d <= END_M, `${name} wall ${q.recordId} has an end ${d.toFixed(2)} m from the footprint edge (limit ${END_M} m)`);
      }
      for (let t = 0; t <= 20; t++) {
        const x = q.corners[0][0] + ((q.corners[1][0] - q.corners[0][0]) * t) / 20, z = q.corners[0][2] + ((q.corners[1][2] - q.corners[0][2]) * t) / 20;
        assert.ok(inFootprint([x, z], b.rings) || distToRing(x, z, ring) <= END_M, `${name} wall ${q.recordId} leaves the footprint`);
      }
    }
  }
});

test("the Forum landmarks carry no painted floor quads: their pavements belong to the interiors", () => {
  const map = cityMap("pompeii"), quads = resolvePompeiiPaintings(map).quads;
  for (const name of FORUM_LANDMARKS) {
    assert.equal(floorQuads(quads, named(map, name).index).length, 0, `${name} has no painted floor quad outside its cella or halls`);
  }
});

test("every excavated P-LOD space of the 8 civic parcels keeps its real size inside the footprint", () => {
  const scene = cityMapScene(pompeiiSociety(), false, false), map = cityMap("pompeii");
  const visits = mapVisits(map, scene.mapSkip ?? new Set<number>());
  let spaces = 0, parcels = 0;
  for (const mb of map.buildings) {
    if (mb.hidden || mb.outline || mb.partOf !== undefined) continue;
    const spec = mb.use === "civic" ? matchPlodCivicSpec(mb) : undefined;
    if (!spec) continue;
    parcels++;
    const frame = visits.open(mapBuildingId(mb.index))?.building.frame;
    assert.ok(frame, `${spec.name} opens`);
    const br = createPlanBridge(frame, undefined, mb), f = br.metreFrame(spec.at, br.yGround, spec.yaw);
    for (const space of spec.spaces) {
      const [u0, v0, u1, v1] = fitPlodSpace(f, space);
      assert.ok(Math.abs(u1 - u0 - (space[4] - space[2])) < 1e-6 && Math.abs(v1 - v0 - (space[5] - space[3])) < 1e-6,
        `${spec.name} space ${space[0]} keeps its excavated ${(space[4] - space[2]).toFixed(2)} x ${(space[5] - space[3]).toFixed(2)} m size`);
      assert.ok(f.inside((u0 + u1) / 2, (v0 + v1) / 2), `${spec.name} space ${space[0]} stays inside the footprint`);
      spaces++;
    }
  }
  assert.equal(parcels, 8, "all 8 P-LOD civic parcels were checked");
  assert.equal(spaces, 66, "all 66 encoded P-LOD civic spaces were checked");
});
