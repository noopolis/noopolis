// How a face at home moves: lids, small jumps of the eyes, a look at the other one, and lips while somebody speaks.
// Everything follows the household clock, so the same minute always looks the same.
import type { Weights } from "./head.ts";

const fract = (x: number): number => x - Math.floor(x), noise = (n: number, seed: number): number => fract(Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453);
const ease = (t: number): number => t * t * (3 - 2 * t), clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
// The lips of a run of sounds: a, m, o, e, b, u, s, f, i, l (jaw, round, narrow, wide, closed, lip under the teeth).
const SOUNDS = [[.62, 0, 0, .1, 0, 0], [0, 0, 0, 0, .8, 0], [.34, .7, .3, 0, 0, 0], [.3, 0, 0, .4, 0, 0], [0, 0, 0, 0, .9, 0], [.12, .3, .95, 0, 0, 0], [.08, .15, 0, .3, 0, 0], [.1, 0, 0, 0, 0, .9], [.14, 0, 0, .55, 0, 0], [.3, 0, 0, .15, 0, 0]] as const;
const RATE = 7.5;

/** What is looked at: degrees to the left, up, and how far each eye turns in for something near. `kind`: a person, who gets a small smile. */
export interface Look { side: number; up: number; close: number; kind: boolean }
export interface FaceInput {
  seconds: number; blink: boolean; asleep: boolean; talk: number; busy: boolean;
  look: Look | undefined;
  bite?: number | undefined;
  /** How far sleep holds the lids down, 0 to 1. */
  lids?: number | undefined;
}

export class Face {
  readonly weights: Weights = {};
  readonly gaze: [side: number, up: number, close: number] = [0, 0, 0];
  private readonly seed: number;
  private lids = 0; private speech = 0; private last: number | undefined; private wide = 0; private shut = -Infinity;
  constructor(seed: number) { this.seed = seed; }

  /** Whether they look up from what they do for a moment, about once in five looks. */
  glances(seconds: number): boolean { return noise(Math.floor(seconds / 3.1 + this.seed * .37), this.seed + 3) < .2; }

  update({ seconds, blink, asleep, talk, look, busy, bite = 0, lids = 0 }: FaceInput): void {
    const passed = this.last === undefined ? Infinity : Math.abs(seconds - this.last), W = this.weights;
    this.last = seconds;
    const jump = Math.floor(seconds * (busy ? .9 : 1.5) + this.seed * 7), small = (n: number): number => (noise(jump, this.seed + n) - .5) * (busy ? 5 : 3.4);
    const x = asleep ? 0 : clamp(look?.side ?? 0, -26, 26) + small(1), y = asleep ? -6 : clamp(look?.up ?? (busy ? -9 : -1), -24, 14) + small(2) * .5;
    if (Math.hypot(x - this.gaze[0], y - this.gaze[1]) > 11) this.shut = seconds + .11; // a wide look elsewhere comes with a blink
    this.gaze[0] = x; this.gaze[1] = y; this.gaze[2] = asleep ? 0 : look?.close ?? 0;
    // Lids close in a tenth of a second and open in a fifth. A clock that jumps shows the end of the movement.
    // Sleep pulls them down, and they follow the eyes when these look down.
    const held = Math.max(lids, .3 * clamp((-y - 3) / 21, 0, 1)), goal = asleep || blink || seconds < this.shut && passed < 1 ? 1 : held, step = passed > 1 ? 1 : passed / (goal > this.lids ? .09 : .2);
    this.lids = clamp(this.lids + clamp(goal - this.lids, -step, step), 0, 1); this.speech += (clamp(talk * 1.6, 0, 1) - this.speech) * Math.min(1, passed * 9);
    const lid = this.lids, heavy = lids * (1 - lids) * 4;
    this.wide += ((look?.kind && !lids ? .22 : .05) - this.wide) * Math.min(1, passed * 2);
    // One sound glides into the next. The order comes from the seed.
    const at = seconds * RATE, i = Math.floor(at), pick = (n: number) => SOUNDS[Math.floor(noise(n, this.seed + 5) * SOUNDS.length)]!, a = pick(i), b = pick(i + 1), k = ease(at - i), s = this.speech;
    const [speechJaw, round, narrow, spread, shut, under] = a.map((v, n) => (v + (b[n]! - v) * k) * s) as [number, number, number, number, number, number];
    const jaw = Math.max(speechJaw, bite);
    const smile = asleep ? 0 : this.wide;
    Object.assign(W, { eyeBlinkLeft: lid, eyeBlinkRight: lid, lidSquint: (asleep ? 0 : .06 + .2 * smile) + .1 * lid, jawOpen: asleep ? .015 : jaw, mouthFunnel: round, mouthPucker: narrow, mouthSmileLeft: smile + spread * .5, mouthSmileRight: smile * .92 + spread * .46,
      cheekLift: .5 * smile, lipPress: shut, lowerLipIn: under, upperLipUp: .18 * jaw, lowerLipDown: .12 * jaw, browUp: asleep ? 0 : Math.max(.4 * heavy, s * .25 * noise(Math.floor(seconds * .8), this.seed + 9)) });
  }
}
