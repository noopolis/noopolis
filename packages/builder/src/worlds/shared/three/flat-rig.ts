// Home poses face +X with +Z to the right. Library figures face +Z with +X to the left.
// Bind points in metres. The two builds have different shoulder, elbow, knee and heel heights.
import { Matrix4, Quaternion, Vector3 } from "three";
import { smooth } from "../../core/index.ts";
import { rigTargets, type BedMotion, type PartFrame, type PersonCharacterDraw, type Triple } from "../layout/index.ts";

import { propFrame, type HandProp } from "./flat-props.ts";

export interface ResidentDraw extends PersonCharacterDraw {
  metre?: number;
  prop?: HandProp | undefined;
  sleep?: BedMotion;
}

const toBody = ([x, y, z]: Triple) => new Vector3(-z, y, x);
const axes = ({ right, up, forward }: PartFrame) => new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(toBody(right).negate(), toBody(up), toBody(forward)));
const aim = (a: Vector3, b: Vector3, from: Vector3, to: Vector3): Quaternion =>
  new Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), to.clone().sub(from).normalize());

const joint = (x: number, y: number, z: number) => new Vector3(x, y, z);
const small = {
  hip: joint(.10, .85, -.008), waist: joint(0, 1.095, -.014), neck: joint(0, 1.395, -.027),
  shoulder: joint(.159, 1.317, -.005), elbow: joint(.324, 1.138, -.001), wrist: joint(.438, 1.013, .139),
  knee: joint(.125, .463, .027), heel: joint(.168, .07, .005),
};
const tall = {
  hip: joint(.109, .92, -.033), waist: joint(0, 1.142, -.053), neck: joint(0, 1.484, -.014),
  shoulder: joint(.187, 1.38, -.008), elbow: joint(.351, 1.191, -.01), wrist: joint(.483, 1.065, .177),
  knee: joint(.151, .501, .001), heel: joint(.195, .071, -.01),
};
const put = (dst: Int16Array, start: number, end: number, q: Quaternion, origin: Vector3, at: Vector3): void => {
  const t = at.clone().sub(origin.clone().applyQuaternion(q)), n = 32767;
  const i = start * 8;
  dst[i] = q.x * n; dst[i + 1] = q.y * n; dst[i + 2] = q.z * n; dst[i + 3] = q.w * n;
  dst[i + 4] = t.x * n / 4; dst[i + 5] = t.y * n / 4; dst[i + 6] = t.z * n / 4;
  for (let k = start + 1; k <= end; k++) dst.copyWithin(k * 8, i, i + 8);
};

// Four knuckles from index to little finger, and their direction towards the fingertip.
// Flex each phalanx about its own joint so the fingers wrap around the handle.
function curlHand(dst: Int16Array, base: number, side: number, taller: boolean, grip: number,
  palm: Quaternion, wrist: Vector3, at: Vector3): void {
  const spread = taller ? [.068, -.043, .065] : [.036, -.05, .072];
  const axis = joint(0, .315, .949);
  for (let digit = 0; digit < 4; digit++) {
    const start = base + 6 + digit * 4;
    const root = joint(side * (spread[0]! + Math.sin(digit) * .012), spread[1]! - .007 * digit, spread[2]! - .021 * digit).add(wrist);
    const segment = joint(side * .005, -.021, .012).multiplyScalar(digit === 3 ? .8 : 1);
    let pivot = root.clone().sub(wrist).applyQuaternion(palm).add(at);
    for (let link = 0; link < 3; link++) {
      const turn = palm.clone().multiply(new Quaternion().setFromAxisAngle(axis, -side * grip * (.62 + .79 * link)));
      put(dst, start + link, start + link, turn, root, pivot);
      pivot = pivot.add(segment.clone().applyQuaternion(turn));
      root.add(segment);
    }
  }
  const thumb = wrist.clone().add(joint(side * .009, -.018, .035));
  const pivot = thumb.clone().sub(wrist).applyQuaternion(palm).add(at);
  const twist = new Quaternion().setFromAxisAngle(joint(0, 1, 0), side * .53 * grip);
  put(dst, base + 21, base + 23, palm.clone().multiply(twist), thumb, pivot);
}

// The standing foot has a second constraint at the sole. In bed that plane turns
// away from the floor. Rest the toes on their side and the upper palm against the chest.
export function tuckedIn(draw: PersonCharacterDraw, sleep: BedMotion): ResidentDraw {
  const targets = rigTargets(draw.rest, draw.pose, draw.surfaces);
  const rest = 1 - smooth(.08, .35, sleep.exit), curl = Math.abs(sleep.roll);
  // Keep the outside thigh above the rounded edge until both heels have landed.
  const lift = .031 * (smooth(.38, .6, sleep.exit) - smooth(.82, 1, sleep.exit));
  targets.pelvis[1] += lift;
  const shift = (now: number, lying: number) => now + (lying - now) * rest;
  for (const arm of targets.arms) {
    arm.middle[1] = shift(arm.middle[1], Math.max(.044, Math.min(.178, arm.middle[1])));
    arm.end[1] = shift(arm.end[1], Math.max(.061, Math.min(.186, arm.end[1])));
    arm.tip[1] = shift(arm.tip[1], arm.end[1] - .015);
    arm.tip[0] = shift(arm.tip[0], arm.end[0] - .079);
  }
  for (const leg of targets.legs) {
    if (sleep.exit < .7) delete leg.sole;
    leg.middle[1] += lift;
    leg.middle[1] = shift(leg.middle[1], leg.middle[1] - .034 * curl);
    leg.end[1] = shift(leg.end[1], Math.min(.114, leg.end[1]));
    leg.tip[0] = shift(leg.tip[0], leg.end[0] - .079);
    leg.tip[1] = shift(leg.tip[1], leg.end[1] + .072 - .066 * curl);
    leg.tip[2] = shift(leg.tip[2], leg.end[2] + sleep.roll * .082);
  }
  return { ...draw, targets, sleep };
}

/** Write one pose into the library's two texels per bone. Returns the body's units per metre. */
export function poseResident(dst: Int16Array, draw: ResidentDraw, taller: boolean): number {
  const bind = taller ? tall : small;
  const targets = draw.targets ?? rigTargets(draw.rest, draw.pose, draw.surfaces);
  // The incoming look uses a different coordinate system for each posture.
  // Undo that change before placing any joint on the resident's skeleton.
  const metre = draw.metre ?? 1 / 1.2;
  const scale = metre * (taller ? 1.01 : 1);
  const cushion = targets.sofa !== undefined || targets.front !== undefined;
  const mattress = !cushion && (targets.floor ?? 0) > 0;
  const seat = cushion ? .409 : mattress ? .304 : .45;
  const floor = (targets.floor ?? 0) / scale;
  const prop = draw.prop && propFrame(draw.prop, draw.time, seat);
  const point = (p: Triple) => toBody(p).divideScalar(scale);
  const hips = point(targets.pelvis), pelvis = axes(targets.pelvisFrame), chest = axes(targets.chestFrame), head = axes(targets.headFrame);
  const root = joint(0, bind.hip.y, bind.hip.z);
  const leaving = targets.kind === "seated" ? 1 - smooth(.02, .98, targets.settled ?? 1) : 0;
  const seated = hips.clone();
  const turn = new Quaternion();
  if (targets.kind === "seated") {
    // Heights from the hip joint to the underside of the bent thigh. The
    // support plane is offset from the old seated skeleton on each fixture.
    const support = cushion ? (taller ? .143 : .115) : mattress ? (taller ? .122 : .091) : (taller ? .134 : .143);
    hips.y = (draw.metre ? floor + seat * metre / scale : (targets.seat ?? 0) / scale) + support;
    const front = (targets.front ?? targets.sofa?.front ?? 0) / scale;
    hips.z = cushion ? front - (taller ? .30 : .286) : mattress ? -.025 : -.095;
    if (targets.stand && targets.facing) {
      const at = point(targets.stand);
      at.y = (targets.floor ?? 0) / scale + bind.hip.y;
      hips.lerp(at, leaving);
      turn.setFromUnitVectors(joint(0, 0, 1), toBody(targets.facing).normalize());
      for (const q of [pelvis, chest, head]) q.slerp(turn, leaving);
    }
  }
  if (draw.sleep) {
    const rest = 1 - smooth(.08, .55, draw.sleep.exit);
    hips.z += (taller ? -.252 : -.21) * rest;
    hips.y += (.022 + .019 * Math.abs(draw.sleep.roll)) * rest + .047 * (smooth(.34, .58, draw.sleep.exit) - smooth(.83, .98, draw.sleep.exit));
  } else if (targets.kind !== "seated") {
    hips.y += bind.hip.y - .45 / scale;
  }
  const place = (p: Vector3, pivot: Vector3, turn: Quaternion, at: Vector3) => p.clone().sub(pivot).applyQuaternion(turn).add(at);
  const waist = place(bind.waist, root, pelvis, hips), neck = place(bind.neck, bind.waist, chest, waist);
  if (draw.sleep) neck.y += (taller ? -.036 : .028) * (1 - smooth(.08, .35, draw.sleep.exit));
  put(dst, 0, 0, pelvis, root, hips);
  put(dst, 1, 1, pelvis.clone().slerp(chest, .45), bind.waist, waist);
  put(dst, 2, 5, chest, bind.waist, waist);
  put(dst, 54, 58, head, bind.neck, neck);
  for (const i of [0, 1] as const) {
    const sign = i ? -1 : 1, mirror = (p: Vector3) => joint(sign * p.x, p.y, p.z);
    const arm = targets.arms[i], leg = targets.legs[i], a = i ? 30 : 6, b = i ? 62 : 59;
    const shoulder = mirror(bind.shoulder), elbow = mirror(bind.elbow), wrist = mirror(bind.wrist);
    const thigh = mirror(bind.hip), knee = mirror(bind.knee), heel = mirror(bind.heel);
    const s = place(shoulder, bind.waist, chest, waist), h = place(thigh, root, pelvis, hips);
    const e = point(arm.middle), w = point(arm.end), k = point(leg.middle), f = point(leg.end);
    const tip = point(arm.tip);
    if (targets.kind === "seated") {
      const shift = hips.clone().sub(seated);
      const hang = (x: number, y: number) => joint(sign * x, y, .036).applyQuaternion(turn).add(s);
      e.add(shift).lerp(hang(.055, -.237), leaving);
      w.add(shift).lerp(hang(.068, -.455), leaving);
      tip.add(shift).lerp(hang(.068, -.563), leaving);
    }
    const toe = point(leg.tip);
    if (draw.sleep) {
      const rest = 1 - smooth(.08, .55, draw.sleep.exit);
      e.z -= .145 * rest;
      w.z -= .174 * rest;
      tip.z -= .174 * rest;
      const roll = Math.abs(draw.sleep.roll) * rest;
      k.y += .043 * roll + (taller ? .009 * rest : 0);
      const swing = smooth(.32, .405, draw.sleep.exit) - smooth(.46, .52, draw.sleep.exit);
      const heelLift = .021 * roll + (taller ? .02 : .008) * rest + .03 * swing;
      f.y += heelLift;
      toe.y += heelLift;
      k.y += .02 * swing;
      k.z -= (taller ? .408 : .369) * rest;
      f.z -= (taller ? .54 : .513) * rest;
      toe.z -= (taller ? .54 : .513) * rest;
    } else if (prop && (draw.prop !== "fork" || i) && !leaving) {
      const { x, y, z, lift, reach, width, tilt } = prop;
      const tap = draw.prop === "laptop" ? .004 * Math.sin(draw.time * 8 + sign) : 0;
      const c = Math.cos(tilt), t = Math.sin(tilt);
      const contact = joint(sign * width - x, y + c * lift - t * reach + tap, z + t * lift + c * reach)
        .multiplyScalar(metre / scale);
      contact.y += floor;
      const keys = draw.prop === "laptop";
      const axis = joint(-sign * (keys ? .25 : .4), keys ? -.34 : .05, 1).normalize();
      w.copy(contact).addScaledVector(axis, keys ? -.119 : -.091);
      tip.copy(w).add(axis);
      e.copy(s).lerp(w, .48).add(joint(.078 * sign, -.118, -.116));
    } else if (targets.kind === "seated" && !leaving) {
      // Unoccupied hands rest on the thighs, above the edge of the chair.
      w.copy(h).add(joint(.024 * sign, .15, .108));
      tip.copy(w).add(joint(-.035 * sign, -.048, .128));
      e.copy(s).lerp(w, .6).add(joint(.075 * sign, -.097, -.127));
    } else if (!draw.held && targets.kind !== "seated") {
      const lift = bind.hip.y - .45 / scale;
      e.y += lift;
      w.y += lift;
      tip.y += lift;
    }
    const upper = aim(shoulder, elbow, s, e), lower = aim(elbow, wrist, e, w);
    const knuckles = taller ? joint(sign * .091, -.083, .058) : joint(sign * .055, -.095, .071);
    const fingers = aim(wrist, wrist.clone().add(knuckles), w, tip);
    const palm = targets.palms?.[i];
    if (palm) {
      const axis = point(arm.tip).sub(w).normalize();
      const plane = (n: Vector3) => n.addScaledVector(axis, -axis.dot(n)).normalize();
      const facing = plane(joint(-sign, -.32, .14).applyQuaternion(fingers)), normal = plane(toBody(palm));
      const twist = Math.atan2(axis.dot(facing.clone().cross(normal)), facing.dot(normal));
      fingers.premultiply(new Quaternion().setFromAxisAngle(axis, twist));
    }
    put(dst, a, a, chest, bind.waist, waist);
    put(dst, a + 1, a + 1, upper, shoulder, s);
    put(dst, a + 2, a + 3, lower, elbow, e);
    put(dst, a + 4, a + 23, fingers, wrist, w);
    if (draw.grip || draw.held?.[i]) {
      const bend = draw.grip === "cook" ? 1 : draw.grip === "wash" ? .33 + .14 * Math.sin(draw.time * 8 + sign) : .46;
      curlHand(dst, a, sign, taller, bend, fingers, wrist, w);
    }
    // Place a planted sole before solving the two rigid links. The seated look has
    // different rest proportions, so copying its knee directly would stretch the shin.
    let foot = aim(heel, heel.clone().add(joint(0, -.048, .166)), f, toe);
    if (targets.kind === "seated" || !draw.sleep) {
      if (targets.kind === "seated") {
        f.z = h.z + thigh.distanceTo(knee) + (mattress ? .045 : cushion ? -.046 : .006);
        f.x = h.x + sign * .032;
        if (leaving) f.lerp(joint(sign * .047, 0, .023).applyQuaternion(turn).add(h), leaving);
      }
      // Shoes have a longer toe than the plain standing look.
      if (targets.kind === "standing") f.z -= .04;
      f.y = (targets.kind === "seated" ? (targets.floor ?? leg.sole?.[0][1] ?? 0) / scale : 0)
        + heel.y + (taller ? .003 : 0);
      foot = new Quaternion().slerp(turn, leaving);
      const direction = f.clone().sub(h), length = direction.length();
      direction.normalize();
      const upperLeg = thigh.distanceTo(knee), lowerLeg = knee.distanceTo(heel);
      const along = (upperLeg ** 2 - lowerLeg ** 2 + length ** 2) / (2 * length);
      const bend = joint(0, 0, 1).addScaledVector(direction, -direction.z).normalize();
      k.copy(h).addScaledVector(direction, along).addScaledVector(bend, Math.sqrt(Math.max(0, upperLeg ** 2 - along ** 2)));
    }
    put(dst, b, b, aim(thigh, knee, h, k), thigh, h);
    put(dst, b + 1, b + 1, aim(knee, heel, k, f), knee, k);
    put(dst, b + 2, b + 2, foot, heel, f);
  }
  return scale;
}
