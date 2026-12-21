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
  const bob = step * step;
  const still = Math.max(0, 1 - bob - passing * passing);
  const sway = .021 * shift - .016 * passing + .008 * still;
  pose.root = [0, -.034 * bob - .003 * Math.abs(shift) + .002 * breath, sway];
  pose.pelvis = [.009 * step * passing, -.042 * passing + .019 * still, .12 * step - .035 * still];
  pose.chest = [-.019 + .019 * breath - .016 * bob, .060 * passing - .043 * shift - .032 * still, -.245 * step + .055 * still];
  pose.head = [.019 - .014 * breath + .024 * step * passing - .27 * pitch, -.022 * passing + .035 * shift, .125 * step - .53 * yaw];
  for (const index of [0, 1] as const) {
    const side = index ? 1 : -1, stride = step * side, lift = Math.max(0, passing * side);
    const ankle = rest.joints[bone.foot[index]!]!, rate = passing * side;
    const heel = .19 * Math.max(0, (stride - .68) / .32);
    const toe = .168 * Math.max(0, (-stride - .52) / .48);
    const roll = heel - toe - lift * .21 * (1 - stride);
    const sole = ankle[1] * Math.cos(roll) + (roll > 0 ? .037 : -.103) * Math.sin(roll);
    pose.feet[index] = {
      at: [.185 * stride - .026 * lift + .022 * still * side, sole + .033 * lift * lift, ankle[2] * (.82 + .31 * still)],
      pole: [1, 0, .045 * side], turn: [roll, 0, -.104 * side],
    };
    const held = index ? carry.tray || carry.cane || carry.umbrella : carry.left;
    const drink = !held && Math.sign(sip) === side ? Math.abs(sip) : 0;
    const reach = held ? 0 : stretch, gesture = !held && talking && index ? emphasis ?? .5 + .5 * Math.sin(time * 4) : 0;
    const swing = held ? -.076 * stride : -.135 * stride + .021 * rate;
    // The backswing extends the elbow. On the forward swing the forearm folds and lifts.
    const rise = swing * swing * (swing < 0 ? .51 : 1.83);
    const across = measures.armZ * side;
    const wrist: Triple = [.024 + swing + .094 * drink + .036 * reach + .127 * gesture,
      .451 + pose.root[1] + rise + .006 * Math.max(0, -rate) + .337 * drink + .49 * reach + .08 * gesture,
      across + sway + side * ((held ? .008 : .026) + .137 * reach - .078 * drink)];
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
    const anchor: Triple = [-.005, .784, -measures.armZ * .84];
    const angled: Mat3 = mul(chest, euler([.11 * step - .07 * passing, 0, 0]));
    const moved = apply(chest, anchor.map((value, axis) => value - pivot[axis]!)), local = apply(angled, anchor);
    solved.turn[bone.prop] = angled;
    solved.at[bone.prop] = moved.map((value, axis) => solved.at[bone.chest]![axis]! + value - local[axis]!) as Triple;
  }
  return skinMatrices(rest, solved);
}

// A small walker's face is a few pixels high. Share one sampled stride per build and grip instead of
// solving four two-bone chains per person per frame. Interpolate the matrices to keep the feet moving
// continuously. Stops, partial strides, gestures and foreground poses keep the full solve.
const steps = 32, cycle = 2 * Math.PI;
const walks = new WeakMap<MeshSkin, Map<number, Float32Array[]>>();

export function crowdStride(skin: MeshSkin, step: number, passing: number, carry: Carry): Float32Array | undefined {
  if (Math.abs(step * step + passing * passing - 1) > .0001) return undefined;
  const grip = (carry.left ? 1 : 0) + (carry.shoulder ? 2 : 0) + (carry.tray ? 4 : 0) + (carry.cane ? 8 : 0) + (carry.umbrella ? 16 : 0);
  let grips = walks.get(skin);
  if (!grips) walks.set(skin, grips = new Map());
  let samples = grips.get(grip);
  if (!samples) grips.set(grip, samples = []);
  const phase = (1 + Math.atan2(step, passing) / cycle) * steps, low = Math.floor(phase), weight = phase - low;
  const sample = (i: number): Float32Array => {
    const angle = i * cycle / steps;
    return samples[i] ??= peopleMotion(skin, Math.sin(angle), Math.cos(angle), [], carry);
  };
  const a = sample(low % steps), b = sample((low + 1) % steps);
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i]! + weight * (b[i]! - a[i]!);
  return out;
}
