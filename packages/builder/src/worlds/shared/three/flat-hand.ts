// Both hands use the same local bind frame, reflected across X on the left.
// The wrist keeps its existing body transform for prop attachment. Its next
// unused slot carries the skin and another follows the arm inside the cuff.
import { Quaternion, Vector3 } from "three";
import type { JointTurns } from "./flat-fingers.ts";
import { handData } from "./flat-hand-data.ts";

export function cuffWrist(taller: boolean, sign: number): Vector3 {
  const [x, y, z] = handData(taller).wrist;
  return new Vector3(-sign * x, y, z);
}

function write(dst: Int16Array, slot: number, turn: Quaternion, at: Vector3): void {
  const i = slot * 8, n = 32767;
  dst[i] = Math.round(n * turn.x); dst[i + 1] = Math.round(n * turn.y);
  dst[i + 2] = Math.round(n * turn.z); dst[i + 3] = Math.round(n * turn.w);
  dst[i + 4] = Math.round(at.x * n / 4); dst[i + 5] = Math.round(at.y * n / 4); dst[i + 6] = Math.round(at.z * n / 4);
}

const first = [2, 6, 10, 14, 17];
const origin = new Vector3(), pivot = new Vector3(), next = new Vector3();
const parent = new Quaternion(), delta = new Quaternion(), base = new Quaternion(), rest = new Quaternion();
function mirrored(q: Quaternion, sign: number) {
  q.y *= -sign;
  q.z *= -sign;
  return q.normalize();
}

// Only contacts with a matching corrective shape may drive this palette.
const fitted = [false, true].map(tall => new Set(Object.values(handData(tall).contacts).map(c => c.fingers)));

type Selection = { fingers: JointTurns; weight: number };
const selections = new WeakMap<Int16Array, Map<number, Selection>>();
export const selectedHand = (dst: Int16Array, sign: number) => selections.get(dst)?.get(sign);

export function applyHand(dst: Int16Array, taller: boolean, sign: number, wrist: Vector3, turn: Quaternion,
  turns?: JointTurns, amount = 1, fallback = "rest", ratio = 1, time = 0, away = 0): void {
  const data = handData(taller), neutral = data.neutral;
  const idle = fallback === "sleep" ? neutral.sleep :
    ["open", "applaud", "wash", "palms"].includes(fallback) ? neutral.open :
    ["laptop", "typing"].includes(fallback) ? neutral.type :
    ["curl", "door", "towel", "handle", "brush", "wheel"].includes(fallback) ? neutral.curl : neutral.rest;
  const valid = turns && fitted[Number(taller)]!.has(turns) && Number.isFinite(amount);
  const fingers = valid ? turns : idle;
  const weight = valid ? Math.min(1, Math.max(0, amount)) : 1;
  let pair = selections.get(dst);
  if (!pair) selections.set(dst, pair = new Map());
  let held = pair.get(sign);
  if (!held) pair.set(sign, held = { fingers, weight });
  held.fingers = fingers;
  held.weight = weight;
  // Alternate thumbs while the other fingers stay anchored on the handles.
  const playing = valid && fallback === "controller";
  const phase = playing ? Math.abs((time + (sign < 0 ? .7 : 2.7)) % 4 - 2) : 2;
  const press = Math.min(1, Math.max(0, (.48 - phase) / .32)) * weight * (1 - away);
  const start = sign > 0 ? 10 : 34;
  base.copy(turn).multiply(mirrored(delta.fromArray(data.alignment), sign)).normalize();
  write(dst, start + 1, base, wrist);
  parent.fromArray(dst, (start - 2) * 8).normalize().multiply(mirrored(delta.fromArray(data.forearm), sign));
  write(dst, start + 5, parent, wrist);
  for (let d = 0; d < 5; d++) {
    parent.copy(base);
    origin.copy(wrist);
    for (let i = 0; i < 3; i++) {
      const index = d * 3 + i, [x, y, z] = data.joints[d]![i]!;
      pivot.set(-sign * x, y, z).multiplyScalar(ratio);
      next.copy(pivot).applyQuaternion(parent).add(origin);
      delta.fromArray(fingers[index]!).normalize();
      if (d === 4 && press) delta.slerp(rest.fromArray(data.button[i]!).normalize(), press * press * (3 - 2 * press));
      if (weight < 1) delta.slerp(rest.fromArray(neutral.rest[index]!).normalize(), 1 - weight);
      parent.multiply(mirrored(delta, sign));
      origin.copy(next).sub(pivot.applyQuaternion(parent));
      write(dst, start + first[d]! + i, parent, origin);
    }
  }
}
