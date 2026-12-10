// Dogs, cats and the animals of real European cities. Four-legged ones stand in the trot frame (legs below 0.3,
// body over x in [-0.42, 0.42], head ahead, tail behind), birds in the hop or waddle frame. A coat takes the instance
// paint. Resting (seated or asleep) folds the legs away and lays the body on the ground.
import { ball, tinted, type MeshSink } from "./look-kit.ts";

export type DogBreed = "retriever" | "shepherd" | "terrier" | "spaniel";
export const dogBreeds: readonly DogBreed[] = ["retriever", "shepherd", "terrier", "spaniel"];

const nose = "#1d1a18", eye = "#1d1a18";

interface Quad { bodyH: number; bodyW: number; headW: number; snout: number; ears: "up" | "flop"; tail: "low" | "up" | "stub"; accent?: string; leg?: string }

function quadruped(m: MeshSink, q: Quad, rest: boolean, near: boolean): void {
  const lift = rest ? -.26 : 0, top = .3 + q.bodyH + lift;
  if (!rest) for (const x of [-.3, .3]) for (const side of [-1, 1]) {
    m.box(x, 0, side * (q.bodyW / 2 - .05), .09, .33, .08, q.leg ?? tinted);
    if (near) m.box(x + .02, 0, side * (q.bodyW / 2 - .05), .1, .03, .085, q.leg ?? tinted);
  }
  else for (const side of [-1, 1]) m.box(.32, 0, side * .08, .2, .06, .07, q.leg ?? tinted);
  if (near) ball(m, 0, .3 + lift + q.bodyH / 2, 0, .42, q.bodyH / 2, q.bodyW / 2, tinted, 10);
  else m.box(0, .3 + lift, 0, .84, q.bodyH, q.bodyW, tinted);
  if (q.accent) m.box(-.04, top - .03, 0, .5, .05, q.bodyW * .9, q.accent);
  const hx = .5, hy = top - .02, hw = q.headW;
  if (near) ball(m, hx, hy + hw * .45, 0, hw * .55, hw * .5, hw * .45, tinted, 8);
  else m.box(hx, hy, 0, hw, hw * .9, hw * .85, tinted);
  m.box(hx + hw / 2 + q.snout / 2 - .02, hy, 0, q.snout, hw * .45, hw * .45, tinted);
  m.box(hx + hw / 2 + q.snout - .02, hy + hw * .3, 0, .03, .04, .05, nose);
  for (const side of [-1, 1]) {
    m.box(hx + hw / 2, hy + hw * .55, side * hw * .24, .012, .035, .03, eye);
    if (q.ears === "up") m.box(hx - .02, hy + hw * .85, side * hw * .3, .06, .1, .05, q.accent ?? tinted);
    else m.box(hx - .03, hy + hw * .15, side * hw * .46, .07, hw * .7, .03, q.accent ?? tinted);
  }
  if (q.tail === "up") m.box(-.45, top - .04, 0, .05, .3, .05, tinted);
  else if (q.tail === "low") m.box(-.52, top - .14, 0, .2, .06, .06, q.accent ?? tinted);
  else m.box(-.45, top - .06, 0, .06, .06, .06, tinted);
  if (near) m.box(hx - hw * .35, hy - .02, 0, .04, .05, hw * .9, "#c9453f");
}

const breeds: Readonly<Record<DogBreed, Quad>> = {
  retriever: { bodyH: .24, bodyW: .3, headW: .2, snout: .1, ears: "flop", tail: "low" },
  shepherd: { bodyH: .24, bodyW: .28, headW: .19, snout: .12, ears: "up", tail: "low", accent: "#2a2320" },
  terrier: { bodyH: .26, bodyW: .3, headW: .22, snout: .07, ears: "up", tail: "up" },
  spaniel: { bodyH: .24, bodyW: .3, headW: .21, snout: .08, ears: "flop", tail: "stub", accent: "#f1ece2" },
};
export const dogScale: Readonly<Record<DogBreed, number>> = { retriever: .72, shepherd: .78, terrier: .42, spaniel: .55 };

export function dog(m: MeshSink, breed: DogBreed, rest: boolean, near: boolean): void {
  quadruped(m, breeds[breed], rest, near);
}

export function cat(m: MeshSink, rest: boolean, near: boolean): void {
  quadruped(m, { bodyH: .2, bodyW: .22, headW: .2, snout: .03, ears: "up", tail: "up" }, rest, near);
  if (near) for (const side of [-1, 1]) m.box(.61, .5 + (rest ? -.26 : 0), side * .07, .2, .005, .01, "#e9e5dc");
}

export function horse(m: MeshSink, rest: boolean, near: boolean): void {
  const lift = rest ? -.26 : 0, mane = "#2a2320";
  if (!rest) for (const x of [-.32, .32]) for (const side of [-1, 1]) {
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
