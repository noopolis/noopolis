import assert from "node:assert/strict";
import { it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { busLineOnStreet, noteBusLines } from "./city-bus-lines.ts";
import { cityMap } from "./city-map-data.ts";
import { wayHalfWidth } from "./city-map-way-width.ts";
import type { SessionTrafficRoadMeta } from "./city-traffic-codec.ts";
import { busLine, packBusLines, readBusLines, type BusLine } from "./street-bus-lines.ts";
import type { Point2 } from "./street-path-types.ts";
import { buildRoadRoom } from "./street-road-room.ts";

const M = 1 / CITY_UNIT, HALF = 1.2;
const streets: readonly (readonly Point2[])[] = [[[0, 0], [40, 0]], [[40, 0], [40, 40]]];
const packed = streets.map((way) => [HALF * 100, ...way.flatMap(([x, z], i) => [(x - (way[i - 1]?.[0] ?? 0)) * 100, (z - (way[i - 1]?.[1] ?? 0)) * 100])].join(",")).join(";");
const room = buildRoadRoom({ nodes: "0", links: "0", halves: "0", busStreets: packed }, "right", true)!;

/** How far the worst wheel stands outside every street, scene units. */
const outside = ([x, z, h]: readonly [number, number, number], ways: readonly { points: readonly Point2[]; half: number }[]): number => Math.max(...[[3.5, 1.2], [3.5, -1.2], [-2.7, 1.2], [-2.7, -1.2]].map(([along, across]) => {
  const wx = x + (Math.cos(h) * along! - Math.sin(h) * across!) * M, wz = z + (Math.sin(h) * along! + Math.cos(h) * across!) * M;
  return Math.min(...ways.flatMap(({ points, half }) => points.slice(1).map((b, i) => {
    const a = points[i]!, dx = b[0] - a[0], dz = b[1] - a[1], f = Math.max(0, Math.min(1, ((wx - a[0]) * dx + (wz - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(wx - a[0] - dx * f, wz - a[1] - dz * f) - half;
  })));
}));
const poses = (line: BusLine, step = .2): (readonly [number, number, number])[] => Array.from({ length: Math.ceil(line.length / step) }, (_, i) => line.at(i * step));

// Out along one lane and back along the other; at both ends the line steps across to the other lane.
const there: Point2[] = [[2, .8], [39.2, .8], [39.2, 38]], back: Point2[] = [[40.8, 38], [40.8, -.8], [2, -.8]], loop = [...there, ...back, there[0]!];
const ways = streets.map((points) => ({ points, half: HALF }));

it("a bus takes a corner and a turning point with every wheel on the street, where its bare line does not", () => {
  const line = busLine(busLineOnStreet(loop, room.between));
  const bare = busLine(loop.map(([x, z], i) => { const [X, Z] = loop[i + 1] ?? [x, z], h = Math.atan2(Z - z, X - x); return { x, z, poses: [[0, x, z, h], [1, X, Z, h]] }; }));
  assert.ok(Math.max(...poses(bare).map((pose) => outside(pose, ways))) > 1 * M, "the bare line leaves the street");
  const worst = Math.max(...poses(line).map((pose) => outside(pose, ways)));
  assert.ok(worst < .3 * M, `a wheel stands ${(worst / M).toFixed(2)} m off the street`);
});

it("a bus never stands half turned at a turning point: it drives straight up to it and has then turned round", () => {
  const all = poses(busLine(busLineOnStreet(loop, room.between)), .05);
  let round = 0;
  all.forEach((pose, i) => {
    const next = all[(i + 1) % all.length]!, turn = Math.abs(Math.atan2(Math.sin(next[2] - pose[2]), Math.cos(next[2] - pose[2])));
    if (turn > 2.2) { round++; assert.ok(Math.hypot(next[0] - pose[0], next[1] - pose[1]) < .5 * M); }
    else assert.ok(turn < .12, `turns ${turn.toFixed(2)} at once near ${pose[0].toFixed(1)}, ${pose[1].toFixed(1)}`);
  });
  assert.equal(round, 2);
});

it("the packed line finds the place of a bus of the session, on its own way where it passes a street twice", () => {
  const pieces = busLineOnStreet(loop, room.between), line = busLine(pieces), read = readBusLines(packBusLines(new Map([["line-bus-1", pieces]]))).get("line-bus-1")!;
  assert.ok(Math.abs(read.length - line.length) < .05);
  for (let d = .5; d < line.length; d += 1.7) {
    const [x, z, h] = line.at(d), [X, Z, H] = read.at(d);
    assert.ok(Math.hypot(X - x, Z - z) < .03 && Math.cos(H - h) > .999);
  }
  assert.ok(read.find(20, .8, 0) < 20 && read.find(20, .8, Math.PI) > line.length - 25);
  assert.ok(Math.cos(read.at(read.find(20, -.8, Math.PI))[2] - Math.PI) > .99);
});

it("Florence: the lines drive on real streets and keep every stop within 3 m", () => {
  const map = cityMap("florence"), road: SessionTrafficRoadMeta = { nodes: "0", links: "0", halves: "0" };
  // Via dell'Agnolo, a lane 3.6 m wide, there and back beside it.
  const way = map.ways.filter((w) => w.name === "Via dell'Agnolo").sort((a, b) => b.points.length - a.points.length)[0]!, [a, b] = [way.points[0]!, way.points[way.points.length - 1]!];
  const h = Math.atan2(b[1] - a[1], b[0] - a[0]), off = 1.5 * M, side = (p: Point2, s: number, heading: number): number[] => [0, p[0] - Math.sin(h) * off * s, .32, p[1] + Math.cos(h) * off * s, heading];
  const out = way.points.map((p) => side(p, 1, h)), home = way.points.map((p) => side(p, -1, h + Math.PI)).reverse();
  const stops = [{ path: out }, { path: [out[out.length - 1]!, ...home] }, { path: [home[home.length - 1]!, out[0]!] }];
  noteBusLines(map, { "line-bus-1": { mode: "bus", stops } }, road, "right");
  const line = readBusLines(road.busLines!).get("line-bus-1")!, around = map.ways.filter((w) => w.points.some((p) => Math.hypot(p[0] - a[0], p[1] - a[1]) < 200)).map((w) => ({ points: w.points as readonly Point2[], half: wayHalfWidth(w) }));
  const worst = Math.max(...poses(line, .5).map((pose) => outside(pose, around)));
  assert.ok(worst < .3 * M, `a wheel stands ${(worst / M).toFixed(2)} m off the street`);
  for (const { path } of stops) {
    const [, x = 0, , z = 0, heading = 0] = path[path.length - 1]!, [X, Z] = line.at(line.find(x, z, heading));
    assert.ok(Math.hypot(X - x, Z - z) < 3 * M, `${(Math.hypot(X - x, Z - z) / M).toFixed(2)} m from its stop`);
  }
});
