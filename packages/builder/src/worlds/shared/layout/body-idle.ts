// What an idle body look does while it stays put, as Molty's creatures do (idle-signals.ts): each body blends a few
// small signals into its pose (body-idle-pose.ts), and now and then plays a habit. People breathe, shift their weight,
// look around, blink and lift a hand to the face; dogs pant, wag, sniff, scratch and lie down; cats swish their tails,
// groom a paw, lick a flank and curl up; horses graze; birds peck; machines tick their servos and pulse their lights.
// A pure function of the observed clock and the body's id: the same time always gives the same pose, so a replay or a
// seek shows what was shown. Looks only.
import type { BodyLookId } from "@noopolis/model";
import { liveNoise } from "../../core/index.ts";
import { beat, envelope, habit, hold, pulse, swing, wander, type Habit } from "./idle-signals.ts";
import { idleChannels as c } from "./body-idle-pose.ts";

export type IdleKind = "person" | "dog" | "cat" | "horse" | "bird" | "machine";
export type IdlePosture = "standing" | "seated" | "sleeping";

const kinds: Partial<Record<BodyLookId, IdleKind>> = { person: "person", dog: "dog", cat: "cat", horse: "horse", pigeon: "bird", gull: "bird", duck: "bird" };
/** How a look lives while idle. */
export const idleKindOf = (look: BodyLookId): IdleKind => kinds[look] ?? "machine";

// One tick of the observed clock in idle seconds when the frame does not say (robot-body-motion.ts paces its breath so).
export const idleTickSeconds = .65;

/** How many idle seconds pass in one second of simulated time at a playback speed: all of it at real time and below,
 * then gently less, as the weather does (live-speed.ts), so a body at 60x breathes quickly but never flickers. */
export const idleTimeRate = (speed: number): number => speed <= 1 ? 1 : Math.min(4, 1 + Math.log2(speed) * .5) / speed;

/** The idle clock in seconds at a render tick: the simulated seconds it stands for (`tickSeconds` a tick), slowed by the
 * playback speed (`playbackSeconds` of real time a tick). A pure function of the tick and the speed. */
export function idleSeconds(renderTick: number, tickSeconds?: number, playbackSeconds?: number): number {
  if (!tickSeconds || !playbackSeconds || !(tickSeconds > 0) || !(playbackSeconds > 0)) return renderTick * idleTickSeconds;
  return renderTick * tickSeconds * idleTimeRate(tickSeconds / playbackSeconds);
}

const habitsOf = <K extends string>(list: Readonly<Record<K, Habit>>): { names: K[]; habits: Habit[] } =>
  ({ names: Object.keys(list) as K[], habits: Object.values(list) });
const personHabits = habitsOf({ sip: { weight: 3, lasts: 3.4 }, look: { weight: 2, lasts: 4.5 }, glance: { weight: 1, lasts: 2.6 }, stretch: { weight: 1, lasts: 3.6 } });
const calmHabits = habitsOf({ sip: { weight: 3, lasts: 3.4 }, look: { weight: 2, lasts: 4.5 }, glance: { weight: 1, lasts: 2.6 } });
const seatedHabits = habitsOf({ sip: { weight: 4, lasts: 3.4 }, look: { weight: 2, lasts: 5 }, glance: { weight: 1, lasts: 2.6 } });
const isAccidentRole = (id: string): boolean => id.startsWith("driver/") || id.startsWith("response/");
const dogHabits = habitsOf({ sniff: { weight: 3, lasts: 4.5 }, scratch: { weight: 2, lasts: 3.2 }, glance: { weight: 1, lasts: 2.4 } });
const catHabits = habitsOf({ groom: { weight: 3, lasts: 6.5 }, lick: { weight: 2, lasts: 5 }, glance: { weight: 1, lasts: 2.4 } });
// A long rest (a dog lying down, a cat curled up) keeps a slower clock of its own and holds off the short habits.
const restEvery = [40, 95] as const, dogRest: readonly Habit[] = [{ weight: 1, lasts: 24 }], catRest: readonly Habit[] = [{ weight: 1, lasts: 32 }];
const horseHabits = habitsOf({ graze: { weight: 3, lasts: 9 }, glance: { weight: 1, lasts: 3 } });

/** A person's signals: breath, a gaze that holds and returns, weight shifts and habits (a hand to the face, a look down
 * at the phone, a glance back, a stretch). Seated, no weight shift or stretch; asleep, only a slow deep breath. */
function personIdle(t: number, seed: number, posture: IdlePosture, moving: boolean, calm: boolean, out: number[]): void {
  if (posture === "sleeping") {
    out[c.breath] = swing(t, .2, seed, .1, .42);
    out[c.asleep] = 1;
    return;
  }
  out[c.breath] = swing(t, .27 + .05 * seed, seed, .15, .4) * .9;
  const gaze = hold(t - .18, [2.2, 6.5], .45, seed + 1, .4) * .75 + .12 * wander(t, .11, seed + 2);
  out[c.yaw] = moving ? gaze * .45 : gaze;
  out[c.pitch] = .18 * wander(t, .06, seed + 3) + (posture === "seated" ? .12 : 0);
  if (moving) return;
  if (posture === "standing") out[c.shift] = hold(t, [5, 14], 1.6, seed + 4, .2) * .9;
  const { names, habits } = posture === "seated" ? seatedHabits : calm ? calmHabits : personHabits, now = habit(t, [12, 34], habits, seed + 5);
  if (!now) return;
  const on = envelope(now.phase, .25), name = names[now.index];
  if (name === "sip") {
    out[c.sip] = (seed < .5 ? -1 : 1) * on * .95;
    out[c.pitch] = (out[c.pitch] ?? 0) + .25 * on;
    out[c.yaw] = (out[c.yaw] ?? 0) * (1 - on);
  } else if (name === "look") {
    out[c.pitch] = (out[c.pitch] ?? 0) * (1 - on) + .85 * on;
    out[c.yaw] = (out[c.yaw] ?? 0) * (1 - on) + .1 * on;
  } else if (name === "glance") out[c.yaw] = (out[c.yaw] ?? 0) * (1 - on) + (seed < .5 ? 1 : -1) * on;
  else if (name === "stretch") {
    out[c.stretch] = envelope(now.phase, .35);
    out[c.pitch] = (out[c.pitch] ?? 0) * (1 - on) - .5 * on;
  }
}

// Eases each named channel toward its value by `amount`.
function settle(out: number[], amount: number, to: Readonly<Record<number, number>>): void {
  for (const [channel, value] of Object.entries(to)) out[+channel] = (out[+channel] ?? 0) * (1 - amount) + value * amount;
}

/** A dog's signals: a pant, a wag in bouts, a gaze, and habits: sniffing the ground, scratching with a hind leg,
 * lying down a while, a glance. */
function dogIdle(t: number, seed: number, posture: IdlePosture, moving: boolean, out: number[]): void {
  const resting = posture !== "standing";
  const happy = .3 + .5 * Math.max(0, wander(t, .05, seed + 1));
  out[c.breath] = resting ? swing(t, .3, seed, .15, .42) : .55 * beat(t, 2.6, seed) + .35 * swing(t, .35, seed);
  out[c.tail] = resting ? .25 * pulse(t, [3, 9], .9, seed + 2) * beat(t, 3.5) : happy * beat(t, 2.2 + .6 * seed, seed);
  out[c.yaw] = (resting ? .4 : .7) * hold(t, [1.8, 5.5], .35, seed + 3, .35);
  out[c.pitch] = resting ? 0 : .1 * wander(t, .1, seed + 4);
  if (posture === "sleeping") { out[c.yaw] = 0; return; }
  if (moving || resting) return;
  out[c.shift] = .5 * hold(t, [4, 10], 1.2, seed + 5, .4);
  const now = habit(t, [8, 22], dogHabits.habits, seed + 6);
  if (now) {
    const name = dogHabits.names[now.index], on = envelope(now.phase, .15);
    if (name === "sniff") {
      out[c.pitch] = (out[c.pitch] ?? 0) * (1 - on) + .95 * on;
      out[c.yaw] = (out[c.yaw] ?? 0) * (1 - on) + .35 * on * wander(t, 1.6, seed + 7);
      out[c.tail] = (out[c.tail] ?? 0) * (1 - .5 * on);
    } else if (name === "scratch") {
      out[c.scratch] = on * (.65 + .35 * beat(t, 5.5));
      out[c.yaw] = (out[c.yaw] ?? 0) * (1 - on) + .55 * on;
      out[c.pitch] = (out[c.pitch] ?? 0) * (1 - on) + .3 * on;
      out[c.tail] = (out[c.tail] ?? 0) * (1 - on);
    } else if (name === "glance") out[c.yaw] = (out[c.yaw] ?? 0) * (1 - on) + (seed < .5 ? 1 : -1) * on;
  }
  // Lying down a while overrides the short habits, easing over them so nothing jumps where it starts or ends.
  const rest = habit(t, restEvery, dogRest, seed + 8);
  if (!rest) return;
  const down = envelope(rest.phase, .07);
  settle(out, down, { [c.lie]: 1, [c.breath]: swing(t, .3, seed), [c.pitch]: (out[c.pitch] ?? 0) * .3 + .25, [c.tail]: (out[c.tail] ?? 0) * .2,
    [c.shift]: 0, [c.scratch]: 0, [c.yaw]: out[c.yaw] ?? 0 });
}

/** A cat's signals: a slow breath, a swishing tail with twitches at its tip, a gaze that holds long, and habits:
 * grooming a raised paw, licking a flank, curling up to sleep, a glance. */
function catIdle(t: number, seed: number, posture: IdlePosture, moving: boolean, out: number[]): void {
  const resting = posture !== "standing";
  out[c.breath] = swing(t, resting ? .28 : .4, seed, .15, .42) * (resting ? .9 : .6);
  out[c.tail] = (resting ? .25 : .55) * swing(t, .3, seed + 1, .3) + .3 * pulse(t, [2.5, 7], .5, seed + 2, .3);
  out[c.yaw] = (resting ? .3 : .6) * hold(t, [3, 9], .5, seed + 3, .45);
  if (posture === "sleeping") { out[c.yaw] = 0; out[c.tail] = (out[c.tail] ?? 0) * .4; return; }
  if (moving || resting) return;
  const now = habit(t, [10, 28], catHabits.habits, seed + 4);
  if (now) {
    const name = catHabits.names[now.index], on = envelope(now.phase, .15), lick = .5 + .5 * beat(t, 3.2);
    if (name === "groom") {
      out[c.paw] = on;
      out[c.pitch] = .55 * on + .18 * on * lick;
      out[c.yaw] = (out[c.yaw] ?? 0) * (1 - on) + .3 * on;
    } else if (name === "lick") {
      out[c.pitch] = .85 * on + .12 * on * lick;
      out[c.yaw] = (out[c.yaw] ?? 0) * (1 - on) + (seed < .5 ? 1 : -1) * .9 * on;
    } else if (name === "glance") out[c.yaw] = (out[c.yaw] ?? 0) * (1 - on) + (seed < .5 ? 1 : -1) * on;
  }
  // Curling up to sleep overrides the short habits, easing over them.
  const rest = habit(t, restEvery, catRest, seed + 8);
  if (!rest) return;
  const down = envelope(rest.phase, .06);
  settle(out, down, { [c.lie]: 1, [c.pitch]: .45, [c.yaw]: .5, [c.tail]: (out[c.tail] ?? 0) * .3, [c.breath]: .9 * swing(t, .26, seed), [c.paw]: 0 });
}

function horseIdle(t: number, seed: number, moving: boolean, out: number[]): void {
  out[c.breath] = swing(t, .2, seed, .15, .42);
  out[c.tail] = .6 * swing(t, .4, seed + 1, .4) * Math.max(0, wander(t, .08, seed + 2));
  out[c.yaw] = .4 * hold(t, [3, 9], .8, seed + 3, .5);
  if (moving) return;
  out[c.shift] = .6 * hold(t, [6, 15], 1.5, seed + 4, .3);
  const now = habit(t, [10, 26], horseHabits.habits, seed + 5);
  if (!now) return;
  const on = envelope(now.phase, .15);
  if (horseHabits.names[now.index] === "graze") out[c.pitch] = on * (.95 + .05 * beat(t, 1.2));
  else out[c.yaw] = (out[c.yaw] ?? 0) * (1 - on) + (seed < .5 ? 1 : -1) * on;
}

function birdIdle(t: number, seed: number, moving: boolean, out: number[]): void {
  // A bird's head jumps from one place to the next instead of sweeping.
  out[c.yaw] = Math.round(hold(t, [.6, 1.8], .08, seed, .3) * 3) / 3;
  out[c.pitch] = moving ? 0 : pulse(t, [1.4, 4.5], .35, seed + 1, .5);
}

function machineIdle(t: number, seed: number, posture: IdlePosture, out: number[]): void {
  // Servos step between set angles; the status light breathes, and blinks now and then.
  out[c.yaw] = Math.round(hold(t, [2, 6], .15, seed, .4) * 4) / 4;
  out[c.breath] = .3 * beat(t, 1.1, seed);
  const slow = posture === "sleeping" ? .2 : .5;
  out[c.light] = Math.max(-1, Math.min(1, .2 + .5 * swing(t, slow, seed + 1) - 1.4 * pulse(t, [1.6, 4.5], .22, seed + 2, .35)));
}

/** The nine idle channels (body-idle-pose.ts) of a body look at `t` idle seconds (idleSeconds): zero when nothing
 * moves. `moving` keeps to what a walking body also does (breath, a glance, a wag); `calm` omits stretching. */
export function bodyIdle(look: BodyLookId, id: string, posture: IdlePosture, t: number, moving = false, calm = false): number[] {
  const out = [0, 0, 0, 0, 0, 0, 0, 0, 0], kind = idleKindOf(look), seed = liveNoise(id, "body-idle");
  if (!Number.isFinite(t)) return out;
  if (kind === "person") personIdle(t, seed, posture, moving, calm || isAccidentRole(id), out);
  else if (kind === "dog") dogIdle(t, seed, posture, moving, out);
  else if (kind === "cat") catIdle(t, seed, posture, moving, out);
  else if (kind === "horse") horseIdle(t, seed, moving, out);
  else if (kind === "bird") birdIdle(t, seed, moving, out);
  else machineIdle(t, seed, posture, out);
  return out.map((v) => Math.max(-1, Math.min(1, v)));
}

/** Whether a person's eyes are shut at `t` idle seconds: a short blink at uneven gaps, now and then two. */
export function blinking(id: string, t: number): boolean {
  return pulse(t, [2.4, 6.2], .2, liveNoise(id, "body-blink"), .18) > .5;
}
