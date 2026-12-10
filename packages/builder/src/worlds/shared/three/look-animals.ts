// The other animals of real European cities: horses in the trot frame (legs below 0.3, body over x in [-0.42, 0.42],
// head ahead, tail behind), birds in the hop or waddle frame. A coat takes the instance paint. Resting (seated or
// asleep) folds the legs away and lays the body on the ground. Dogs and cats are in look-pets.ts.
import { ball, tinted, type MeshSink } from "./look-kit.ts";

const eye = "#1d1a18";

export function horse(m: MeshSink, rest: boolean, near: boolean): void {
  const lift = rest ? -.3 : 0, mane = "#2a2320";
  for (const x of [-.32, .32]) for (const side of [-1, 1]) {
    if (rest) {
      // Lying down: the legs fold under the body, the forelegs tucked ahead with the hooves showing.
      m.box(x + .08, 0, side * .13, .22, .06, .07, tinted);
      m.box(x + .2, 0, side * .13, .05, .05, .08, "#1f1a17");
      continue;
    }
    m.box(x, .03, side * .1, .07, .32, .07, tinted);
    m.box(x, 0, side * .1, .08, .05, .08, "#1f1a17");
  }
  if (near) ball(m, 0, .45 + lift, 0, .44, .15, .15, tinted, 10);
  else m.box(0, .3 + lift, 0, .86, .3, .3, tinted);
  m.box(.38, .48 + lift, 0, .16, .32, .14, tinted);
  m.box(.5, .74 + lift, 0, .3, .13, .12, tinted);
  m.box(.64, .74 + lift, 0, .06, .1, .11, "#3a2b22");
  m.box(.33, .62 + lift, 0, .08, .32, .04, mane);
  m.box(-.47, .36 + lift, 0, .06, .24, .06, mane);
  for (const side of [-1, 1]) {
    m.box(.42, .86 + lift, side * .04, .04, .07, .03, tinted);
    m.box(.58, .8 + lift, side * .062, .02, .025, .01, eye);
  }
  if (near) m.box(0, .6 + lift, 0, .28, .03, .32, "#5b3a26");
}

// Hop frame: legs below 0.12, head (x > 0.1, y > 0.26) bobs forward and back as it walks.
export function pigeon(m: MeshSink, rest: boolean, near: boolean): void {
  const drop = rest ? -.1 : 0;
  if (!rest) for (const side of [-1, 1]) {
    m.box(0, 0, side * .04, .02, .12, .02, "#c45b5b");
    m.box(.02, 0, side * .04, .06, .01, .03, "#c45b5b");
  }
  if (near) ball(m, -.02, .17 + drop, 0, .16, .07, .08, tinted, 8);
  else m.box(-.03, .1 + drop, 0, .3, .15, .16, tinted);
  m.box(.06, .12 + drop, 0, .12, .15, .15, "#8f8aa0");
  m.box(.11, .22 + drop, 0, .08, .08, .1, "#5f8a74");
  m.box(.14, .28 + drop, 0, .1, .08, .08, tinted);
  m.box(.2, .3 + drop, 0, .04, .02, .02, "#3a3a3a");
  for (const side of [-1, 1]) {
    m.box(.165, .32 + drop, side * .041, .015, .015, .005, "#e07a3e");
    m.box(-.05, .2 + drop, side * .081, .16, .02, .01, "#3d3d44");
  }
  m.box(-.21, .13 + drop, 0, .14, .03, .12, "#55565e");
}

export function gull(m: MeshSink, rest: boolean, near: boolean): void {
  const drop = rest ? -.1 : 0;
  if (!rest) for (const side of [-1, 1]) {
    m.box(0, 0, side * .05, .025, .12, .025, "#e8a99a");
    m.box(.025, 0, side * .05, .08, .01, .04, "#e8a99a");
  }
  if (near) ball(m, -.03, .18 + drop, 0, .2, .08, .1, "#f4f4f0", 8);
  else m.box(-.04, .1 + drop, 0, .4, .16, .18, "#f4f4f0");
  m.box(-.08, .22 + drop, 0, .34, .05, .2, "#9aa3aa");
  m.box(-.28, .17 + drop, 0, .12, .04, .12, "#2a2a2c");
  m.box(.13, .2 + drop, 0, .1, .1, .1, "#f4f4f0");
  m.box(.16, .27 + drop, 0, .11, .09, .09, "#f4f4f0");
  m.box(.24, .29 + drop, 0, .07, .025, .025, "#f2c94b");
  m.box(.26, .285 + drop, 0, .015, .01, .026, "#d9483b");
  for (const side of [-1, 1]) m.box(.19, .32 + drop, side * .046, .015, .015, .005, "#2a2a2c");
}

// Waddle frame: feet below 0.1; the body rolls side to side over them. Drakes wear a green head and white collar.
export function duck(m: MeshSink, drake: boolean, rest: boolean, near: boolean): void {
  const drop = rest ? -.08 : 0, body = drake ? "#9c9a94" : "#8a6a4a";
  if (!rest) for (const side of [-1, 1]) {
    m.box(0, 0, side * .05, .025, .1, .025, "#e8913a");
    m.box(.03, 0, side * .05, .08, .015, .06, "#e8913a");
  }
  if (near) ball(m, -.02, .17 + drop, 0, .2, .08, .1, body, 8);
  else m.box(-.02, .09 + drop, 0, .38, .16, .2, body);
  if (drake) m.box(.1, .1 + drop, 0, .12, .12, .18, "#7a4030");
  m.box(-.22, .17 + drop, 0, .08, .06, .12, drake ? "#2a2a2c" : body);
  m.box(-.04, .2 + drop, 0, .22, .05, .21, drake ? "#6e6a62" : "#6e5238");
  if (drake) m.box(.14, .2 + drop, 0, .1, .02, .1, "#f1ece2");
  m.box(.14, .22 + drop, 0, .09, .14, .09, drake ? "#2f6b48" : body);
  m.box(.21, .3 + drop, 0, .08, .025, .06, drake ? "#e7c64a" : "#d98a3a");
  for (const side of [-1, 1]) m.box(.18, .32 + drop, side * .046, .012, .015, .005, "#1d1a18");
  if (near) for (const side of [-1, 1]) m.box(-.08, .2 + drop, side * .101, .1, .03, .005, "#3a5ec8");
}
