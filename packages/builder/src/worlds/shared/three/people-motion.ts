import { apply, bone, euler, mul, restPose, skinMatrices, solvePose, type IdleSignals, type Mat3, type MeshSkin, type Triple } from "../layout/index.ts";
import { TRAY_HAND } from "./look-person-tray.ts";

export interface Carry {
  tray?: boolean | undefined;
  shoulder?: boolean | undefined;
  left?: boolean | undefined;
  cane?: boolean | undefined;
  umbrella?: boolean | undefined;
}

export function peopleMotion(skin: MeshSkin, step: number, passing: number, signals: IdleSignals, carry: Carry,
  talking = false, time = 0, emphasis?: number): Float32Array {
  const { rest, measures } = skin, pose = restPose(rest);
  const [breath = 0, yaw = 0, pitch = 0, shift = 0, sip = 0, stretch = 0] = signals;
  const sway = .021 * shift - .016 * passing, bob = step * step;
  pose.root = [0, -.039 * bob - .003 * Math.abs(shift) + .002 * breath, sway];
  pose.pelvis = [.009 * step * passing, -.042 * passing, .12 * step];
  pose.chest = [-.019 + .019 * breath - .016 * bob, .060 * passing - .043 * shift, -.245 * step];
  pose.head = [.019 - .014 * breath + .024 * step * passing - .27 * pitch, -.022 * passing + .035 * shift, .125 * step - .53 * yaw];
  for (const index of [0, 1] as const) {
    const side = index ? 1 : -1, stride = step * side, lift = Math.max(0, passing * side);
    const ankle = rest.joints[bone.foot[index]!]!, rate = passing * side;
    const heel = .19 * Math.max(0, (stride - .68) / .32);
    const toe = .31 * Math.max(0, (-stride - .52) / .48);
    const roll = heel - toe - lift * .16 * (1 - stride);
    const sole = ankle[1] * Math.cos(roll) + (roll > 0 ? .037 : -.103) * Math.sin(roll);
    pose.feet[index] = {
      at: [.185 * stride - .026 * lift, sole + .041 * lift * lift, ankle[2]],
      pole: [1, 0, .045 * side], turn: [roll, 0, -.045 * side],
    };
    const held = index ? carry.tray || carry.cane || carry.umbrella : carry.left;
    const drink = !held && Math.sign(sip) === side ? Math.abs(sip) : 0;
    const reach = held ? 0 : stretch, gesture = !held && talking && index ? emphasis ?? .5 + .5 * Math.sin(time * 4) : 0;
    const swing = held ? -.076 * stride : -.125 * stride + .024 * rate;
    const across = measures.armZ * side;
    const wrist: Triple = [.024 + swing + .094 * drink + .036 * reach + .127 * gesture,
      .434 + pose.root[1] + swing * swing * 1.72 + .013 * Math.max(0, -rate) + .337 * drink + .49 * reach + .08 * gesture,
      across + sway + side * (.008 + .137 * reach - .078 * drink)];
    if (index && carry.tray) {
      wrist[0] = TRAY_HAND.x - .04;
      wrist[1] = TRAY_HAND.y + .008 + pose.root[1] * .35;
      wrist[2] = measures.armZ - .014;
    } else if (index && carry.umbrella) {
      wrist[0] = .109;
      wrist[1] = .583;
    } else if (index && carry.cane) {
      wrist[1] = .47 + .02 * lift;
    }
    pose.hands[index] = { at: wrist, pole: [-1, -.4 - .15 * rate, .18 * side + side * .56 * reach],
      turn: [held ? 0 : -.12 * rate, 0, 0] };
  }
  const solved = solvePose(rest, pose);
  if (carry.tray) solved.turn[bone.hand[1]!] = [0, -1, 0, 0, 0, 1, -1, 0, 0];
  else if (carry.cane || carry.umbrella) solved.turn[bone.hand[1]!] = euler([-.12 * step, 0, 0]);
  if (carry.left) solved.turn[bone.hand[0]!] = euler([.19 * step - .12 * passing, 0, 0]);
  if (carry.shoulder) {
    const chest = solved.turn[bone.chest]!, pivot = rest.joints[bone.chest]!;
    const anchor: Triple = [-.005, .77, -measures.armZ * .84];
    const angled: Mat3 = mul(chest, euler([.11 * step - .07 * passing, 0, 0]));
    const moved = apply(chest, anchor.map((value, axis) => value - pivot[axis]!)), local = apply(angled, anchor);
    solved.turn[bone.prop] = angled;
    solved.at[bone.prop] = moved.map((value, axis) => solved.at[bone.chest]![axis]! + value - local[axis]!) as Triple;
  }
  return skinMatrices(rest, solved);
}
