// More robots, original designs, each in the frame of its gait (body-gait.ts). The body shell takes the instance
// paint, so a street of coffee machines comes in many enamels. Lights glow after dusk.
import { wheel } from "./vehicle-parts.ts";
import { ball, illuminated, tinted, type MeshSink } from "./look-kit.ts";

const dark = "#2b3436", steel = "#8a9597", light = "#cfd6d8", glass = "#1d2628";
const cyan = illuminated("#7fe0d8");

// Glide frame: an espresso machine on a wheeled base. Arms at |z| >= 0.2 above 0.5 swing as it rolls.
export function coffeeBot(m: MeshSink, near: boolean): void {
  m.box(0, 0, 0, .44, .08, .38, dark);
  for (const x of [-.15, .15]) for (const z of [-.16, .16]) m.box(x, -.01, z, .08, .05, .05, "#1a1f20");
  m.box(0, .08, 0, .36, .62, .32, tinted);
  m.box(-.02, .7, 0, .38, .07, .34, "#2e3536");
  m.box(-.07, .77, 0, .16, .13, .16, "#5b3a26");
  m.box(-.07, .9, 0, .17, .02, .17, steel);
  m.box(.19, .14, 0, .05, .03, .24, steel);
  m.box(.17, .4, 0, .07, .1, .08, light);
  m.box(.18, .18, 0, .07, .08, .07, "#f4efe6");
  m.box(.185, .54, 0, .012, .1, .18, glass);
  for (const z of [-.04, .04]) m.box(.192, .58, z, .008, .025, .025, cyan);
  m.box(.192, .555, 0, .008, .008, .04, cyan);
  for (const side of [-1, 1]) {
    m.box(0, .5, side * .21, .07, .18, .05, steel);
    m.box(.03, .5, side * .225, .08, .04, .06, light);
  }
  if (!near) return;
  m.box(.17, .5, 0, .02, .03, .03, steel);
  for (const y of [.25, .32]) m.box(.181, y, -.12, .005, .03, .03, illuminated("#ffb35c"));
  m.box(.2, .27, 0, .02, .01, .05, "#6b3f22");
  m.box(-.181, .3, 0, .004, .25, .22, "#2e3536");
}

// Trot frame: a four-legged walking robot. Legs below 0.3, body over x in [-0.42, 0.42], sensor head ahead.
// Resting, it folds its legs flat along its sides and lays its belly on the ground.
export function robotDog(m: MeshSink, near: boolean, rest = false): void {
  const lift = rest ? -.27 : 0;
  for (const x of [-.3, .3]) for (const side of [-1, 1]) {
    if (rest) {
      m.box(x + .04, 0, side * .17, .26, .06, .06, dark);
      m.box(x + .18, 0, side * .17, .06, .03, .07, "#1a1f20");
      continue;
    }
    m.box(x, .15, side * .13, .08, .18, .065, dark);
    m.box(x + .03, 0, side * .13, .065, .17, .055, "#3b4446");
    m.box(x + .04, 0, side * .13, .08, .03, .07, "#1a1f20");
    if (near) m.box(x + .02, .15, side * .165, .06, .06, .01, steel);
  }
  m.box(0, .3 + lift, 0, .84, .16, .3, tinted);
  m.box(0, .46 + lift, 0, .5, .015, .06, cyan);
  m.box(-.02, .46 + lift, 0, .7, .03, .22, "#3b4446");
  m.box(.5, .32 + lift, 0, .18, .16, .2, dark);
  m.box(.595, .37 + lift, 0, .012, .05, .16, cyan);
  if (near) {
    for (const side of [-1, 1]) m.box(.46, .48 + lift, side * .07, .04, .06, .03, steel);
    m.box(-.43, .34 + lift, 0, .04, .08, .12, steel);
    m.box(.42, .3 + lift, 0, .06, .14, .24, "#3b4446");
  }
}

// Glide frame: a low round cleaning robot with a bumper, a sensor turret and side brushes.
export function vacuumBot(m: MeshSink, near: boolean): void {
  const sides = near ? 14 : 10;
  ball(m, 0, .045, 0, .2, .045, .2, tinted, sides);
  m.oval(0, .09, 0, .17, .17, "#2f3a3c", sides);
  m.box(0, .085, 0, .08, .03, .08, light);
  m.box(.035, .1, 0, .01, .012, .05, illuminated("#7fe0a0"));
  m.box(.16, .01, 0, .06, .05, .26, dark);
  for (const side of [-1, 1]) {
    m.box(.14, 0, side * .15, .1, .008, .02, light);
    m.box(.14, 0, side * .15, .02, .008, .1, light);
  }
  if (near) for (const x of [-.06, .06]) m.box(x, .088, .1, .03, .005, .03, steel);
}

// Glide frame: a six-wheeled sidewalk courier with a cargo lid and a tall flag.
export function deliveryBot(m: MeshSink, near: boolean): void {
  for (const x of [-.2, 0, .2]) for (const side of [-1, 1]) wheel(m, x, .07, side * .19, .07, .05, false, false, true);
  m.box(0, .1, 0, .56, .34, .36, tinted);
  m.box(0, .44, 0, .58, .05, .38, "#e9ecea");
  m.box(.285, .22, 0, .012, .14, .26, glass);
  for (const z of [-.06, .06]) m.box(.292, .28, z, .008, .04, .04, cyan);
  m.box(-.24, .44, .16, .015, .55, .015, light);
  m.box(-.2, .9, .16, .1, .07, .012, illuminated("#ff8a3d"));
  if (!near) return;
  m.box(.292, .24, 0, .008, .01, .06, cyan);
  for (const side of [-1, 1]) m.box(0, .3, side * .181, .3, .03, .005, "#2e3536");
  m.box(-.29, .3, 0, .01, .05, .2, illuminated("#e85d44"));
}

// Hover frame: a four-rotor drone floating at head height. Rotors above 0.95 flutter.
export function drone(m: MeshSink, near: boolean): void {
  m.box(0, .82, 0, .26, .09, .26, tinted);
  m.box(0, .91, 0, .16, .03, .16, dark);
  for (const yaw of [Math.PI / 4, -Math.PI / 4]) m.box(0, .86, 0, .72, .03, .045, dark, yaw);
  const tip = .25;
  for (const x of [-tip, tip]) for (const z of [-tip, tip]) {
    m.box(x, .86, z, .06, .09, .06, "#3b4446");
    m.box(x, .95, z, .34, .012, .045, light, Math.PI / 6);
    m.box(x, .95, z, .34, .012, .045, light, -Math.PI / 3);
    m.box(x + .03, .84, z, .02, .02, .02, illuminated(x > 0 ? (z > 0 ? "#7fe08a" : "#ff6a5a") : "#fff2c0"));
  }
  m.box(.1, .73, 0, .09, .09, .09, glass);
  m.box(.146, .76, 0, .01, .04, .04, cyan);
  for (const side of [-1, 1]) m.box(0, .72, side * .1, .26, .02, .02, steel);
  if (near) for (const side of [-1, 1]) m.box(0, .74, side * .1, .02, .08, .02, steel);
}
