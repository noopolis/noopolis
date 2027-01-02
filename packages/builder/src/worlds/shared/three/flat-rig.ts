// Home poses face +X with +Z to the right. Library figures face +Z with +X to the left.
import { forearms } from "./flat-twist.ts";
import { Matrix4, Quaternion, Vector3 } from "three";
import { smooth } from "../../core/index.ts";
import { bedSupports, bedTargets, easeReach, legTurn, riseArm, riseFoot, riseLeg, unroll } from "./sleep-limbs.ts";
import { recline, type pillowOutline } from "./sleep-joints.ts";
import type { Night, SleeperMotion } from "./sleep-poses.ts";
import { bone, sleeperMatrices, rigTargets, type PartFrame, type PersonCharacterDraw, type Triple } from "../layout/index.ts";
import { applyHand, cuffWrist } from "./flat-hand.ts";
import { closeHand, type Grip, type HandProp, type PropFrame } from "./flat-fingers.ts";
import { followWrist, holdProp, holdTool, reachCounter, turnWithGrip, type ToolHold } from "./flat-holds.ts";
import { heelHeight, sockDrop } from "./flat-socks.ts";
import { mattressTop } from "./flat-furniture.ts";
import { turnHead, type Heed } from "./flat-life.ts";
import { aim, applySample, armFrames, limitWrist, sampleElbow, solveArm, type BodySample } from "./flat-limbs.ts";
import { atEar, phonePosture, readScreen } from "./flat-phone.ts";
import { handOn, propFrame } from "./flat-props.ts";
import { between } from "./flat-shift.ts";
import { restReadingHand, sitIn, type Lounge } from "./flat-sit.ts";
import type { ResidentMetrics } from "./library/near.ts";
export interface ResidentDraw extends PersonCharacterDraw {
  metre?: number;
  fittedSeat?: boolean;
  fittedHands?: boolean;
  handPose?: "open" | "curl";
  sample?: BodySample;
  holds?: readonly [ToolHold, ToolHold];
  lounge?: Lounge;
  prop?: HandProp | undefined;
  frame?: PropFrame | undefined;
  sleep?: SleeperMotion;
  pillow?: Triple;
  outline?: ReturnType<typeof pillowOutline>;
  sees?: Triple | undefined;
  /** The other one, when the head turns there. */
  heed?: Heed | undefined;
  /** How full the chest is, 0 to 1. */
  air?: number;
}

const toBody = ([x, y, z]: Triple) => new Vector3(-z, y, x);
const axes = ({ right, up, forward }: PartFrame) => new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(toBody(right).negate(), toBody(up), toBody(forward)));
/** How much of a night's turn the two spend in each other's arms. There the reviewed flat hand stays: a bent finger would press into the partner. */
const held = ({ from, to, phase }: Night): number => (from.contact === "apart" ? 0 : 1 - smooth(0, .37, phase)) + (to.contact === "apart" ? 0 : smooth(.59, 1, phase));
const xAxis = new Vector3(1, 0, 0), yAxis = new Vector3(0, 1, 0);
const joint = (x: number, y: number, z: number) => new Vector3(x, y, z);
const small = {
  hip: joint(.10, .85, -.008), waist: joint(0, 1.095, -.014), neck: joint(0, 1.395, -.027),
  shoulder: joint(.159, 1.317, -.005), elbow: joint(...forearms.small.elbow), wrist: joint(...forearms.small.wrist),
  knee: joint(.125, .463, .027), heel: joint(.168, .07, .005),
};
const tall = {
  hip: joint(.109, .92, -.033), waist: joint(0, 1.142, -.053), neck: joint(0, 1.484, -.014),
  shoulder: joint(.187, 1.38, -.008), elbow: joint(...forearms.tall.elbow), wrist: joint(...forearms.tall.wrist),
  knee: joint(.151, .501, .001), heel: joint(.195, .071, -.01),
};
export const restJoints = (taller: boolean) => taller ? tall : small;
const put = (dst: Int16Array, start: number, end: number, q: Quaternion, origin: Vector3, at: Vector3): void => {
  const t = at.clone().sub(origin.clone().applyQuaternion(q)), n = 32767;
  const i = start * 8;
  dst[i] = q.x * n; dst[i + 1] = q.y * n; dst[i + 2] = q.z * n; dst[i + 3] = q.w * n;
  dst[i + 4] = t.x * n / 4; dst[i + 5] = t.y * n / 4; dst[i + 6] = t.z * n / 4;
  for (let k = start + 1; k <= end; k++) dst.copyWithin(k * 8, i, i + 8);
};

// In bed, rest the toes on their side and the upper palm against the chest.
export function tuckedIn(draw: PersonCharacterDraw, sleep: SleeperMotion): ResidentDraw {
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
const scaleBind = (b: typeof small, r: number) => ({
  hip: b.hip.clone().multiplyScalar(r), waist: b.waist.clone().multiplyScalar(r), neck: b.neck.clone().multiplyScalar(r),
  shoulder: b.shoulder.clone().multiplyScalar(r), elbow: b.elbow.clone().multiplyScalar(r), wrist: b.wrist.clone().multiplyScalar(r),
  knee: b.knee.clone().multiplyScalar(r), heel: b.heel.clone().multiplyScalar(r),
});

/** Write one pose into the library's two texels per bone. Returns the body's units per metre. */
export function poseResident(dst: Int16Array, draw: ResidentDraw, taller: boolean, metrics?: ResidentMetrics, bodyScale?: number): number {
  const sleep = draw.sleep, night = sleep?.night;
  if (!sleep || !night || !draw.pillow || !sleep.exit || !night.strength || metrics) return writePose(dst, draw, taller, metrics, bodyScale);
  // Only the roll under the cover needs the two end frames. Once upright
  // the shoulders and hands follow their moving targets directly.
  const rest = new Int16Array(dst.length), open = new Int16Array(dst.length);
  writePose(rest, { ...draw, sleep: { ...sleep, exit: 0, night: { ...night, strength: 1 } } }, taller, metrics, bodyScale);
  const end = { cover: sleep.cover, side: sleep.side, exit: .23, roll: 0, stretch: 1, fold: 0 };
  const away = tuckedIn({ ...draw, pose: sleeperMatrices(draw, end, 1, 0) }, end);
  away.targets!.floor = draw.targets?.floor ?? 0;
  writePose(open, away, taller, metrics, bodyScale);
  return writePose(dst, draw, taller, metrics, bodyScale, unroll(rest, open, night.strength));
}

function writePose(dst: Int16Array, draw: ResidentDraw, taller: boolean, metrics?: ResidentMetrics, bodyScale?: number,
  transition?: ReturnType<typeof unroll>): number {
  const ratio = metrics?.ratio ?? 1;
  const bind = metrics ? scaleBind(restJoints(taller), ratio) : restJoints(taller);
  const targets = draw.targets ?? rigTargets(draw.rest, draw.pose, draw.surfaces);
  const metre = draw.metre ?? 1 / 1.2;
  const scale = metre * (bodyScale ?? (taller ? 1.01 : 1));
  const cushion = targets.sofa !== undefined || targets.front !== undefined;
  const mattress = !cushion && (targets.floor ?? 0) > 0;
  const seat = cushion ? .42 : mattress ? mattressTop : .45;
  const floor = (targets.floor ?? 0) / scale;
  const prop = draw.frame ?? (draw.prop && propFrame(draw.prop, draw.time, seat, draw.lounge));
  const sleepRest = draw.sleep && metrics ? 1 - smooth(.08, .55, draw.sleep.exit) : 0;
  const yFactor = sleepRest ? 1 + (1.42 * scale - 1) * sleepRest : 1;
  const point = (p: Triple) => {
    const v = toBody(p).divideScalar(scale);
    if (sleepRest) {
      if (draw.sleep!.cover.offset) v.x -= draw.sleep!.side * .125 * (1 - smooth(.43, .69, draw.sleep!.exit)) / scale;
      v.x *= yFactor;
      v.y *= yFactor;
    }
    return v;
  };
  const hips = point(targets.pelvis), pelvis = axes(targets.pelvisFrame), chest = axes(targets.chestFrame), head = axes(targets.headFrame);
  const root = joint(0, bind.hip.y, bind.hip.z);
  const leaving = targets.kind === "seated" ? 1 - smooth(.02, .98, targets.settled ?? 1) : 0;
  const seated = hips.clone();
  const ahead = joint(0, 0, 1).applyQuaternion(head);
  const sit = targets.kind === "seated" && draw.lounge && sitIn(draw.lounge, draw.prop, draw.time, metre / scale, 1 - leaving, Math.atan2(ahead.x, ahead.z));
  const turn = new Quaternion();
  if (targets.kind === "seated") {
    // Heights from the hip joint to the underside of the bent thigh. The
    // support plane is offset from the old seated skeleton on each fixture.
    const support = (cushion ? (taller ? .143 : .115) : mattress ? (taller ? .122 : .091) : (taller ? .134 : .143)) * ratio;
    hips.y = ((draw.fittedSeat ?? !!draw.metre) ? floor + seat * metre / scale : (targets.seat ?? 0) / scale) + support;
    const front = (targets.front ?? targets.sofa?.front ?? 0) / scale;
    hips.z = cushion ? front - (taller ? .30 : .286) * ratio : mattress ? -.025 : -.095;
    if (sit) {
      hips.set(sit.hips.x, hips.y + sit.hips.y, sit.hips.z);
      pelvis.copy(sit.pelvis); chest.copy(sit.chest); head.copy(sit.head);
    }
    if (targets.stand && targets.facing) {
      const at = point(targets.stand);
      at.y = (targets.floor ?? 0) / scale + bind.hip.y;
      hips.lerp(at, leaving);
      turn.setFromUnitVectors(joint(0, 0, 1), toBody(targets.facing).normalize());
      for (const q of [pelvis, chest, head]) q.slerp(turn, leaving);
    }
  }
  const rise = draw.sleep && !metrics && draw.sleep.exit > 0 ? draw.sleep.exit : 0;
  if (draw.sleep) {
    const rest = 1 - smooth(.08, .55, draw.sleep.exit);
    hips.z += (metrics ? .483 - (metrics.skullY - bind.hip.y) : taller ? -.252 : -.21) * rest;
    hips.y += (.022 + .019 * Math.abs(draw.sleep.roll)) * rest + .047 * (smooth(.34, .58, draw.sleep.exit) - smooth(.83, .98, draw.sleep.exit));
    if (rise) hips.y += (bind.hip.y - draw.rest.joints[bone.pelvis]![1] / scale) * smooth(.82, 1, rise);
  } else if (targets.kind !== "seated") {
    hips.y += bind.hip.y - .45 / scale;
  }
  const place = (p: Vector3, pivot: Vector3, turn: Quaternion, at: Vector3) => p.clone().sub(pivot).applyQuaternion(turn).add(at);
  const working = !prop && draw.held && targets.kind !== "seated" && !draw.sleep;
  const grip = (i: 0 | 1) => point(targets.arms[i].end).lerp(point(targets.arms[i].tip), 1 / 1.37);
  const bending = working && draw.grip === undefined && Math.max(grip(0).y, grip(1).y) < .84;
  if (draw.prop === "phone" && draw.frame && (targets.kind !== "seated" || draw.frame.hold === "calling")) phonePosture(draw.frame, hips, root, pelvis, chest, head, targets.kind === "seated");
  if (working) {
    const centre = grip(0).lerp(grip(1), .5);
    const yaw = Math.atan2(centre.x, centre.z) * .5;
    const pitch = bending ? 1.18 - .44 * (centre.y - .58) : .31 - .18 * smooth(.96, 1.18, centre.y);
    // Rotate about the hips. The feet support the load without shortening either leg.
    hips.set(0, bind.hip.y + (taller ? .001 : draw.holds?.[0].name ? -.0055 : -.033), bending ? -.092 : .069);
    const lean = (q: Quaternion, angle: number, turn: number) => q.setFromAxisAngle(xAxis, angle)
      .premultiply(new Quaternion().setFromAxisAngle(yAxis, turn));
    lean(pelvis, pitch * .91, yaw * .2);
    lean(chest, pitch * 1.04, yaw);
    const eye = place(bind.neck, bind.waist, chest, place(bind.waist, root, pelvis, hips));
    const look = centre.sub(eye);
    lean(head, Math.atan2(.08 - look.y, Math.hypot(look.x, look.z)) * .78, Math.atan2(look.x, look.z) * .65);
  }
  const base = draw.sleep ? undefined : draw.sample, sample = base?.seatedBase ? undefined : base;
  if (base) applySample(base, floor, hips, pelvis, chest, head);
  const air = draw.sleep || sample ? 0 : draw.air ?? 0, calm = chest.clone();
  if (working) chest.multiply(new Quaternion().setFromAxisAngle(xAxis, -.014 * air)); // the other poses bring their own (body-acting.ts)
  if (!sample?.head && draw.heed && prop?.hold !== "calling") turnHead(head, chest, draw.heed);
  const night = draw.sleep?.night;
  const centreY = metrics?.skullY ?? (taller ? 1.658 : 1.567);
  const sleeping = night && draw.pillow ? recline(night, joint(...draw.pillow).divideScalar(scale),
    metre / scale, ratio, centreY - bind.hip.y, hips, pelvis, chest, head) : undefined;
  const waist = base?.waist?.clone().addScaledVector(yAxis, floor) ?? place(bind.waist, root, pelvis, hips);
  const neck = place(bind.neck, bind.waist, chest, waist);
  if (prop?.hold === "calling") atEar(prop, taller, neck, head, scale / metre, floor);
  else if (!sample?.head && sit && prop?.hold) readScreen(prop, neck, head, metre / scale, floor, (1 - leaving) * (1 - (draw.heed?.amount ?? 0)));
  sleeping?.support(waist, .198);
  if (draw.sleep) {
    const rest = 1 - smooth(.08, .35, draw.sleep.exit);
    if (metrics && rest > 0) head.multiply(new Quaternion().setFromAxisAngle(xAxis, .15 * rest));
    // Turning changes the direction of the neck. Support the skull on the compressed case.
    const centre = metrics ? joint(0, metrics.skullY, metrics.skullZ) : taller ? joint(0, 1.658, .032) : joint(0, 1.567, .014);
    const radius = metrics ? metrics.skullR : taller ? .097 : .09;
    const support = draw.metre ? (((metrics ? .150 : .12) * metre / scale) + radius) - place(centre, bind.neck, head, neck).y
      : taller ? -.036 : .028;
    neck.y += support * rest;
    if (sleeping && night) {
      const centreAt = place(centre, bind.neck, head, neck);
      const target = sleeping.skull;
      target.y += radius;
      neck.addScaledVector(target.sub(centreAt), night.strength);
      const contact = new Vector3(), base = new Vector3();
      for (const p of draw.outline ?? []) {
        contact.copy(p.point).sub(bind.neck).applyQuaternion(head).add(neck);
        if (p.chest) contact.lerp(base.copy(p.point).sub(bind.waist).applyQuaternion(chest).add(waist), p.chest);
        if (contact.y * scale < .183 * metre) sleeping.support(contact, 0);
      }
    }
  }
  put(dst, 0, 0, pelvis, root, hips);
  put(dst, 1, 1, pelvis.clone().slerp(chest, .45), bind.waist, waist);
  put(dst, 2, 5, chest, bind.waist, waist);
  put(dst, 54, 58, head, bind.neck, neck);
  for (const i of [0, 1] as const) {
    const sign = i ? -1 : 1, mirror = (p: Vector3) => joint(sign * p.x, p.y, p.z);
    const arm = targets.arms[i], leg = targets.legs[i], a = i ? 30 : 6, b = i ? 62 : 59;
    const shoulder = mirror(bind.shoulder), elbow = mirror(bind.elbow), wrist = draw.fittedHands ? cuffWrist(taller, sign).multiplyScalar(ratio) : mirror(bind.wrist);
    const thigh = mirror(bind.hip), knee = mirror(bind.knee), heel = mirror(bind.heel);
    const lap = sit ? sit.arm(sign) : undefined, shin = sit ? sit.leg(sign) : undefined, collar = joint(sign * .02, bind.shoulder.y + .02, .02);
    const reading = draw.fittedHands && !i && prop?.hold === "reading" && lap?.rest;
    if (reading) restReadingHand(reading, lap.pole, taller);
    const girdle = sample ? chest.clone().multiply(sample.shoulders[i]) : lap && prop?.hold !== "calling" ? chest.clone().multiply(lap.girdle) : chest;
    const s = place(shoulder, collar, girdle, place(collar, bind.waist, chest, waist)).add(joint(0, .004 * air, 0)), h = place(thigh, root, pelvis, hips);
    const e = point(arm.middle), w = point(arm.end), k = point(leg.middle), f = point(leg.end), tip = point(arm.tip);
    const drop = draw.fittedHands && draw.prop === "controller" ? lap?.drop : undefined;
    let facingProp: Vector3 | undefined, close: number | Grip | undefined;
    const hang = (x: number, y: number) => joint(sign * x, y, .036).applyQuaternion(turn).add(s);
    if (targets.kind === "seated") {
      const shift = hips.clone().sub(seated);
      e.add(shift).lerp(hang(.055, -.237), leaving);
      w.add(shift).lerp(hang(.068, -.455), leaving);
      tip.add(shift).lerp(hang(.068, -.563), leaving);
    }
    const toe = point(leg.tip);
    if (draw.sleep) {
      bedTargets(draw.sleep, !!draw.metre, taller, e, w, tip, k, f, toe);
    } else if (prop && !prop.hold && (draw.prop !== "fork" || i) && (sit || !leaving) && lap?.free !== 1) {
      const hold = handOn(draw.prop!, prop, draw.time, sign, metre / scale, floor, drop);
      w.copy(hold.wrist);
      tip.copy(hold.tip);
      facingProp = hold.palm;
      close = prop.grasp?.close;
      if (lap?.free && lap.rest && hold.palm && typeof close === "object") {
        const on = between({ wrist: hold.wrist, way: hold.tip.sub(hold.wrist), palm: hold.palm, close }, { ...lap.rest, wrist: lap.rest.wrist.add(h) }, lap.free);
        w.copy(on.wrist);
        tip.copy(w).add(on.way);
        facingProp = on.palm;
        close = on.close;
      }
    } else if (lap?.rest) {
      w.copy(h).add(lap.rest.wrist);
      tip.copy(w).add(lap.rest.way);
      facingProp = lap.rest.palm;
      close = lap.rest.close;
    } else if (targets.kind === "seated" && !leaving) {
      // Unoccupied hands rest on the thighs, above the edge of the chair.
      w.copy(h).add(joint(.024 * sign, .15, .108));
      tip.copy(w).add(joint(-.035 * sign, -.048, .128));
      if (prop?.hold) {
        // The free hand lies flat on the thigh.
        facingProp = joint(-sign * .12, -1, -.1).normalize();
        w.copy(h).add(joint(.03 * sign, taller ? .11 : .14, .16));
        tip.copy(w).add(joint(-.03 * sign, -.02, .13));
        close = .1;
      }
    } else if (prop?.hold && !i) {
      w.copy(h).add(joint(.096, -.052, .08));
      tip.copy(w).add(joint(-.04, -.12, .05));
    } else if (!draw.held && targets.kind !== "seated") {
      const lift = bind.hip.y - .45 / scale;
      e.y += lift;
      w.y += lift;
      tip.y += lift;
    }
    const holding = prop?.hold && (i || prop.hold === "texting");
    if (sit && leaving) {
      if (holding || drop === 0) w.copy(hang(.068, -.455));
      tip.sub(w).setLength(.108).add(w).lerp(hang(.068, -.563), leaving);
      w.lerp(hang(.068, -.455), leaving);
    }
    const l1 = shoulder.distanceTo(elbow), l2 = elbow.distanceTo(wrist);
    const roll = draw.sleep ? Math.abs(draw.sleep.roll) : 0;
    const pole = draw.sleep ? joint(sign * (1 - .55 * roll), .18 * roll - .08 * (1 - roll), 0)
      : working ? joint(sign * 1.15, -.4, -.62)
      : lap ? lap.pole.lerp(joint(sign * .45, -.70, -.55), leaving) : targets.kind === "seated" ? joint(sign * .45, -.70, -.55)
      : joint(sign * .35, -.60, -.70).applyQuaternion(chest);
    if (working) {
      const contact = grip(i);
      reachCounter(contact, place(shoulder, bind.waist, calm, waist), sign, taller, w);
      tip.copy(contact);
    }
    const tool = working && draw.holds?.[i];
    const target = (base?.seatedBase && !i && draw.prop === "fork" ? base : sample)?.wrists?.[i];
    const heldTool = target ? followWrist(target, w, floor, taller, draw.fittedHands)
      : tool && tool.weight ? holdTool(tool, taller, grip(i), w, pole, s, draw.fittedHands, scale)
      : prop && draw.prop && !draw.sleep && (holding || draw.fittedHands) ? holdProp(draw.prop, prop, !i, taller,
        metre / scale, floor, (1 - leaving) * (1 - (drop ?? lap?.free ?? 0)), w, drop !== undefined || (lap && prop.hold === "reading") ? undefined : pole, draw.fittedHands) : undefined;
    const knuckles = taller ? joint(sign * .091, -.083, .058) : joint(sign * .055, -.095, .071);
    if (sleeping && night) {
      sleeping.guide(sign, s, h, e, w, tip, k, f, toe, thigh.distanceTo(knee), knee.distanceTo(heel), knuckles.length());
      if (!rise) pole.lerp(e, night.strength);
    }
    let foot = aim(heel, heel.clone().add(joint(0, -.048, .166)), f, toe);
    if (rise && draw.sleep) {
      const lapKnee = taller ? k.clone() : k;
      const sole = draw.fittedHands && !taller ? heelHeight - sockDrop(rise) : 0;
      riseLeg(rise, pelvis, thigh, knee, heel, h, k, f, floor - sole);
      facingProp = riseArm(draw.sleep, sign, pelvis, floor + mattressTop * metre / scale, h, lapKnee, s, w, tip, pole, !taller);
    }
    if (sample?.elbows) pole.copy(sample.elbows[i]);
    const wBefore = w.clone();
    if (rise) easeReach(s, w, l1 + l2, .019 * smooth(0, .04, rise));
    e.copy(heldTool && (target || heldTool.fitted) ? sampleElbow(s, w, l1, wrist.clone().sub(elbow), pole, heldTool.turn,
      !target || target.held?.weight === 1, drop !== undefined ? heldTool.weight ** 4 : target?.held?.weight ?? heldTool.weight) : solveArm(s, w, l1, l2, pole));
    if (sleeping && !rise && e.y < .074 * ratio) e.copy(solveArm(s, w, l1, l2, yAxis));
    tip.add(w).sub(wBefore);
    const soft = (rise ? 0 : sleeping?.relax(sign, e, w, tip) ?? 0) * 1.3; // these fingers bend at their own joints, nearer to the tips: the same touch needs a little more
    const { upper, lower, bindLower, posedLower } = armFrames(shoulder, elbow, wrist, s, e, w, pole);
    const posedHand = tip.clone().sub(w).normalize();
    const fingers = new Quaternion().setFromUnitVectors(knuckles.clone().normalize().applyQuaternion(lower), posedHand).multiply(lower);
    const looks = targets.palms?.[i], palm = facingProp ?? (looks && toBody(looks));
    if (palm) {
      const axis = posedHand;
      const plane = (n: Vector3) => n.addScaledVector(axis, -axis.dot(n)).normalize();
      const facing = plane(joint(-sign, -.32, .14).applyQuaternion(fingers)), normal = plane(palm);
      const twist = Math.atan2(axis.dot(facing.clone().cross(normal)), facing.dot(normal)) * (1 - leaving);
      fingers.premultiply(new Quaternion().setFromAxisAngle(axis, twist));
      lower.premultiply(new Quaternion().setFromAxisAngle(posedLower.clone().normalize(), twist * .6));
    }
    if (heldTool) turnWithGrip(heldTool, fingers, posedHand, lower, bindLower, posedLower, drop);
    else if ((tool && draw.fittedHands) || drop !== undefined || rise) limitWrist(fingers, bindLower.clone().normalize().applyQuaternion(fingers), posedLower);
    transition?.arm(a, upper, lower, fingers, shoulder, elbow, wrist, s, e, w, tip, knuckles);
    if (sleeping) bedSupports(sleeping.support, taller, s, e, w, tip, h, k, f, toe);
    put(dst, a, a, girdle, collar, place(collar, bind.waist, chest, waist));
    put(dst, a + 1, a + 1, upper, shoulder, s);
    put(dst, a + 2, a + 3, lower, elbow, e);
    put(dst, a + 4, a + 23, fingers, wrist, w);
    if (draw.fittedHands) {
      const idle = targets.palms ? "palms" : draw.held?.[i] ? "curl" : "rest";
      applyHand(dst, taller, sign, w, fingers, heldTool?.fitted ? heldTool.fingers : undefined,
        target?.held?.weight ?? heldTool?.weight, draw.sleep || reading ? "sleep" : draw.prop ?? draw.grip ?? draw.handPose ?? idle, ratio, draw.time);
    } else {
      const bend = close ?? (soft || (draw.grip === "cook" ? 1 : draw.grip === "wash" ? .33 + .14 * Math.sin(draw.time * 8 + sign)
        : draw.grip || draw.held?.[i] ? .46 : draw.sleep ? .42 * (1 - (night ? held(night) * night.strength : 0)) : .26));
      closeHand(a, sign, taller, bend, fingers, wrist, w, (b, q, from, to) => put(dst, b, b, q, from, to), heldTool?.fingers.length === 15 ? heldTool : undefined);
    }
    if (targets.kind === "seated" || !draw.sleep) {
      if (targets.kind === "seated") {
        f.z = h.z + thigh.distanceTo(knee) + (mattress ? .045 : cushion ? -.046 : .006);
        f.x = h.x + sign * .032;
        if (shin) { f.x = h.x + shin.x; f.z += shin.z; }
        if (leaving) f.lerp(joint(sign * .047, 0, .023).applyQuaternion(turn).add(h), leaving);
      }
      // Shoes have a longer toe than the plain standing look.
      if (working) {
        f.x = sign * (bind.hip.x + .028);
        f.z = bending ? (i ? .07 : -.18) : (i ? -.033 : -.012);
      } else if (targets.kind === "standing") f.z -= .04;
      f.y = (targets.kind === "seated" ? (targets.floor ?? leg.sole?.[0][1] ?? 0) / scale : 0)
        + heel.y + (taller ? .003 : 0);
      if (base?.feet) f.copy(base.feet[i]).addScaledVector(yAxis, floor);
      foot = sample?.shoes ? new Quaternion().setFromAxisAngle(yAxis, sample.shoes[i]!) : (shin?.foot ?? new Quaternion()).slerp(turn, leaving);
      const direction = f.clone().sub(h), upperLeg = thigh.distanceTo(knee), lowerLeg = knee.distanceTo(heel);
      const rawLength = direction.length(), length = Math.min(rawLength, upperLeg + lowerLeg - 1e-3);
      if (rawLength > 1e-6) direction.divideScalar(rawLength); else direction.set(0, -1, 0);
      if (rawLength > length) f.copy(h).addScaledVector(direction, length);
      const along = (upperLeg ** 2 - lowerLeg ** 2 + length ** 2) / (2 * length);
      const ahead = shin?.knee ?? joint(0, 0, 1), bend = ahead.addScaledVector(direction, -direction.dot(ahead)).normalize();
      k.copy(h).addScaledVector(direction, along).addScaledVector(bend, Math.sqrt(Math.max(0, upperLeg ** 2 - along ** 2)));
    }
    const upperLeg = sleeping || rise ? legTurn(pelvis, thigh, knee, h, k) : aim(thigh, knee, h, k);
    const lowerLeg = sleeping || rise ? legTurn(pelvis, knee, heel, k, f) : aim(knee, heel, k, f);
    if (rise) foot = riseFoot(rise, pelvis, lowerLeg);
    transition?.ankle(b + 2, rise, lowerLeg, foot);
    put(dst, b, b, upperLeg, thigh, h);
    put(dst, b + 1, b + 1, lowerLeg, knee, k);
    put(dst, b + 2, b + 2, foot, heel, f);
  }
  return scale;
}
