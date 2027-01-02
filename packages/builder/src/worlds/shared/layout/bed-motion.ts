// Bed coordinates: +X to the pillow, +Z across the mattress, Y zero at the sheet.
// Exit runs from asleep (0) to standing on the floor (1). Entry uses the same contacts in reverse.
import { liveNoise, smooth } from "../../core/index.ts";
import { bone, type MeshSkin, type Triple } from "./body-skeleton.ts";
import { restPose, solvePose, skinMatrices, euler, apply } from "./body-pose.ts";
import type { BedCover } from "./interior-types.ts";
import { robotPillowOffset } from "./robot-measures.ts";

export interface BedMotion {
  cover: BedCover;
  exit: number;
  roll: number;
  fold: number;
  stretch: number;
  side: number;
}

// Stagger the windows by berth. Turn times follow the scene clock across midnight.
export function bedMotion(cover: BedCover, id: string, minute: number, exit = 0): BedMotion {
  const side = Math.sign(cover.offset) || 1;
  const night = ((minute % 1440) + 720) % 1440 + 720;
  const delay = 18 * liveNoise(id, "turn") + (side > 0 ? 32 : 0);
  let roll = -side;
  for (const [i, next] of [1, 0, -1, side, -side].entries()) {
    const start = 1440 + i * 87 + delay;
    roll += (next - roll) * smooth(start, start + .16, night);
  }
  const stretch = smooth(.04, .18, exit) - smooth(.2, .34, exit);
  roll *= 1 - smooth(0, .2, exit);
  return { cover, exit, roll, side, stretch, fold: smooth(.23, .49, exit) };
}

// The blanket hides the legs until it is turned down (bedMotion fold).
export const legsOut = (motion: BedMotion): number => smooth(.22, .3, motion.exit);

// The walker stops just outside the edge. A wall-side sleeper uses the foot of the bed.
export function bedside(c: BedCover, scale: number): Triple {
  const space = (c.clearance ?? .145) * scale;
  return c.edge ? [-.32 * scale, -c.height, c.edge * (c.width / 2 + space) - c.offset]
    : [robotPillowOffset * scale - c.length - space, -c.height, 0];
}

export function sleeperMatrices(skin: MeshSkin, motion: BedMotion, scale: number, time: number, berthScale = scale, tucked = false): Float32Array {
  const { cover, roll, stretch, side, exit } = motion;
  const { rest } = skin, p = restPose(rest), hip = rest.joints[bone.pelvis]![1];
  const sit = smooth(.37, .66, exit), swing = smooth(.43, .69, exit), stand = smooth(.82, 1, exit);
  const reach = smooth(.22, .32, exit) - smooth(.37, .55, exit);
  const breath = Math.sin(time * .92 + side * 2.4) * .004;
  const lean = Math.sin(stand * Math.PI) * .39;
  const curl = .32 * Math.sin(sit * Math.PI);
  const [ex, floor, ez] = bedside(cover, berthScale).map(n => n / scale) as Triple;
  const yaw = Math.PI + cover.edge * swing * Math.PI / 2;
  const facing = euler([0, 0, yaw]);
  const ahead = (distance: number, y: number, across: number): Triple =>
    apply(facing, [distance, y, across]);
  const mix = (a: number, b: number, f: number): number => a + (b - a) * f;
  // Keep both ankles within reach on a high mattress.
  const far = Math.min(.245, Math.sqrt(Math.max(.12 ** 2, (hip - .068) ** 2 - floor ** 2))) * (1 - stand);
  const x = mix(robotPillowOffset * berthScale / scale - .45, ex + (cover.edge ? 0 : far), swing);
  const z = mix(tucked || !cover.offset ? 0 : -side * .125, ez - cover.edge * far, swing);
  const y = mix(mix(.103 + .027 * Math.abs(roll), .063, sit), hip + floor, stand);
  const pitch = (1 - sit) * Math.PI / 2;
  p.root = [x, y - hip, z];
  // While flat, turn the hips about the spine along with the shoulders. The turn is
  // complete before the trunk rises, when the yaw takes the legs over the edge.
  p.pelvis = roll ? [pitch - roll * .83, -Math.PI / 2, yaw + Math.PI / 2] : [pitch, 0, yaw];
  p.chest = [-.064 * (1 - sit) + breath - lean - curl, 0, roll * .35];
  p.head = [.04 * (1 - sit) - .15 * sit + .14 * stand - .08 * stretch, 0, roll * .23];
  const place = (a: number, b: number, c: number): Triple => {
    const [dx, dy, dz] = ahead(a, b, c);
    return [x + dx, y + dy, z + dz];
  };
  for (const i of [0, 1] as const) {
    const s = i ? 1 : -1;
    const bent = Math.abs(roll) * (tucked ? .045 + .018 * s * roll : .075 + .027 * s * roll);
    const length = hip - rest.joints[bone.foot[i]!]![1];
    // Lift both heels clear of the mattress before dropping them to the floor.
    const down = smooth(.625, .723, exit), lift = .086 * Math.sin(swing * Math.PI);
    p.feet[i] = {
      at: place(mix(length - .024 - bent, far, swing),
        mix((tucked ? -.052 : -.035) + lift + roll * s * (tucked ? .018 : .052), floor + .062 - y, down),
        mix(s * .063 - roll * .055, s * .077, swing)),
      pole: ahead(.23 + swing, (tucked ? .32 : 1) * (1 - swing), -roll * 1.8 + s * .09),
      turn: [pitch - (tucked ? .65 : .28) * (1 - sit), 0, yaw + .09 * s],
    };
    // The lower arm folds under the cheek. The upper hand rests near the chest, then gathers the sheet.
    const tuck = Math.max(0, -s * roll), restHand = tucked ? .04 + .08 * tuck : .16 + .08 * tuck;
    p.hands[i] = {
      at: place(mix(-restHand - .38 * stretch + .19 * reach, .16 + .09 * lean - .13 * stand, sit),
        mix((tucked ? .032 - .03 * tuck : .125 - .121 * tuck) + .18 * stretch + .095 * reach, .062 - .082 * stand, sit),
        mix((tucked ? .095 : .115) * s - .11 * roll + .08 * stretch * s, (.091 + stand * .076) * s, sit)),
      pole: ahead(-.05 - sit, -.45, s * .95),
    };
  }
  return skinMatrices(rest, solvePose(rest, p));
}
