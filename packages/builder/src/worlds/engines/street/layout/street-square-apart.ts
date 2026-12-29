// People who stay on a square choose their places on their own, and those who cross it walk straight: two could end up
// inside each other. Whoever comes too close makes room, more the closer they are, so nobody jumps.
import { CITY_UNIT } from "@noopolis/model";

interface Pose { readonly id: string; readonly x: number; readonly y: number; readonly z: number; readonly activity: string }
const APART = .56 / CITY_UNIT, FLOOR = .5, ROUNDS = 4;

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
      if (dx >= APART) break;
      const far = Math.hypot(dx, dz);
      if (far >= APART || still[a] && still[b] || Math.abs(poses[a]!.y - poses[b]!.y) > FLOOR) continue;
      const ux = far > 1e-6 ? dx / far : 1, uz = far > 1e-6 ? dz / far : 0, room = APART - far, first = still[a] ? 0 : still[b] ? room : room / 2;
      at[a * 2] = at[a * 2]! - ux * first;
      at[a * 2 + 1] = at[a * 2 + 1]! - uz * first;
      at[b * 2] = at[b * 2]! + ux * (room - first);
      at[b * 2 + 1] = at[b * 2 + 1]! + uz * (room - first);
      close = moved = true;
    }
  }
  return moved ? poses.map((pose, i) => at[i * 2] === pose.x && at[i * 2 + 1] === pose.z ? pose : { ...pose, x: at[i * 2]!, z: at[i * 2 + 1]! }) : [...poses];
}
