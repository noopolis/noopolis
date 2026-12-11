// More robots, original designs: a slim android and a wind-up tin toy (biped frame: legs at |z| < 0.1 below 0.44,
// arms at |z| >= 0.15), a six-legged crawler (hexapod frame) and an egg-shaped patrol robot (glide frame).
// Seated, the bipeds fold their legs: thighs level on the seat at `androidSeat` and `tinSeat`, shins hanging.
import { shell } from "./robot-body-geometry.ts";
import { ball, illuminated, limb, tinted, type MeshSink } from "./look-kit.ts";

const joint = "#3a4446", white = "#e9ecec", glass = "#1b2224", steel = "#9aa3a8";
const core = illuminated("#8fe3ff");

export const androidSeat = .37, tinSeat = .36;

// Close up the android is built as a machine is: ball joints at hip, knee, ankle, shoulder, elbow and wrist, rounded
// limb shells between them, a tapered chest over a ringed waist, panel seams and hands.
function androidNear(m: MeshSink, seated: boolean): void {
  const ball3 = (x: number, y: number, z: number, r: number, paint = joint): void => ball(m, x, y, z, r, r, r, paint, 12);
  for (const side of [-1, 1]) {
    const z = side * .065, arm = side * .19;
    if (seated) {
      const y = androidSeat + .042;
      ball3(0, y, z, .05);
      limb(m, [.01, y, z, .046], [.18, y, z, .04], tinted, 12);
      ball3(.2, y - .005, z, .042);
      limb(m, [.2, y - .03, z, .036], [.2, androidSeat - .19, z, .03], white, 12);
      ball3(.2, androidSeat - .2, z, .028);
      ball(m, .235, androidSeat - .222, z, .075, .024, .04, joint, 10);
    } else {
      ball(m, .03, .024, z, .075, .024, .04, joint, 10);
      ball3(0, .058, z, .028);
      limb(m, [0, .08, z, .03], [0, .24, z, .036], white, 12);
      ball3(0, .262, z, .042);
      limb(m, [0, .285, z, .042], [0, .425, z, .048], tinted, 12);
      ball3(0, .44, z, .05);
    }
    // The arm: shoulder, upper arm, elbow, forearm, wrist and a hand with its fingers together.
    ball3(0, .7, side * .168, .046);
    limb(m, [0, .68, arm, .036], [0, .56, arm, .031], tinted, 12);
    ball3(0, .54, arm, .033);
    // Seated, the forearms reach forward over the thighs, clear of the seat.
    const [wx, wy] = seated ? [.12, .47] : [.005, .405];
    limb(m, [0, .52, arm, .029], [wx - .01, wy + .015, arm, .025], white, 12);
    ball3(wx, wy, arm, .02);
    ball(m, wx + .02, wy - (seated ? .01 : .035), arm, seated ? .036 : .03, seated ? .02 : .036, .016, joint, 10);
    if (!seated) ball(m, .03, .372, arm - side * .012, .01, .026, .01, joint, 6);
  }
  // Pelvis, a ringed waist and the chest, narrowing to the neck.
  shell(m, "y", [[0, .4, 0, .06, .1], [0, .45, 0, .075, .125], [0, .5, 0, .065, .11]], joint, 14);
  for (const y of [.5, .53, .56]) shell(m, "y", [[0, y, 0, .06, .088], [0, y + .015, 0, .068, .097], [0, y + .03, 0, .06, .088]], y === .53 ? white : joint, 14);
  shell(m, "y", [[0, .58, 0, .07, .1], [0, .63, 0, .088, .128], [0, .7, 0, .09, .135], [0, .75, 0, .075, .12], [0, .785, 0, .045, .07]], tinted, 16);
  // Panel seams on the chest and the core light between them.
  for (const z of [-.05, .05]) m.box(.084, .6, z, .006, .14, .004, joint);
  m.box(.085, .69, 0, .006, .004, .1, joint);
  m.box(.086, .62, 0, .008, .05, .05, core);
  limb(m, [0, .77, 0, .03], [0, .84, 0, .027], joint, 10);
  ball3(0, .8, 0, .034, white);
}

export function android(m: MeshSink, near: boolean, seated = false): void {
  if (near) androidNear(m, seated);
  else for (const side of [-1, 1]) {
    const z = side * .065;
    if (seated) {
      m.box(.085, androidSeat, z, .2, .085, .08, tinted);
      m.box(.2, androidSeat, z, .05, .085, .075, joint);
      m.box(.2, androidSeat - .2, z, .075, .2, .07, white);
      m.box(.23, androidSeat - .245, z, .15, .045, .08, joint);
    } else {
      m.box(.03, 0, z, .15, .045, .08, joint);
      m.box(0, .045, z, .075, .2, .07, white);
      m.box(0, .24, z, .08, .04, .075, joint);
      m.box(0, .28, z, .085, .18, .08, tinted);
    }
    m.box(0, .62, side * .19, .07, .14, .06, tinted);
    m.box(0, .58, side * .19, .06, .04, .055, joint);
    m.box(0, .44, side * .19, .055, .14, .05, white);
    m.box(.005, .4, side * .19, .06, .05, .05, joint);
  }
  if (!near) {
    m.box(0, .44, 0, .15, .1, .2, joint);
    m.box(0, .54, 0, .16, .24, .26, tinted);
    m.box(.081, .62, 0, .01, .06, .06, core);
    m.box(0, .78, 0, .05, .05, .05, joint);
  }
  const h = .83;
  if (near) {
    // A rounded helmet with a curved visor across its face.
    ball(m, 0, h + .11, 0, .1, .12, .09, white, 16);
    ball(m, .032, h + .1, 0, .075, .055, .078, glass, 16);
    m.box(.104, h + .1, 0, .005, .014, .09, core);
  } else {
    m.box(0, h, 0, .2, .22, .18, white);
    m.box(.09, h + .05, 0, .03, .1, .15, glass);
    m.box(.106, h + .1, 0, .005, .018, .1, core);
  }
  if (near) for (const side of [-1, 1]) m.box(0, h + .08, side * .095, .06, .06, .012, joint);
}

export function tinBot(m: MeshSink, near: boolean, seated = false): void {
  for (const side of [-1, 1]) {
    if (seated) {
      m.box(.1, tinSeat, side * .07, .22, .09, .09, steel);
      m.box(.21, tinSeat - .26, side * .07, .09, .26, .09, steel);
      m.box(.24, tinSeat - .31, side * .07, .17, .05, .1, "#2a2a2c");
    } else {
      m.box(.03, 0, side * .07, .17, .05, .1, "#2a2a2c");
      m.box(0, .05, side * .07, .09, .38, .09, steel);
    }
    m.box(0, .46, side * .2, .07, .28, .06, steel);
    m.box(.01, .4, side * .2, .07, .06, .07, "#2a2a2c");
  }
  m.box(0, .42, 0, .22, .38, .28, tinted);
  m.box(.111, .52, 0, .01, .14, .14, "#f1e6c8");
  m.box(.117, .56, 0, .006, .05, .006, "#c9453f");
  if (near) for (const y of [.46, .76]) for (const z of [-.11, .11]) m.box(.112, y, z, .01, .015, .015, "#d8c070");
  m.box(-.13, .56, 0, .04, .03, .03, steel);
  m.box(-.16, .53, 0, .02, .09, .14, steel);
  m.box(0, .8, 0, .05, .04, .05, "#2a2a2c");
  m.box(0, .84, 0, .24, .2, .24, tinted);
  for (const z of [-.05, .05]) m.box(.121, .95, z, .01, .04, .04, illuminated("#ffd966"));
  m.box(.121, .89, 0, .01, .02, .1, "#2a2a2c");
  for (const side of [-1, 1]) m.box(0, .9, side * .13, .06, .06, .02, steel);
  m.box(0, 1.04, 0, .015, .1, .015, steel);
  m.box(0, 1.14, 0, .04, .04, .04, illuminated("#e85d44"));
}

export function hexapod(m: MeshSink, near: boolean): void {
  for (const x of [-.2, 0, .2]) for (const side of [-1, 1]) {
    m.box(x, .14, side * .21, .045, .045, .12, joint);
    m.box(x, 0, side * .27, .04, .18, .04, steel);
    if (near) m.box(x, .13, side * .27, .055, .06, .055, joint);
  }
  shell(m, "y", [[0, .14, 0, .2, .13], [0, .2, 0, .24, .19], [0, .27, 0, .2, .16], [0, .31, 0, .1, .08]], tinted, near ? 12 : 8);
  m.box(.21, .18, 0, .05, .06, .16, "#1b2224");
  m.box(.236, .2, 0, .006, .02, .13, illuminated("#ff6a5a"));
  if (near) m.box(0, .31, 0, .05, .04, .05, joint);
}

export function patrolBot(m: MeshSink, near: boolean): void {
  const sides = near ? 16 : 10;
  shell(m, "y", [[0, 0, 0, .2, .2], [0, .12, 0, .25, .25], [0, .4, 0, .26, .26], [0, .62, 0, .235, .235]], tinted, sides);
  shell(m, "y", [[0, .62, 0, .235, .235], [0, .74, 0, .225, .225]], glass, sides);
  shell(m, "y", [[0, .74, 0, .225, .225], [0, .86, 0, .205, .205]], white, sides);
  shell(m, "y", [[0, .86, 0, .205, .205], [0, .9, 0, .2, .2]], illuminated("#6fb8ff"), sides);
  shell(m, "y", [[0, .9, 0, .2, .2], [0, 1.0, 0, .15, .15], [0, 1.06, 0, .06, .06]], white, sides);
  for (const z of [-.08, .08]) m.box(.225, .67, z, .01, .03, .03, illuminated("#ff6a5a"));
  if (near) m.box(.22, .2, 0, .02, .1, .16, "#2e3536");
}
