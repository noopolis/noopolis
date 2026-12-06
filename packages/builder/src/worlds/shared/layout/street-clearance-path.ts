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
export function streetClearancePath(path: SampledPath | null | undefined, fromDoor?: boolean | number, toDoor?: boolean | number, coarse = false): ClearanceRows | null {
  if (!path?.driveRange) return null;
  return stations(path, fromDoor, toDoor, path.driveRange, coarse);
}

// A public service follows the entire directed leg between two stops.
export function serviceStations(path: SampledPath, coarse = false): ClearanceRows {
  return stations(path, false, false, { start: 0, end: path.length, entry: path.at(0), exit: path.at(1) }, coarse ? "detour" : false);
}

function stations(path: SampledPath, fromDoor: boolean | number | undefined, toDoor: boolean | number | undefined, range: DriveRange, coarse: boolean | "detour" = false): ClearanceRows {
  const lead = typeof fromDoor === "number" ? fromDoor : (fromDoor ? indoorTripFraction : 0);
  const tail = typeof toDoor === "number" ? toDoor : (toDoor ? indoorTripFraction : 0);
  const span = 1 - lead - tail;
  const rows: ClearanceRows = [];
  const posTol = coarse === "detour" ? 0.5 : coarse ? 0.22 : 0.022;
  const yawTol = coarse === "detour" ? 0.9 : coarse ? 0.42 : 0.024;
  const turnTol = coarse === "detour" ? 2.0 : coarse ? 1.5 : 0.5;
  const pScale = 1e7;
  function add(progress: number, body: number[]): void {
    const row = [round(progress, pScale), ...body.map((v) => round(v, 1e4))];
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
    if (["lane", "road", "junction", "regional-road", "quay", "shared-street", "ring-road",
      "access-bridge", "bike-path", "bike-bridge", "tram-street"].includes(leg.surface ?? "")) {
      start ??= round(progress(begin), pScale);
      end = round(progress(metres), pScale);
    }
    if (!leg.curve) {
      const heading = leg.heading ?? Math.atan2(leg.to[2] - leg.from[2], leg.to[0] - leg.from[0]);
      const prev = rows.at(-1);
      if (prev && Math.abs(yaw(prev[4]!, heading)) > Math.PI / 2 &&
          Math.hypot(leg.from[0] - prev[1]!, leg.from[2] - prev[3]!) < 0.01) {
        // Pivot in place in the clear apron before backing straight into a perpendicular stall.
        const base = progress(begin), next = progress(metres), turnSpan = Math.min((next - base) * 0.2, 0.002);
        const steps = 4, delta = yaw(prev[4]!, heading);
        for (let s = 1; s <= steps; s++)
          add(base + (turnSpan * s) / steps, pose(leg.from, s === steps ? heading : yaw(0, prev[4]! + (delta * s) / steps)));
        add(next, pose(leg.to, heading));
        continue;
      }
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
        return position > posTol || Math.abs(yaw(a[3] + t * turn, sample[3])) > yawTol;
      }
      if (
        level < 12 &&
        (Math.abs(turn) > turnTol ||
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
  // Drop redundant intermediate rows that lie on the exact straight segment between their neighbors.
  const pruned: ClearanceRows = rows.length <= 2 ? rows : [rows[0]!];
  if (rows.length > 2) {
    for (let i = 1; i < rows.length - 1; i++) {
      const a = pruned.at(-1)!, b = rows[i]!, c = rows[i + 1]!;
      const dt = c[0]! - a[0]!;
      const sameHeading = Math.abs(yaw(a[4]!, b[4]!)) < 1e-4 && Math.abs(yaw(b[4]!, c[4]!)) < 1e-4;
      if (dt > 0 && sameHeading && b[0]! !== start && b[0]! !== end) {
        const t = (b[0]! - a[0]!) / dt;
        const err = Math.hypot(
          b[1]! - (a[1]! + t * (c[1]! - a[1]!)),
          b[2]! - (a[2]! + t * (c[2]! - a[2]!)),
          b[3]! - (a[3]! + t * (c[3]! - a[3]!)),
        );
        if (err < 0.002) continue;
      }
      pruned.push(b);
    }
    pruned.push(rows.at(-1)!);
  }
  if (start !== undefined && end !== undefined && end > start) navigationRanges.set(pruned, [start, end]);
  return pruned;
}
