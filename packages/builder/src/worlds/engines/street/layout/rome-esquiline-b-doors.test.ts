// Every place of the Rome Esquiline Part B and Quirinal districts can be entered on foot: its door meets the ground or drawn steps lead
// up to it, a way of the map ends before it and no house stands between, and no crown of a garden tree fills a wall or a roof.
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { citySolids } from "../../../shared/layout/index.ts";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { edgesOf, type Edge } from "./city-landmark-kit.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { wayHalfWidth } from "./city-map-way-width.ts";
import { plantTrees } from "./city-tree-plan.ts";
import type { Point2 } from "./street-path-types.ts";

/** First building and number of sites of each district. */
const LAID = { eq: [7255, 19], qu: [8207, 51] } as const, TREES_ESQUILINE_A = 846, STEP_M = 0.25, WAY_M = 10;
const map = cityMap("rome");
const standing = map.buildings.filter((b) => !b.hidden && (b.rings[0]?.length ?? 0) > 2);
/** Places whose name holds a door or a stair in the drawing, with the building they stand in. */
const places = [...cityMapScene(romeSociety(), false, false).buildings.values()].filter((p) => /^(eq|qu)-/.test(p.id)).flatMap((place) => {
  const [first, count] = place.id.startsWith("eq-") ? LAID.eq : LAID.qu;
  const b = standing.find((x) => x.index >= first && x.index < first + count && inside([place.x, place.z], x.rings[0]!));
  return b ? [{ id: place.id, door: [place.entrance[0]!, place.entrance[2]!] as Point2, b }] : [];
});

function inside([x, z]: Point2, ring: readonly Point2[]): boolean {
  let hit = false;
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]!; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit; });
  return hit;
}
const nearest = ([x, z]: Point2, a: Point2, b: Point2): Point2 => {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return [a[0] + dx * t, a[1] + dz * t];
};
const apart = (a: Point2, b: Point2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The stretch of a building's outline a door stands in. */
const wallAt = (b: MapBuilding, door: Point2): Edge => edgesOf(b.rings[0]!).reduce((best, e) => (apart(nearest(door, e.a, e.b), door) < apart(nearest(door, best.a, best.b), door) ? e : best));

test("every door of Part B and the Quirinal meets the ground or stands at the head of steps", () => {
  assert.equal(places.length, 15 + 31);
  const faults: string[] = [];
  for (const { id, door, b } of places) {
    const mesh = citySolids(), e = wallAt(b, door);
    mapLandmark(map, b)!.draw(mesh, map, b);
    const flat = mesh.faces.map((f) => f.points).filter((ps) => Math.max(...ps.map((p) => p[1]!)) - Math.min(...ps.map((p) => p[1]!)) < 1e-6);
    // Walk out of the door along its wall's normal: from the floor no foot falls deeper than one step, down to the street.
    let foot = GROUND_Y + b.base, out = 0;
    const underfoot = (metres: number): number => {
      const at: Point2 = [door[0] + (e.n[0] * metres) / CITY_UNIT, door[1] + (e.n[1] * metres) / CITY_UNIT];
      return flat.reduce((top, ps) => {
        const y = ps[0]![1]!;
        return y > top && y < foot + STEP_M / CITY_UNIT && inside(at, ps.map((p): Point2 => [p[0]!, p[2]!])) ? y : top;
      }, GROUND_Y + map.groundOffset(at[0], at[1]));
    };
    for (; out < 14; out += 0.12) {
      const next = underfoot(out), drop = (foot - next) * CITY_UNIT;
      if (drop > STEP_M) { faults.push(`${id} drops ${drop.toFixed(2)} m, ${out.toFixed(1)} m from its door`); break; }
      foot = next;
    }
  }
  assert.deepEqual(faults, []);
});

test("a way leads to every door of Part B and the Quirinal and no house stands in it", () => {
  const faults: string[] = [];
  for (const { id, door, b } of places) {
    // A temple in a court is reached through a gate of the court, over its paved floor.
    const court = standing.find((o) => o !== b && o.rings.length > 1 && inside(door, o.rings[0]!));
    const gates = court ? edgesOf(court.rings[0]!).map((e): Point2 => [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]) : [door];
    let best = Infinity, at: Point2 = door, gate: Point2 = door;
    for (const from of gates) for (const way of map.ways) way.points.forEach((p, i) => {
      const q = way.points[i + 1], hit = q && nearest(from, p, q), d = hit ? apart(hit, from) - wayHalfWidth(way) : Infinity;
      if (hit && d < best) { best = d; at = hit; gate = from; }
    });
    // The Odyssey house stands at the head of a long stair: its way ends at the foot of it.
    const reach = WAY_M + (id === "eq-domus-graziosa" ? 1 : 0);
    if (best * CITY_UNIT > reach) faults.push(`${id} stands ${(best * CITY_UNIT).toFixed(1)} m from a way`);
    for (let k = 1; k <= 20; k++) {
      const p: Point2 = [gate[0] + ((at[0] - gate[0]) * k) / 20, gate[1] + ((at[1] - gate[1]) * k) / 20];
      for (const o of standing) if (o !== b && o !== court && inside(p, o.rings[0]!)) faults.push(`${o.name ?? o.index} stands before ${id}`);
    }
  }
  assert.deepEqual([...new Set(faults)], []);
});

test("the open arches and the gate of the Castrense look to the city, the walled ones to the open country", () => {
  const { door } = places.find((p) => p.id === "eq-amphitheatrum-castrense")!, b = map.buildings.find((x) => x.name === "Amphitheatrum Castrense")!;
  assert.ok(door[1] < b.centre[1] - b.rings[0]!.length / 3, "the gate stands on the north side");
  const mesh = citySolids(), dark = { north: 0, south: 0 };
  mapLandmark(map, b)!.draw(mesh, map, b);
  // A walled arch is of the brick of the wall, an open one far darker.
  for (const { points, paint } of mesh.faces) {
    const ys = points.map((p) => p[1]!), z = points.reduce((s, p) => s + p[2]!, 0) / points.length, x = points.reduce((s, p) => s + p[0]!, 0) / points.length;
    if (Math.abs(Math.min(...ys) - GROUND_Y - b.base) > 0.05 || (Math.max(...ys) - Math.min(...ys)) * CITY_UNIT < 5 || Math.max(...paint.rgb) > 0.3) continue;
    if (apart([x, z], b.centre) > 15) dark[z < b.centre[1] ? "north" : "south"]++;
  }
  assert.ok(dark.north >= 14 && dark.south <= 2, `${dark.north} open arches to the city, ${dark.south} to the country`);
});

test("no crown of a Part B tree passes through a wall or a roof", () => {
  const faults: string[] = [];
  for (const tree of plantTrees(map).slice(TREES_ESQUILINE_A)) {
    const at: Point2 = [tree.x, tree.z], crown = tree.height * (tree.width / 2);
    for (const b of standing) {
      const ring = b.rings[0]!;
      if (apart(at, b.centre) > 80) continue;
      if (inside(at, ring) || ring.some((p, i) => apart(at, nearest(at, p, ring[(i + 1) % ring.length]!)) < crown)) faults.push(`${tree.x.toFixed(1)}, ${tree.z.toFixed(1)} in ${b.name ?? b.index}`);
    }
  }
  assert.deepEqual(faults, []);
});

test("someone of the staff is in while the house of Aufidia and the hall of Maecenas receive visitors", () => {
  const minute = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3)), society = romeSociety();
  for (const [id, open, close] of [["eq-domus-aufidia", "08:00", "14:00"], ["eq-auditorium-maecenatis", "10:00", "20:00"]] as const) {
    const stays = society.people.flatMap((p) => {
      const trips = p.trips ?? [], arrive = trips.find((t) => t.to === id), leave = trips.find((t) => t.from === id);
      return arrive && leave ? [[minute(arrive.departure) + arrive.minutes, minute(leave.departure)] as const] : [];
    });
    assert.ok(stays.some(([from, to]) => from <= minute(open) && to >= minute(close)), `${id} stands empty while it is open`);
  }
});
