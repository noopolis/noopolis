// A person's face close up, on the fine head (look-person-head.ts headOf): eyes with whites, irises, pupils, a glint,
// lids and lash lines, brows, a nose with its wings and nostrils, lips, and cheeks, in one of a few expressions. The
// face is its own shared part per expression, so a body changes expression by swapping one small model. Lips and lids
// are the skin a shade darker or lighter; brows the hair; irises the eye colour slot.
import { ball, hair, skin, trim, type MeshSink } from "./look-kit.ts";
import { tube, type TubePoint } from "./look-tube.ts";
import { front, headOf, type Head } from "./look-person-head.ts";
import type { Age, Brows, Eyes, Mouth, Nose } from "./look-person-traits.ts";
import type { FaceExpression, Presentation } from "../../core/index.ts";

const ink = "#1b1412", white = "#f7f3ec", inside = "#3a1714", teeth = "#efe9dc", rouge = "#9a3f4a";

interface Kind { eyes: Eyes; brows: Brows; nose: Nose; mouth: Mouth; presents: Presentation }

// Half the width and half the height of an eye's opening, by kind: a touch larger than life, so the eyes still read
// when the whole face is a few dozen pixels tall.
const eyeSize: Readonly<Record<Eyes, readonly [number, number]>> = {
  dot: [.0145, .0102], round: [.0155, .0118], almond: [.017, .0099], narrow: [.0172, .0082], wide: [.0178, .0126],
};

// How an expression moves the face: lids (upper raised, lower raised), brows (inner end, whole), mouth corners,
// how far the lips part and how wide the mouth draws.
interface Pose { upper: number; lower: number; browInner: number; brow: number; corners: number; open: number; wide: number; cheeks: number }
const poses: Readonly<Record<FaceExpression, Pose>> = {
  neutral: { upper: 0, lower: 0, browInner: 0, brow: 0, corners: 0, open: 0, wide: 1, cheeks: 0 },
  smiling: { upper: 0, lower: .35, browInner: .001, brow: .002, corners: .0055, open: 0, wide: 1.18, cheeks: 1 },
  worried: { upper: .15, lower: 0, browInner: .0075, brow: .001, corners: -.0042, open: 0, wide: .9, cheeks: 0 },
  talking: { upper: .08, lower: 0, browInner: .002, brow: .002, corners: 0, open: .0065, wide: .95, cheeks: .3 },
};

// A path across the face at height y(t), t from -1 (one end) to 1, lying `lift` off the surface.
const across = (h: Head, z0: number, z1: number, y: (t: number) => number, r: (t: number) => number, lift = 0, steps = 6): TubePoint[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const t = -1 + 2 * i / steps, z = (z0 + z1) / 2 + (z1 - z0) / 2 * t;
    return [front(h, z) + lift, y(t), z, r(t)];
  });

function eye(m: MeshSink, h: Head, side: number, kind: Eyes, pose: Pose, her: boolean, shut: boolean): void {
  const [w, t] = eyeSize[kind], z = side * h.rz * .4, y = h.y + .002, x = front(h, z) - .0026;
  if (shut) {
    // A blink: the upper lid closed over the eye, its lashes along the bottom of the opening.
    ball(m, x + .0008, y, z, .0036, t * 1.12, w * 1.04, skin, 14);
  } else {
    // A shallow white, almost flush with the face, the iris and pupil flat on it, a glint; the lids frame the opening.
    ball(m, x, y, z, .0034, t * 1.1, w * 1.02, white, 14);
    const iris = Math.min(t * 1.02, .0084);
    ball(m, x + .0024, y - .0003, z, .0012, iris, iris, trim, 14);
    ball(m, x + .0031, y - .0003, z, .0008, iris * .5, iris * .5, ink, 10);
    ball(m, x + .0037, y + iris * .35, z - side * iris * .3, .0005, iris * .22, iris * .22, white, 6);
  }
  // Lids: the upper drops to the opening's top (or lifts, worried), the lower rises with a smile; shut, to the bottom.
  const top = (u: number): number => shut ? y - t * (1 - u * u * .8) * .7 : y + t * (1 - u * u * .8) * (1 - .08 + pose.upper) + .0004;
  const bottom = (u: number): number => y - t * (1 - u * u * .8) * (1 - pose.lower);
  const inner = -side, span = (k: number): [number, number] => [z + inner * w * k, z - inner * w * k];
  const [a, b] = span(1.15), [c, d] = span(1.02);
  tube(m, across(h, a, b, (u) => top(u * inner) + .0026, (u) => .0036 * (1 - .3 * u * u), -.001), skin, 8, .6, .94);
  const lash = her ? .0038 : .003;
  tube(m, across(h, c, d, (u) => top(u * inner), (u) => lash * (1 - .4 * u * u), .0008), ink, 6, .55);
  // Her lashes sweep out past the outer corner.
  if (her) tube(m, [[front(h, d) + .0008, top(1) - .0004, d, lash * .7], [front(h, d - inner * w * .35) - .0004, top(1) + .0034, d - inner * w * .35, .0012]], ink, 5, .55);
  tube(m, across(h, a, b, (u) => bottom(u) - .0016, (u) => (.0026 + pose.lower * .0016) * (1 - .3 * u * u), -.0008), skin, 8, .6, 1.02);
  // The fold above the lid and a hint of the socket's shade under the brow.
  tube(m, across(h, c, d, (u) => top(u * inner) + .0074, () => .0016, -.0012), skin, 6, .6, .84);
}

function brow(m: MeshSink, h: Head, side: number, kind: Brows, pose: Pose): void {
  const z0 = side * h.rz * .14, z1 = side * h.rz * .66, base = h.y + .018 + pose.brow;
  const arch = kind === "arched" ? .006 : kind === "straight" ? .0015 : .0035, thick = kind === "thick" ? .0058 : kind === "thin" ? .0034 : .0045;
  // t runs from the inner end (-1) to the outer (1); the inner end lifts when worried.
  tube(m, across(h, z0, z1, (t) => base + arch * (1 - t * t) + pose.browInner * (1 - t) / 2 - .002 * Math.max(0, t), (t) => thick * (1 - .35 * Math.max(0, t)), .0012, 6),
    hair, 6, .5, 1);
}

function nose(m: MeshSink, h: Head, kind: Nose): void {
  const x = front(h, 0), length = kind === "long" ? .04 : kind === "button" || kind === "small" ? .029 : .035;
  const tipY = h.y - length + .006, out = kind === "long" ? .016 : kind === "small" ? .009 : .012, wing = kind === "broad" ? .0125 : .0092;
  tube(m, [[x - .006, h.y + .004, 0, .0052], [x - .002, h.y - .01, 0, .0056], [x + out * .6, tipY + .01, 0, .0066], [x + out * .85, tipY + .002, 0, .0074]], skin, 10, .9);
  ball(m, x + out * .82, tipY, 0, .0078, .0072, kind === "button" ? .0092 : .0078, skin, 12);
  for (const side of [-1, 1]) {
    ball(m, x + out * .35, tipY - .002, side * wing, .0072, .0062, .0058, skin, 10);
    ball(m, x + out * .55, tipY - .0062, side * wing * .58, .0028, .0011, .0026, inside, 6);
  }
}

function mouth(m: MeshSink, h: Head, kind: Mouth, pose: Pose, her: boolean): void {
  const half = (kind === "small" ? .0135 : kind === "grin" ? .021 : kind === "full" ? .019 : .0175) * pose.wide;
  const full = kind === "full" ? 1.3 : kind === "small" ? .85 : 1, y = h.y - .051, smile = kind === "smile" || kind === "grin" ? .0012 : 0;
  // Corners lift or drop along a curve that is flat in the middle.
  const curve = (t: number): number => y + (pose.corners + smile) * t * t;
  const surface = (z: number): number => front(h, z, .93);
  const lip = (dy: number, r: number, lift: number, shade: number, gap: (t: number) => number): void =>
    tube(m, Array.from({ length: 9 }, (_, i): TubePoint => {
      const t = -1 + i / 4, z = half * t;
      return [surface(z) + lift, curve(t) + dy + gap(t), z, r * (1 - .55 * t * t)];
    }), her ? rouge : skin, 8, .55, her ? shade + .3 : shade);
  if (pose.open > 0) {
    // Parted lips: a dark mouth between them and the upper teeth.
    ball(m, surface(0) - .003, y - pose.open * .45, 0, .004, pose.open * .62, half * .78, inside, 12);
    ball(m, surface(0) - .0012, y - .0006, 0, .0024, .0019, half * .55, teeth, 10);
  }
  lip(.0033 + pose.open * .3, .0038 * full, -.0006, .6, () => 0);
  lip(-.0042 - pose.open, .0046 * full, -.0004, .7, (t) => .0008 * t * t);
  // The line between the lips, and a shadow under the lower lip.
  if (pose.open <= 0) tube(m, Array.from({ length: 9 }, (_, i): TubePoint => {
    const t = -1 + i / 4;
    return [surface(half * t) + .0014, curve(t), half * t * 1.04, .0027];
  }), inside, 5, .6);
  tube(m, across(h, -half * .6, half * .6, () => y - .0135 - pose.open, () => .0022, -.0016, 4), skin, 6, .6, .82);
  if (pose.cheeks > 0) for (const side of [-1, 1])
    ball(m, front(h, side * h.rz * .5) - .011, h.y - .024, side * h.rz * .5, .011, .011 * (1 + pose.cheeks * .15), .013, skin, 12);
}

/** The close-up face of a person in an expression, its eyes `shut` mid-blink. */
export function drawCloseFace(m: MeshSink, age: Age, kind: Kind, expression: FaceExpression, shut = false): void {
  const h = headOf(age, true), pose = poses[expression], her = kind.presents === "woman" && age !== "child";
  for (const side of [-1, 1]) {
    eye(m, h, side, kind.eyes, pose, her, shut);
    brow(m, h, side, kind.brows, pose);
  }
  nose(m, h, kind.nose);
  mouth(m, h, kind.mouth, pose, her);
}
