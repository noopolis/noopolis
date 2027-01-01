import { Matrix4, Quaternion } from "three";
import { euler, type Mat3, restPose, robotPillowOffset, skinMatrices, solvePose, type MeshSkin, type Triple } from "../layout/index.ts";
import { alignment, facingHand, type Night } from "./sleep-poses.ts";

// The ordinary home skin uses +X towards the pillow and +Z across the bed.
// Use the same contacts as a close resident, in the standing rig's own units.
export function nightMatrices(skin: MeshSkin, n: Night, size: number, berth: number, unit: number,
  metre: number, seconds: number, leaving: Float32Array): Float32Array {
  const { rest } = skin, p = restPose(rest);
  // Standing skin layout: the root, pelvis, chest and head precede the two three-joint arms.
  const [, pelvis, , head] = rest.joints;
  const a = alignment(n), hip = pelvis![1], m = metre / size;
  const width = Math.abs(Math.sin(a.roll));
  const x = (robotPillowOffset * berth - .064 * unit) / size - (head![1] - hip + .093) - a.z * m;
  const y = .112 + .044 * width, z = (a.x - n.lane) * m;
  p.root = [x, y - hip, z];
  p.pelvis = [Math.PI / 2 - a.roll, -Math.PI / 2, 1.5 * Math.PI];
  p.chest = [-.07 * Math.cos(a.chest) + .004 * Math.sin(seconds * .92), .068 * Math.sin(a.chest), a.chest - a.roll];
  p.head = [.032, .01, a.face - a.chest];
  const face = a.strength("facing"), near = n.side > 0 ? 0 : 1;
  const start = p.hands[near].at, end = rest.handEnds[near];
  for (const i of [0, 1] as const) {
    const sign = i ? -1 : 1, limb = a.limb(sign);
    const length = hip - p.feet[i].at[1], forward = Math.sin(a.roll);
    const top = .5 * (1 - sign * forward);
    const along = .5 * length * (Math.cos(limb.thigh) + Math.cos(limb.shin));
    const across = .5 * length * (Math.sin(limb.thigh) + Math.sin(limb.shin));
    p.feet[i] = { at: [x - along, .052 + .097 * top * width, z + across + sign * .061 * Math.cos(a.roll)],
      pole: [0, .24, forward + .7 * limb.thigh], turn: [1 - a.roll, -Math.PI / 2, 1.5 * Math.PI] };
    const contact = top * (a.strength("spoon", true) + a.strength("shoulder", true));
    const distance = .042 + .259 * Math.abs(limb.reach) + .21 * Math.abs(limb.high);
    const wrist: Triple = [x + distance, .063 + .119 * top + .033 * Math.abs(limb.high),
      z + .231 * limb.reach + sign * (.131 * Math.cos(a.chest) + .125 * limb.high)];
    wrist[2] += (-n.side * .246 * m - n.lane * m - wrist[2]) * contact;
    if (face && i === near) {
      const grip = facingHand(n.side, Math.hypot(...end.map((v, k) => v - start[k]!)) / m);
      const target = [(robotPillowOffset * berth - .064 * unit) / size - grip.z * m, grip.y * m, (grip.x - n.lane) * m];
      for (const axis of [0, 1, 2] as const) wrist[axis] += (target[axis]! - wrist[axis]) * face;
    }
    p.hands[i] = { at: wrist, pole: [-.66, .16 + contact, sign * Math.cos(a.chest) + .48 * forward] };
  }
  const solved = solvePose(rest, p);
  if (face) {
    const index = near ? 9 : 6;
    const reach = Math.atan2(start[1] - end[1], end[0] - start[0]);
    const target = euler([reach, 0, n.side * Math.PI / 2]);
    const rotation = (r: Mat3) => new Quaternion().setFromRotationMatrix(new Matrix4().set(
      r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1));
    const q = rotation(solved.turn[index]!).slerp(rotation(target), face);
    const r = new Matrix4().makeRotationFromQuaternion(q).elements;
    solved.turn[index] = [r[0], r[4], r[8], r[1], r[5], r[9], r[2], r[6], r[10]];
  }
  const posed = skinMatrices(rest, solved);
  if (n.strength < 1) for (let i = 0; i < posed.length; i++) posed[i] = leaving[i]! + n.strength * (posed[i]! - leaving[i]!);
  return posed;
}
