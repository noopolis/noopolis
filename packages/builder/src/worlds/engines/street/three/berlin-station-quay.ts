import { WATER_Y } from "../layout/city-map-levels.ts";
import { metres } from "./berlin-friedrichstrasse.ts";
import { hashOf, rgb, type BackdropSink, type Point3 } from "./city-backdrop-sink.ts";
import { beam, block, jitter, post, spots } from "./city-detail-parts.ts";
import type { Line } from "./city-detail-index.ts";

const CAP = rgb("#b4aa96"), EDGE = rgb("#796854"), IRON = rgb("#304143"), PAINT = rgb("#dfaa45");
const LEAVES = [rgb("#627641"), rgb("#758b46"), rgb("#586534")];

// The two straight Spree banks between the Stadtbahn bridge and the crossing
// at Friedrichstraße. Follow the actual bank, stopping at the landing cutouts.
export function stationQuay(sink: BackdropSink, line: Line, i: number, y: number): boolean {
  const [x, z] = line.points[i]!, [bx, bz] = line.points[i + 1]!;
  const length = line.at[i + 1]! - line.at[i]!;
  const south = x > -337 && x < -303 && Math.abs(x + z + 440.5) < 0.6;
  const north = x > -361 && x < -329 && Math.abs(x + z + 468.6) < 0.45;
  if ((!south && !north) || length < 4) return false;
  const ux = (bx - x) / length, uz = (bz - z) / length;
  const along = (t: number, inset: number, height: number): Point3 =>
    [x + (bx - x) * t + uz * metres(inset), y + metres(height), z + (bz - z) * t - ux * metres(inset)];
  const count = Math.round(length / metres(1.7));
  for (let k = 0; k < count; k++) {
    const t = k / count, end = (k + 1) / count - 0.002;
    const paint = jitter(CAP, hashOf(i * 19 + k), 0.1);
    sink.quad(along(t, 0, 0.08), along(t, 0.5, 0.08), along(end, 0.5, 0.08), along(end, 0, 0.08), paint);
    sink.quad(along(t, 0, 0.08), along(t, 0, 0), along(end, 0, 0), along(end, 0, 0.08), EDGE);
  }
  // The railing on Reichstagufer stops short of the landing for boats.
  if (south) {
    for (const h of [0.42, 0.77, 1.08]) beam(sink, along(0, 0.36, h), along(1, 0.36, h), metres(h === 1.08 ? 0.07 : 0.04), IRON);
    for (let k = 0; k <= count; k++) {
      const [px, py, pz] = along(k / count, 0.36, 0.08);
      post(sink, px, py, pz, metres(0.085), metres(1.03), IRON);
    }
  }
  for (const [t] of spots(line.at, i, metres(6.6))) {
    const [px, py, pz] = along(t, 0.13, 0.08);
    post(sink, px, py, pz, metres(0.21), metres(0.23), IRON);
    block(sink, px, py + metres(0.23), pz, metres(0.31), metres(0.045), metres(0.31), PAINT);
    const [fx, , fz] = along(t, -0.07, 0);
    post(sink, fx, WATER_Y, fz, metres(0.17), py - WATER_Y, IRON);
  }
  if (north) {
    // Low planted margins at the back of the path, under the mapped trees.
    const yaw = Math.atan2(uz, ux);
    const [cx, cy, cz] = along(0.5, 4.65, -0.08);
    block(sink, cx, cy, cz, length - metres(1), metres(0.39), metres(1.4), EDGE, yaw);
    for (let k = 0; k < 16; k++) {
      const h = hashOf(i * 43 + k);
      const [px, py, pz] = along(0.09 + 0.82 * k / 15, 4.65 + ((h % 25) - 12) / 50, 0.31);
      block(sink, px, py, pz, metres(0.95), metres(0.24 + (h % 33) / 100), metres(0.96),
        jitter(LEAVES[h % LEAVES.length]!, h, 0.12), yaw + (h % 19) / 26);
    }
  }
  return true;
}
