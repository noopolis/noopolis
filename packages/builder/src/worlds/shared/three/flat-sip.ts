import { Euler, Quaternion, Vector3 } from "three";
import { smooth } from "../../core/index.ts";
import type { BodySample } from "./flat-limbs.ts";
import type { PropFrame } from "./flat-fingers.ts";
import { handContact } from "./flat-hand-data.ts";
import { julian, mara } from "./flat-sip-data.ts";

export const restingFork = { x: .011, y: .778, z: .536, roll: Math.PI, yaw: 1.54, tilt: .012, width: 0, lift: 0, reach: 0 };
// Keep the cup clear of the full sweep of the fork hand, including the outer bites.
const cupOffset = .114;
export function restingCup(after: boolean): PropFrame {
  return { x: .226 + cupOffset, y: .7975, z: .425, tilt: 0, yaw: after ? -1.4143 : -1.158, width: 0, lift: 0, reach: 0 };
}

// One second to put down the fork, one to reach, six to drink. Reverse the handoff on return.
// Both the clip and the two contacts are functions of meal time, including on a seek.
export function sip(sample: BodySample, tall: boolean, size: number, time: number, fork: PropFrame) {
  const edge = Math.min(time, 10 - time);
  const reach = smooth(1, 2, edge), down = smooth(0, 1, edge);
  const keys = tall ? julian : mara;
  const frame = Math.max(0, Math.min(72, (time - 2) * 12));
  const i = Math.min(71, Math.floor(frame)), a = keys[i]!, b = keys[i + 1]!, f = frame - i;
  const turn = (j: number) => new Quaternion().fromArray(a, j).normalize().slerp(new Quaternion().fromArray(b, j).normalize(), f);
  const vector = (j: number) => new Vector3().fromArray(a, j).lerp(new Vector3().fromArray(b, j), f).divideScalar(10000);
  const cupTurn = turn(16), cup = vector(23);
  cup.x -= cupOffset * (1 - smooth(2.4, 3, edge));
  const angle = new Euler().setFromQuaternion(cupTurn, "YXZ");
  const wrist = sample.wrists![1], utensil = wrist.held!;
  const rest = restingFork;
  for (const k of ["x", "y", "z", "tilt"] as const) fork[k] += (rest[k] - fork[k]) * down;
  fork.yaw = (fork.yaw ?? 0) * (1 - down) + rest.yaw * down;
  fork.roll = (fork.roll ?? 0) * (1 - down) + rest.roll * down;
  fork.y += .065 * Math.sin(down * Math.PI);
  utensil.centre.set(-fork.x, fork.y, fork.z).divideScalar(size);
  utensil.rotation.setFromEuler(new Euler(fork.tilt, fork.yaw, -fork.roll, "YXZ"));

  sample.chest.slerp(turn(0), reach);
  sample.head!.slerp(turn(4), reach);
  sample.shoulders[0].slerp(turn(8), reach);
  sample.shoulders[1].slerp(turn(12), reach);
  sample.elbows![1].lerp(vector(20), reach).normalize();
  if (edge > 1) {
    const grip = handContact(tall, "wall")!.propFromWrist;
    const centre = cup.clone().divideScalar(size);
    const at = (held: typeof utensil) => new Vector3(...held.grip.position).applyQuaternion(held.rotation).add(held.centre);
    const rotation = (held: typeof utensil) => held.rotation.clone().multiply(new Quaternion().fromArray(held.grip.rotation));
    const drink = { key: "wall", rotation: cupTurn, centre, grip, weight: 1 };
    wrist.position.copy(at(utensil)).lerp(at(drink), reach);
    wrist.position.y += .10 * Math.sin(Math.PI * reach);
    wrist.rotation.copy(rotation(utensil)).slerp(rotation(drink), reach);
    wrist.held = reach < .5 ? utensil : drink;
    wrist.held.weight = 1 - smooth(0, .35, reach) + smooth(.65, 1, reach);
  }
  return { x: -cup.x, y: cup.y, z: cup.z, tilt: angle.x, yaw: angle.y, roll: -angle.z, width: 0, lift: 0, reach: 0 };
}
