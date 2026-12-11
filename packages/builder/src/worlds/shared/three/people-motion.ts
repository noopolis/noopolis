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
  talking = false, time = 0): Float32Array {
  const { rest, measures } = skin, pose = restPose(rest);
  const [breath = 0, yaw = 0, pitch = 0, shift = 0, sip = 0, stretch = 0] = signals;
  const sway = .021 * shift - .012 * passing;
  pose.root = [0, -.046 * step * step - .003 * Math.abs(shift), sway];
  pose.pelvis = [0, -.032 * passing, .12 * step];
  pose.chest = [-.025 - .013 * breath, .048 * passing - .043 * shift, -.245 * step];
  pose.head = [.025 - .27 * pitch, -.022 * passing + .035 * shift, .125 * step - .53 * yaw];
  for (const index of [0, 1] as const) {
    const side = index ? 1 : -1, stride = step * side, lift = Math.max(0, passing * side);
    const ankle = rest.joints[bone.foot[index]!]!;
    pose.feet[index] = {
      at: [.188 * stride - .026 * lift, ankle[1] + .061 * lift * lift, ankle[2]],
      pole: [1, 0, .045 * side], turn: [lift * (.24 * stride - .12), 0, 0],
    };
    const held = index ? carry.tray || carry.cane || carry.umbrella : carry.left;
    const drink = !held && Math.sign(sip) === side ? Math.abs(sip) : 0;
    const reach = held ? 0 : stretch, gesture = !held && talking && index ? .5 + .5 * Math.sin(time * 4) : 0;
    const swing = held ? -.076 * stride : -.135 * stride;
    const across = measures.armZ * side;
    const wrist: Triple = [.024 + swing + .094 * drink + .036 * reach + .127 * gesture,
      .43 + pose.root[1] + swing * swing * 1.65 + .337 * drink + .49 * reach + .08 * gesture,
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
    pose.hands[index] = { at: wrist, pole: [-1, -.4, .18 * side + side * .56 * reach] };
  }
  const solved = solvePose(rest, pose);
  if (carry.tray) solved.turn[bone.hand[1]!] = [0, -1, 0, 0, 0, 1, -1, 0, 0];
  else if (carry.cane || carry.umbrella) solved.turn[bone.hand[1]!] = euler([-.12 * step, 0, 0]);
  if (carry.left) solved.turn[bone.hand[0]!] = euler([.19 * step - .12 * passing, 0, 0]);
  if (carry.shoulder) {
    const chest = solved.turn[bone.chest]!, pivot = rest.joints[bone.chest]!;
    const anchor: Triple = [-.006, .765, -measures.armZ * .89];
    const angled: Mat3 = mul(chest, euler([.11 * step - .07 * passing, 0, 0]));
    const moved = apply(chest, anchor.map((value, axis) => value - pivot[axis]!)), local = apply(angled, anchor);
    solved.turn[bone.prop] = angled;
    solved.at[bone.prop] = moved.map((value, axis) => solved.at[bone.chest]![axis]! + value - local[axis]!) as Triple;
  }
  return skinMatrices(rest, solved);
}
