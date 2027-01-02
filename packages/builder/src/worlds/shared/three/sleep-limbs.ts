import { Quaternion, Vector3 } from "three";
import { smooth } from "../../core/index.ts";
import type { BedMotion } from "../layout/index.ts";
import { solveArm } from "./flat-limbs.ts";

// Soften the last few millimetres of extension, where a small movement
// of the hand or ankle would otherwise make the elbow or knee snap.
export function easeReach(root: Vector3, end: Vector3, span: number, radius: number) {
  const slack = span - end.distanceTo(root);
  const reach = span - .5 * (slack + Math.hypot(slack, radius));
  end.sub(root).setLength(reach).add(root);
}

// The bed clip supplies ankle targets, but its skeleton has different lengths.
// Keep the bend in the plane of the hips even as they turn over the bed edge.
export function riseLeg(exit: number, pelvis: Quaternion, thigh: Vector3, knee: Vector3, heel: Vector3,
  h: Vector3, k: Vector3, f: Vector3, floor: number) {
  const weight = smooth(0, .2, exit);
  const end = f.clone();
  end.y += (floor + heel.y - end.y) * smooth(.625, .723, exit);
  const across = new Vector3(1, 0, 0).applyQuaternion(pelvis);
  const pole = end.clone().sub(h).cross(across);
  const upper = thigh.distanceTo(knee), lower = knee.distanceTo(heel);
  if (exit < .625) easeReach(h, end, upper + lower, .024 * (1 - smooth(.52, .625, exit)));
  const middle = solveArm(h, end, upper, lower, pole);
  // Interpolate the directions under the cover, never the segment lengths.
  k.lerp(middle, weight).sub(h).setLength(upper).add(h);
  f.lerp(end, weight).sub(k).setLength(lower).add(k);
}

// Swing the limb from its parent's frame. A world-space aim loses the
// half turn towards the foot of the bed and twists the trouser legs together.
export function legTurn(parent: Quaternion, a: Vector3, end: Vector3, from: Vector3, to: Vector3) {
  const axis = end.clone().sub(a).applyQuaternion(parent).normalize();
  return new Quaternion().setFromUnitVectors(axis, to.clone().sub(from).normalize()).multiply(parent);
}

export function riseFoot(exit: number, pelvis: Quaternion, shin: Quaternion) {
  const foot = shin.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), .38));
  foot.slerp(pelvis, smooth(.56, .723, exit));
  return foot;
}

export function bedTargets(sleep: BedMotion, metre: boolean, taller: boolean, e: Vector3, w: Vector3, tip: Vector3,
  k: Vector3, f: Vector3, toe: Vector3) {
  const rest = 1 - smooth(.08, .55, sleep.exit);
  e.z -= .145 * rest;
  const extend = (taller ? .20 : .13) * rest;
  w.z -= (.174 * rest + extend);
  tip.z -= (.174 * rest + extend);
  const roll = Math.abs(sleep.roll) * rest;
  k.y += .043 * roll + (taller ? .009 * rest : 0);
  // Settle the knees into the bed without moving the ankles during the swing out.
  if (metre) k.y -= .028 * rest;
  const swing = smooth(.32, .405, sleep.exit) - smooth(.46, .52, sleep.exit);
  const heelLift = .021 * roll + (taller ? .02 : .008) * rest + .03 * swing;
  f.y += heelLift;
  toe.y += heelLift;
  k.y += .02 * swing;
  k.z -= (taller ? .408 : .369) * rest;
  f.z -= (taller ? .54 : .513) * rest;
  toe.z -= (taller ? .54 : .513) * rest;
}

// The hand by the edge bears weight until the trunk comes upright. The
// other slides down the thigh. Both relax beside the body as it stands.
export function riseArm(sleep: BedMotion, sign: number, pelvis: Quaternion, bed: number, h: Vector3, k: Vector3,
  s: Vector3, w: Vector3, tip: Vector3, pole: Vector3, skirt: boolean) {
  const exit = sleep.exit, stand = smooth(.81, 1, exit);
  const brace = sign === sleep.side ? 1 - smooth(.46, .65, exit) : 0;
  const out = new Vector3(sign, 0, 0).applyQuaternion(pelvis);
  const forward = new Vector3(-sign * out.z, 0, sign * out.x);
  const lap = h.clone().lerp(k, skirt ? .16 + .16 * smooth(.36, .48, exit) : .32).addScaledVector(out, .022);
  const leg = k.clone().sub(h).normalize();
  const normal = new Vector3(0, 1, 0);
  if (skirt) normal.addScaledVector(leg, -leg.y).normalize();
  const swing = smooth(.49, .52, exit) - smooth(.665, .7, exit);
  lap.addScaledVector(normal, skirt ? .19 + .075 * (1 - smooth(.32, .48, exit)) - .014 * swing : .118);
  const support = h.clone().addScaledVector(out, .18).addScaledVector(forward, -.132);
  support.y = bed + .042;
  const hang = s.clone().addScaledVector(out, .063).addScaledVector(forward, .055);
  hang.y -= .47;
  w.copy(lap).lerp(support, brace).lerp(hang, stand);
  const way = leg.multiplyScalar(.125).addScaledVector(out, -.02);
  way.y -= skirt ? 0 : .017;
  way.lerp(forward.clone().multiplyScalar(.115).addScaledVector(out, .037).setY(-.014), brace);
  tip.copy(w).add(way.lerp(new Vector3(0, -.125, 0), stand));
  pole.copy(out).addScaledVector(forward, -.38 - .52 * stand);
  pole.y = .14 - .49 * smooth(.36, .65, exit);
  return normal.negate().lerp(new Vector3(0, -1, 0), brace).lerp(out.clone().negate(), stand);
}

// While rolling, interpolate rotations instead of arm targets. A hand that
// passes close to the shoulder can otherwise flip the elbow across the bed.
export function unroll(rest: Int16Array, open: Int16Array, strength: number) {
  function turn(i: number, q: Quaternion) {
    return q.fromArray(open, 8 * i).normalize().slerp(new Quaternion().fromArray(rest, 8 * i).normalize(), strength);
  }
  function arm(a: number, upper: Quaternion, lower: Quaternion, fingers: Quaternion,
    shoulder: Vector3, elbow: Vector3, wrist: Vector3, s: Vector3, e: Vector3, w: Vector3, tip: Vector3, knuckles: Vector3) {
    turn(a + 1, upper);
    turn(a + 2, lower);
    turn(a + 4, fingers);
    e.subVectors(elbow, shoulder).applyQuaternion(upper).add(s);
    w.subVectors(wrist, elbow).applyQuaternion(lower).add(e);
    tip.copy(knuckles).applyQuaternion(fingers).add(w);
  }
  // Take the foot with the shin. Release the resting turn under the cover
  // before pointing the toes for the swing over the edge.
  function ankle(i: number, exit: number, shin: Quaternion, foot: Quaternion) {
    if (exit >= .18) return;
    const relative = new Quaternion().fromArray(rest, 8 * (i - 1)).normalize().invert()
      .multiply(new Quaternion().fromArray(rest, 8 * i).normalize());
    relative.slerp(new Quaternion(), smooth(0, .1, exit));
    foot.slerp(shin, 1 - smooth(.1, .18, exit)).multiply(relative);
  }
  return { arm, ankle };
}

export function bedSupports(support: (point: Vector3, radius: number, under?: number) => void, taller: boolean,
  s: Vector3, e: Vector3, w: Vector3, tip: Vector3, h: Vector3, k: Vector3, f: Vector3, toe: Vector3) {
  support(s, .069, .122);
  support(s.clone().lerp(e, .45), .081);
  support(e, .094);
  support(e.clone().lerp(w, .5), .082);
  support(w, .068);
  support(tip, .056);
  support(h, .205);
  support(h.clone().lerp(k, .54), taller ? .160 : .193);
  support(k, taller ? .136 : .201);
  support(k.clone().lerp(f, .48), .097);
  support(f, .077);
  support(toe, .078);
}
