// Guards for the ways home: every one leads through a real street door, none through a wall, and nobody steps into view
// or out of it in the open.
import assert from "node:assert/strict";
import { test } from "vitest";
import { inFootprint } from "../../../shared/layout/index.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { HOME_LANES } from "./pompeii-amphitheatre-homes.ts";
import { amphitheatreFrame } from "./pompeii-amphitheatre-plan.ts";
import { amphitheatreSeats, type AmphitheatreSeat } from "./pompeii-amphitheatre-seats.ts";
import { LONGEST_LEAD_MIN, LONGEST_WALK_MIN, showHours, spectatorsAt } from "./pompeii-amphitheatre-stands.ts";
import { streetOfSeat, wayToSeat } from "./pompeii-amphitheatre-ways-in.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";
import { streetLevel } from "./pompeii-street-level.ts";
import { wayMinutes, type Leg } from "./pompeii-venue-crowd.ts";
import { AMPHITHEATRE, venueBuilding } from "./pompeii-venue-schedule.ts";

const map = cityMap("pompeii"), b = venueBuilding(map, AMPHITHEATRE)!, f = amphitheatreFrame(map, b), seats = amphitheatreSeats(map, b);
/** The building a point is in, the Amphitheatre itself left out. */
const houseAt = (x: number, z: number): MapBuilding | undefined => map.buildingsNear(x, z).find((q) => q.index !== b.index && !q.hidden && !q.outline && inFootprint([x, z], q.rings));
const uv = (x: number, z: number): string => `${(((x - f.cx) * f.ux + (z - f.cz) * f.uz) * M).toFixed(1)}, ${(((x - f.cx) * f.vx + (z - f.cz) * f.vz) * M).toFixed(1)}`;
const streets = new Map<Leg, AmphitheatreSeat>();
for (const s of seats) { const l = streetOfSeat(map, b, s); if (!streets.has(l)) streets.set(l, s); }
/** Half the breadth of a body, metres. */
const HALF_M = 0.225;

test("every way home ends at a street door of a house that has one there", () => {
  const doors = map.buildings.filter((q) => !q.hidden && !q.outline && Math.hypot((q.box[0] + q.box[1]) / 2 - f.cx, (q.box[2] + q.box[3]) / 2 - f.cz) * M < 480)
    .flatMap((q) => { const plan = pompeiiHouse(q); return plan ? plan.doors.filter(([from]) => from === "street").map(([, , x, z]) => plan.world(x, z)) : []; });
  let homes = 0;
  for (const [lane, { homes: all }] of Object.entries(HOME_LANES)) for (const [[u, v]] of all) {
    const [x, z] = f.at(u, v), near = Math.min(...doors.map((d) => Math.hypot(d[0] - x, d[1] - z))) * M;
    assert.ok(near < 0.2, `${lane} ends ${near.toFixed(2)} m from a door at ${u}, ${v}`);
    homes++;
  }
  assert.ok(homes > 80, `${homes} houses`);
  assert.equal(streets.size, homes, "somebody lives in each");
});

test("no way goes through a wall: a body 45 cm broad is clear of every building but the house it comes from", () => {
  const faults: string[] = [];
  for (const [{ points }] of streets) {
    const home = houseAt(points[0]![0], points[0]![2])!;
    let out = false;
    for (let i = 1; i < points.length; i++) {
      const [x0, , z0] = points[i - 1]!, [x1, , z1] = points[i]!, long = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil((long * M) / 0.1)), nx = -(z1 - z0) / (long || 1), nz = (x1 - x0) / (long || 1);
      for (let k = 0; k < n; k++) {
        const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n, hits = [-HALF_M, 0, HALF_M].map((side) => houseAt(x + (nx * side) / M, z + (nz * side) / M)).filter((q) => q !== undefined);
        if (!hits.length) out = true;
        else if (out || hits.some((q) => q.index !== home.index)) faults.push(`in building ${hits[0]!.index} at ${uv(x, z)}`);
      }
    }
    assert.ok(out, "comes out of the house");
  }
  assert.deepEqual([...new Set(faults)].slice(0, 20), [], `${faults.length} faults`);
});

test("people walk on the pavement or on the road, not along the edge with a foot in the kerb", () => {
  let edge = 0, all = 0;
  for (const [{ points }] of streets) for (let i = 1; i < points.length; i++) {
    const [x0, , z0] = points[i - 1]!, [x1, , z1] = points[i]!, long = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / long, nz = (x1 - x0) / long, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    const [left, right] = [-0.15, 0.15].map((side) => streetLevel(map, x + (nx * side) / M, z + (nz * side) / M)) as [number, number];
    all += long;
    if (Math.abs(left - right) * M > 0.05) edge += long;
  }
  assert.ok(edge / all < 0.04, `${((edge / all) * 100).toFixed(1)} % of the ways run on an edge`);
});

test("a way starts with the whole body behind the house front", () => {
  for (const [{ points }] of streets) {
    const [x, , z] = points[0]!, home = houseAt(x, z);
    assert.ok(home, `starts in the open at ${uv(x, z)}`);
    const [x1, , z1] = points[1]!, long = Math.hypot(x1 - x, z1 - z), ahead = 0.3 / M;
    assert.equal(houseAt(x + ((x1 - x) / long) * ahead, z + ((z1 - z) / long) * ahead)?.index, home.index, `half out of the door at ${uv(x, z)}`);
  }
});

test("nobody comes into view or goes out of it but through a house door or a door of the corridor", () => {
  const STEP = 0.02, seen = (minute: number): Map<number, readonly number[]> => { const all = new Map<number, readonly number[]>(); spectatorsAt(map, b, minute, (p) => { all.set(p.index, p.at); }); return all; };
  const hours = showHours()!, faults: string[] = [], reach = (66 * STEP + 0.4) / M;
  const cryptaDoors = [-45.2, 45.2].map((u) => f.at(u, 0));
  let changes = 0;
  const during = (from: number, to: number): number[] => Array.from({ length: 30 }, (_, k) => from + ((to - from) * k) / 29);
  for (const minute of [...during(hours.open - LONGEST_LEAD_MIN, hours.games + 2), ...during(hours.out - 1, hours.end + LONGEST_LEAD_MIN)]) {
    const before = seen(minute), after = seen(minute + STEP);
    for (const [one, other] of [[before, after], [after, before]] as const) for (const [index, at] of one) {
      if (other.has(index)) continue;
      changes++;
      const [x = 0, , z = 0] = at, inHouse = [0, 1, 2, 3, 4, 5, 6, 7].some((k) => houseAt(x + reach * Math.cos((k * Math.PI) / 4), z + reach * Math.sin((k * Math.PI) / 4)));
      // Inside the building people go into the dark of the corridor and come out of a passage mouth.
      const inArena = ((x - f.cx) * f.ux + (z - f.cz) * f.uz) ** 2 / (62 / M) ** 2 + ((x - f.cx) * f.vx + (z - f.cz) * f.vz) ** 2 / (47 / M) ** 2 < 1 || cryptaDoors.some((d) => Math.hypot(d[0] - x, d[1] - z) * M < 4);
      if (!inHouse && !inArena) faults.push(`${index} at ${uv(x, z)}, minute ${minute}`);
    }
  }
  assert.ok(changes > 100, `${changes} people came or went`);
  assert.deepEqual(faults.slice(0, 20), [], `${faults.length} in the open`);
});

test("the longest way and its part before the turn at the opening fit the minutes the crowd is asked for", () => {
  for (const s of streets.values()) {
    const way = wayToSeat(map, b, s);
    assert.ok(wayMinutes(way) < LONGEST_WALK_MIN && ((way.joins * M - 150) / 66) < LONGEST_LEAD_MIN, `${s.base}: ${wayMinutes(way).toFixed(1)} minutes`);
  }
});
