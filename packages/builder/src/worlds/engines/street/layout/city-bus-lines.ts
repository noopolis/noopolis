// The way each bus line is driven through its streets, worked out once for the session's road data.
import { CITY_UNIT } from "@noopolis/model";
import { packBusStreets } from "./city-bus-streets.ts";
import type { CityMap } from "./city-map-data.ts";
import type { SessionTrafficRoadMeta } from "./city-traffic-codec.ts";
import { packBusLines, type BusLinePiece } from "./street-bus-lines.ts";
import type { Point2 } from "./street-path-types.ts";
import { buildRoadRoom, type RoadRoom } from "./street-road-room.ts";

/** The axles of a 12 m bus before and behind its middle, and half its width. */
const FRONT = 3.5 / CITY_UNIT, REAR = 2.7 / CITY_UNIT, HALF_WIDE = 1.275 / CITY_UNIT;
type Placed = readonly [x: number, z: number, heading: number];
const STEP = .2, ROUND = 4, ROUNDS = 4, ASIDE = .7, EVERY = 2, U_TURN = -.59, ACROSS = 5 / CITY_UNIT, WRAP = 40, MEET = 3, TURN_SHORT = 1.8 / CITY_UNIT, OFF_LINE = .04, OFF_TURN = .035;
type DrivenPose = BusLinePiece["poses"][number];
type Spot = { x: number; z: number; d: number };

/** Each point as the mean of the ones around it; the ends stay. */
const smooth = (track: readonly Point2[]): Point2[] => track.map((_, j): Point2 => {
  const reach = Math.min(ROUND, j, track.length - 1 - j);
  let x = 0, z = 0;
  for (let n = j - reach; n <= j + reach; n++) { x += track[n]![0]; z += track[n]![1]; }
  return [x / (2 * reach + 1), z / (2 * reach + 1)];
});

/** A bus line knows only its corners, so a bus stood askew between them and swung over the kerb at each one. This drives
 * the line once with both axles on the street and notes the driven poses beside each piece of it. */
export function busLineOnStreet(points: readonly Point2[], between: RoadRoom["between"]): BusLinePiece[] {
  const line: Spot[] = [];
  let d = 0;
  for (const [x, z] of points) {
    const last = line[line.length - 1], far = last ? Math.hypot(x - last.x, z - last.z) : Infinity;
    if (far > .1) line.push({ x, z, d: last ? (d += far) : 0 });
  }
  const own = [...line];
  if (line.length < 2) return [];
  const turnsRound = (a: Spot, b: Spot, c: Spot, e: Spot): boolean => ((b.x - a.x) * (e.x - c.x) + (b.z - a.z) * (e.z - c.z)) / ((b.d - a.d) * (e.d - c.d)) < U_TURN;
  // The line closes where it began and goes on there, unless the bus turns round.
  const last = line.length - 1, ring = Math.hypot(line[0]!.x - line[last]!.x, line[0]!.z - line[last]!.z) < .1 && !turnsRound(line[last - 1]!, line[last]!, line[0]!, line[1]!);
  if (ring) {
    const wrap = Math.min(WRAP, d / 2), on = (at: number): Spot => {
      const k = line.findIndex((p) => p.d > at), a = line[k - 1]!, b = line[k]!, f = (at - a.d) / (b.d - a.d);
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, d: at };
    };
    const before = [on(d - wrap), ...line.filter((p, i) => i < last && p.d > d - wrap)].map((p) => ({ ...p, d: p.d - d }));
    const after = [...line.filter((p, i) => i && p.d < wrap), on(wrap)].map((p) => ({ ...p, d: p.d + d }));
    line.unshift(...before); line.push(...after);
  }
  // Where the line turns round on the spot, the bus does not look past the end. A short step across to the other lane
  // between the two ways is not driven.
  const end = line.length - 1;
  const wayInto = (i: number): [Spot, Spot] => i ? [line[i - 1]!, line[i]!] : [line[end - 1]!, line[end]!], wayFrom = (i: number): [Spot, Spot] => i < end ? [line[i]!, line[i + 1]!] : [line[0]!, line[1]!];
  const legs: [from: number, to: number][] = [[line[0]!.d, line[end]!.d]], cut = (to: number, from: number): void => { legs[legs.length - 1]![1] = to; legs.push([from, line[end]!.d]); };
  const across = (i: number): boolean => line[i + 1]!.d - line[i]!.d < ACROSS && (ring ? i > 0 && i + 1 < end : true) && turnsRound(...wayInto(i), ...wayFrom(i + 1));
  for (let i = 0; i < end; i++) {
    if (across(i)) { if (!i) legs[0]![0] = line[1]!.d; else if (i + 1 === end) legs[legs.length - 1]![1] = line[i]!.d; else cut(line[i]!.d, line[i + 1]!.d); i++; }
    if (i && i < end && turnsRound(line[i - 1]!, line[i]!, line[i]!, line[i + 1]!)) cut(line[i]!.d, line[i]!.d);
  }
  const runs = legs.map(([from, to]) => {
    const count = Math.max(1, Math.ceil((to - from) / STEP)), step = (to - from) / count;
    let k = 0, track = smooth(Array.from({ length: count + 1 }, (_, j): Point2 => {
      const at = Math.min(to, from + j * step);
      while (k + 2 < line.length && line[k + 1]!.d < at - 1e-9) k++;
      const a = line[k]!, b = line[k + 1]!, f = (at - a.d) / (b.d - a.d);
      return [a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f];
    }));
    for (let round = 0; round < ROUNDS; round++) {
      const aside = smooth(track.map(([x, z]): Point2 => { const [bx, bz] = between(x, z, HALF_WIDE); return [bx - x, bz - z]; }));
      // It moves aside slowly, so it goes on along its line also where that leaves the streets.
      const most = aside.map(([x, z]) => Math.hypot(x, z));
      for (let j = 1; j <= count; j++) most[j] = Math.min(most[j]!, most[j - 1]! + step * ASIDE);
      for (let j = count; j-- > 0;) most[j] = Math.min(most[j]!, most[j + 1]! + step * ASIDE);
      track = track.map(([x, z], j): Point2 => { const [ax, az] = aside[j]!, f = most[j]! / (Math.hypot(ax, az) || 1); return [x + ax * f, z + az * f]; });
    }
    const spot = (at: number): Point2 => {
      const n = (at - from) / step, j = Math.max(0, Math.min(count - 1, Math.floor(n))), a = track[j]!, b = track[j + 1]!, f = n - j;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    };
    const onAxles = (at: number): Placed => {
      let reach = 1, front = spot(at + FRONT), rear = spot(at - REAR);
      // Round a corner the way between the axles is longer than the bus.
      for (let look = 0; look < 6; look++) {
        reach = Math.min(1.6, reach * (FRONT + REAR) / (Math.hypot(front[0] - rear[0], front[1] - rear[1]) || 1));
        front = spot(at + FRONT * reach); rear = spot(at - REAR * reach);
      }
      const f = REAR / (FRONT + REAR);
      return [rear[0] + (front[0] - rear[0]) * f, rear[1] + (front[1] - rear[1]) * f, Math.atan2(front[1] - rear[1], front[0] - rear[0])];
    };
    // It comes to a turning point with its front axle, not with its middle, and stands straight there.
    const straight = Math.min(FRONT, (to - from) / 2), short = Math.min(TURN_SHORT, straight);
    return { first: from + short, last: to - short, pose: (at: number): Placed => {
      const inner = Math.max(from + straight, Math.min(to - straight, at)), on = Math.max(from + short, Math.min(to - short, at)) - inner, [x, z, h] = onAxles(inner);
      return [x + Math.cos(h) * on, z + Math.sin(h) * on, h];
    } };
  });
  // Both ways of a turning point meet on the same spot.
  const meets = runs.map((run, i): Point2 => {
    const next = runs[(i + 1) % runs.length]!, [ax, az] = run.pose(run.last), [bx, bz] = next.pose(next.first);
    return ring && i === runs.length - 1 ? [0, 0] : [(bx - ax) / 2, (bz - az) / 2];
  });
  const poseOn = (run: (typeof runs)[number], at: number): Placed => {
    const i = runs.indexOf(run), [x, z, h] = run.pose(at), [ax, az] = meets[(i || runs.length) - 1]!, [bx, bz] = meets[i]!;
    const first = Math.max(0, 1 - Math.max(0, at - run.first) / MEET), last = Math.max(0, 1 - Math.max(0, run.last - at) / MEET);
    return [x - ax * first + bx * last, z - az * first + bz * last, h];
  };
  return own.map(({ x, z, d: start }, i): BusLinePiece => {
    const next = own[i + 1];
    if (!next) return { x, z, poses: [] };
    const middle = (start + next.d) / 2, k = legs.findIndex(([, to]) => middle < to), run = runs[k], all: DrivenPose[] = [];
    if (!run || middle < legs[k]![0]) {
      // The step across a turning point: it stands, then it has turned round.
      const after = run ?? runs[0]!, before = runs[(k < 0 ? runs.length : k || runs.length) - 1]!, a = poseOn(before, before.last), b = poseOn(after, after.first);
      return { x, z, poses: [[0, ...a], [.5, ...a], [.5, ...b], [1, ...b]] };
    }
    const steps = Math.ceil((next.d - start) / (STEP * EVERY));
    for (let n = 0; n <= steps; n++) all.push([n / steps, ...poseOn(run, start + (next.d - start) * n / steps)]);
    // Keep the poses a straight line between their neighbours would miss.
    const poses = [all[0]!];
    for (let from = 0; from + 1 < all.length;) {
      let to = from + 1;
      while (to + 1 < all.length && onLine(all, from, to + 1)) to++;
      poses.push(all[to]!); from = to;
    }
    return { x, z, poses };
  });
}

function onLine(all: readonly DrivenPose[], from: number, to: number): boolean {
  const a = all[from]!, b = all[to]!, turn = (g: number, h: number): number => Math.atan2(Math.sin(h - g), Math.cos(h - g)), whole = turn(a[3], b[3]);
  if (Math.abs(whole) > 1) return false;
  for (let i = from + 1; i < to; i++) {
    const p = all[i]!, f = (p[0] - a[0]) / (b[0] - a[0] || 1);
    if (Math.hypot(a[1] + (b[1] - a[1]) * f - p[1], a[2] + (b[2] - a[2]) * f - p[2]) > OFF_LINE || Math.abs(turn(a[3] + whole * f, p[3])) > OFF_TURN) return false;
  }
  return true;
}

/** Notes the streets under the bus lines and the way each line is driven there in the road data, and gives those ways. */
export function noteBusLines(
  map: CityMap, services: Readonly<Record<string, { mode?: string | undefined; stops?: { path?: number[][] | undefined }[] | undefined }>>, road: SessionTrafficRoadMeta, driveSide: "left" | "right",
): number[][][] {
  const paths = new Map(Object.entries(services).flatMap(([id, { mode, stops }]) => mode === "bus" && stops ? [[id, stops.flatMap(({ path }) => path ?? [])] as const] : []));
  road.busStreets = packBusStreets(map, [...paths.values()]);
  const between = buildRoadRoom(road, driveSide, true)?.between, lines = new Map<string, BusLinePiece[]>();
  if (between) for (const [id, path] of paths) {
    const line = busLineOnStreet(path.map(([, x = 0, , z = 0]): Point2 => [x, z]), between);
    if (line.length > 1) lines.set(id, line);
  }
  if (lines.size) road.busLines = packBusLines(lines);
  return Array.from(paths, ([id, path]) => lines.get(id)?.flatMap(({ poses }) => poses.map(([f, x, z, h]) => [f, x, 0, z, h])) ?? path);
}
