import { sampleTurn } from "./street-turns.ts";
import type { Point3 } from "./street-turns.ts";
import type { DriveRange, SampledPath } from "./street-paths-graph.ts";

// One station per row: progress, then x, y, z and heading.
export type ClearanceRows = number[][];
type Pose4 = [number, number, number, number];

const round = (n: number, unit: number) => Math.round(n * unit) / unit;
const yaw = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const pose = (at: Point3, angle: number): Pose4 => [...at, angle];
export const indoorTripFraction = 0.12;
const navigationRanges = new WeakMap<ClearanceRows, [number, number]>();
export const nativeRoadRange = (rows: ClearanceRows): [number, number] | undefined => navigationRanges.get(rows);

// A native route advances linearly in progress. Only a turn needs extra samples.
// Measure position and heading at three places so inflections are represented too.
export function streetClearancePath(path: SampledPath | null | undefined, fromDoor?: boolean, toDoor?: boolean): ClearanceRows | null {
  if (!path?.driveRange) return null;
  return stations(path, fromDoor, toDoor, path.driveRange);
}

// A public service follows the entire directed leg between two stops.
export function serviceStations(path: SampledPath): ClearanceRows {
  return stations(path, false, false, { start: 0, end: path.length, entry: path.at(0), exit: path.at(1) });
}

function stations(path: SampledPath, fromDoor: boolean | undefined, toDoor: boolean | undefined, range: DriveRange): ClearanceRows {
  const lead = fromDoor ? indoorTripFraction : 0;
  const span = 1 - lead - (toDoor ? indoorTripFraction : 0);
  const rows: ClearanceRows = [];
  function add(progress: number, body: number[]): void {
    const row = [round(progress, 1e8), ...body.map((v) => round(v, 1e5))];
    if (rows.length && row[0] === rows.at(-1)![0]) rows[rows.length - 1] = row;
    else rows.push(row);
  }
  const progress = (distance: number) => lead + (span * distance) / path.length;
  const { entry, exit } = range;
  add(0, pose(entry.at, entry.heading));
  let metres = 0, start: number | undefined, end: number | undefined;
  for (const leg of path.legs) {
    const begin = metres;
    metres += leg.length;
    if (begin >= range.end || metres <= range.start) continue;
    if (["lane", "road", "junction", "regional-road"].includes(leg.surface ?? "")) {
      start ??= round(progress(begin), 1e8);
      end = round(progress(metres), 1e8);
    }
    if (!leg.curve) {
      const heading = Math.atan2(leg.to[2] - leg.from[2], leg.to[0] - leg.from[0]);
      add(progress(begin), pose(leg.from, heading));
      add(progress(metres), pose(leg.to, heading));
      continue;
    }
    const at = (t: number): Pose4 => {
      const c = sampleTurn(leg, leg.length * t);
      return pose(c.at, c.heading);
    };
    const first = at(0);
    add(progress(begin), first);
    function fit(lo: number, a: Pose4, hi: number, b: Pose4, level: number): void {
      const mid = (lo + hi) / 2,
        center = at(mid),
        turn = yaw(a[3], b[3]);
      function error(t: number, sample: Pose4): boolean {
        const position = Math.hypot(...([0, 1, 2] as const).map((i) => sample[i] - (a[i] + t * (b[i] - a[i]))));
        return position > 0.012 || Math.abs(yaw(a[3] + t * turn, sample[3])) > 0.018;
      }
      if (
        level < 12 &&
        (Math.abs(turn) > 0.36 ||
          error(0.5, center) ||
          error(0.25, at((lo + mid) / 2)) ||
          error(0.75, at((mid + hi) / 2)))
      ) {
        fit(lo, a, mid, center, level + 1);
        fit(mid, center, hi, b, level + 1);
      } else add(progress(begin + hi * leg.length), b);
    }
    fit(0, first, 1, at(1), 0);
  }
  add(1, pose(exit.at, exit.heading));
  if (start !== undefined && end !== undefined && end > start) navigationRanges.set(rows, [start, end]);
  return rows;
}
