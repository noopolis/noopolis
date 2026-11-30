// @ts-nocheck
import { sampleTurn } from "./street-turns.ts";

const round = (n, unit) => Math.round(n * unit) / unit;
const yaw = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const pose = (at, angle) => [...at, angle];
export const indoorTripFraction = 0.12;
const navigationRanges = new WeakMap();
export const nativeRoadRange = rows => navigationRanges.get(rows);

// A native route advances linearly in progress. Only a turn needs extra samples.
// Measure position and heading at three places so inflections are represented too.
export function streetClearancePath(path, fromDoor, toDoor) {
  if (!path?.driveRange) return null;
  return stations(path, fromDoor, toDoor, path.driveRange);
}

// A public service follows the entire directed leg between two stops.
export function serviceStations(path) {
  return stations(path, false, false, { start: 0, end: path.length, entry: path.at(0), exit: path.at(1) });
}

function stations(path, fromDoor, toDoor, range) {
  const lead = fromDoor ? indoorTripFraction : 0;
  const span = 1 - lead - (toDoor ? indoorTripFraction : 0);
  const rows = [];
  function add(progress, body) {
    const row = [round(progress, 1e8), ...body.map((v) => round(v, 1e5))];
    if (rows.length && row[0] === rows.at(-1)[0]) rows[rows.length - 1] = row;
    else rows.push(row);
  }
  const progress = (distance) => lead + (span * distance) / path.length;
  const { entry, exit } = range;
  add(0, pose(entry.at, entry.heading));
  let metres = 0, start, end;
  for (const leg of path.legs) {
    const begin = metres;
    metres += leg.length;
    if (begin >= range.end || metres <= range.start) continue;
    if (["lane", "road", "junction", "regional-road"].includes(leg.surface)) {
      start ??= round(progress(begin), 1e8);
      end = round(progress(metres), 1e8);
    }
    if (!leg.curve) {
      const heading = Math.atan2(leg.to[2] - leg.from[2], leg.to[0] - leg.from[0]);
      add(progress(begin), pose(leg.from, heading));
      add(progress(metres), pose(leg.to, heading));
      continue;
    }
    const at = (t) => {
      const c = sampleTurn(leg, leg.length * t);
      return pose(c.at, c.heading);
    };
    const first = at(0);
    add(progress(begin), first);
    function fit(lo, a, hi, b, level) {
      const mid = (lo + hi) / 2,
        center = at(mid),
        turn = yaw(a[3], b[3]);
      function error(t, sample) {
        const position = Math.hypot(...[0, 1, 2].map((i) => sample[i] - (a[i] + t * (b[i] - a[i]))));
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
  if (start !== undefined && end > start) navigationRanges.set(rows, [start, end]);
  return rows;
}
