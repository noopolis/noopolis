// People who stay on a square choose their places on their own, and those who cross it walk straight: two could end up
// inside each other. Whoever comes too close makes room, more the closer they are, so nobody jumps.
import { CITY_UNIT } from "@noopolis/model";
import { pointInRing } from "./city-map-plane.ts";
import type { CrowdPlaceArea } from "./street-crowd-index.ts";

interface Pose { readonly id: string; readonly x: number; readonly y: number; readonly z: number; readonly activity: string; readonly heading: number; readonly moving: boolean }
const APART = .56 / CITY_UNIT, FLOOR = .5, ROUNDS = 6;
/** From how far ahead somebody who walks begins to go round another. */
const AHEAD = 1.4 / CITY_UNIT;

/** The same poses with nobody nearer to another than an arm's width. Whoever sits, and everyone `fixed` names, keeps their place. */
export function keepApart<T extends Pose>(poses: readonly T[], fixed: (id: string) => boolean): T[] {
  const at = new Float64Array(poses.length * 2), order = poses.map((_, i) => i), still = poses.map((pose) => pose.activity === "sitting" || fixed(pose.id));
  poses.forEach((pose, i) => { at[i * 2] = pose.x; at[i * 2 + 1] = pose.z; });
  let moved = false;
  for (let round = 0, close = true; close && round < ROUNDS; round++) {
    close = false;
    order.sort((a, b) => at[a * 2]! - at[b * 2]! || a - b);
    for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) {
      const a = order[i]!, b = order[j]!, dx = at[b * 2]! - at[a * 2]!, dz = at[b * 2 + 1]! - at[a * 2 + 1]!;
      if (dx >= AHEAD) break;
      const far = Math.hypot(dx, dz);
      if (far >= AHEAD || still[a] && still[b] || Math.abs(poses[a]!.y - poses[b]!.y) > FLOOR) continue;
      const p = poses[a]!, q = poses[b]!;
      // The way one of them walks as the other sees it.
      const wx = (p.moving ? Math.cos(p.heading) : 0) - (q.moving ? Math.cos(q.heading) : 0), wz = (p.moving ? Math.sin(p.heading) : 0) - (q.moving ? Math.sin(q.heading) : 0), pace = Math.hypot(wx, wz);
      let ux = 1, uz = 0, room = APART - far;
      if (pace > .1) {
        // Going round is a step aside, begun early: a push straight away from the other would turn over as they pass.
        // The side is the one they had before anybody made room, so that it never turns over either.
        const side = (q.z - p.z) * wx - (q.x - p.x) * wz < 0 ? -1 : 1, along = (dx * wx + dz * wz) / pace;
        ux = -wz / pace * side;
        uz = wx / pace * side;
        room = APART * (1 - (along / AHEAD) ** 2) ** 2 - (dz * wx - dx * wz) / pace * side;
      } else if (far > 1e-6) {
        ux = dx / far;
        uz = dz / far;
      }
      if (room <= 1e-6) continue;
      const first = still[a] ? 0 : still[b] ? room : room / 2;
      at[a * 2] = at[a * 2]! - ux * first;
      at[a * 2 + 1] = at[a * 2 + 1]! - uz * first;
      at[b * 2] = at[b * 2]! + ux * (room - first);
      at[b * 2 + 1] = at[b * 2 + 1]! + uz * (room - first);
      close = moved = true;
    }
  }
  return moved ? poses.map((pose, i) => at[i * 2] === pose.x && at[i * 2 + 1] === pose.z ? pose : { ...pose, x: at[i * 2]!, z: at[i * 2 + 1]! }) : [...poses];
}

/** The last step of a group or the line between two groups can reach an obstacle even when both centres are clear. */
export function clearObstacles<T extends Pose>(poses: T[], area: CrowdPlaceArea, blocked?: (x: number, z: number) => boolean): T[] {
  const { obstructed, ring } = area;
  if (!obstructed || !ring) return poses;
  for (const [i, pose] of poses.entries()) {
    if (pose.activity === "sitting" || !obstructed(pose.x, pose.z)) continue;
    // A small step clears a chair. Widen the search quickly across a garden or a pond.
    search: for (let radius = APART / 2; radius <= 2 * Math.hypot(area.halfW, area.halfD); radius *= 1.5) {
      for (let j = 0; j < 8; j++) {
        const angle = j * Math.PI / 4, x = pose.x + radius * Math.cos(angle), z = pose.z + radius * Math.sin(angle);
        if (!pointInRing([x, z], ring) || blocked?.(x, z) || obstructed(x, z)) continue;
        if (poses.some((p) => p !== pose && (p.x - x) ** 2 + (p.z - z) ** 2 < APART ** 2)) continue;
        poses[i] = { ...pose, x, z, y: area.y + (area.rise?.(x, z) ?? 0) };
        break search;
      }
    }
  }
  return poses;
}
