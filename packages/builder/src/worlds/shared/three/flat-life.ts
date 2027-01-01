// What shows that the two at home are alive while they do something or nothing: breath in the chest, lids that get heavy
// around sleep, and what their eyes rest on. Everything follows the household clock, so the same minute looks the same.
import { Quaternion, Vector3 } from "three";
import { liveNoise, smooth } from "../../core/index.ts";
import { swing, type PlacedFixture, type Triple } from "../layout/index.ts";
import { worktop, type cooking } from "./flat-hands.ts";
import type { HandProp, PropFrame } from "./flat-fingers.ts";
import { bodyFrame, propMatrix } from "./flat-props.ts";
import type { TrafficItem } from "./scene-input.ts";

const fract = (x: number): number => x - Math.floor(x);

/** How full the chest is, 0 to 1: about sixteen breaths a minute, in step with the small breath of every resting body (body-acting.ts). */
export function breathAt(seconds: number, id: string): number {
  const seed = liveNoise(id, "body-idle");
  return .5 + .5 * swing(seconds, .25 + .05 * seed, seed, .15, .4);
}

// How far the lids are down while somebody leaves the bed, by the part of the way (bed-motion.ts `exit`, 24 seconds):
// a first try, shut again, half open, pressed together in the stretch, two slow blinks, awake on the edge of the bed.
const WAKING = [[.05, 1], [.09, .58], [.125, 1], [.18, .5], [.23, .9], [.27, .84], [.32, .4], [.36, 1], [.4, .32], [.5, .24], [.53, 1], [.57, .18], [.8, 0]] as const;
export function heavyLids(exit: number): number {
  let [at, lids]: readonly [number, number] = WAKING[0];
  for (const [next, to] of WAKING) { lids += (to - lids) * smooth(at, Math.max(next, at + 1e-6), exit); at = next; }
  return lids;
}

/** Where somebody looks who works at a counter: the tool of the moment, the tap while the hand is on it, else their hands. */
export function workSight(fixture: PlacedFixture, { act, left, right, tools }: ReturnType<typeof cooking>): Triple {
  const name = ({ cut: "knife", stir: "pan", lift: "pan", serve: "plate", soap: "pump", scrub: "dish", dry: "towel" } as Record<string, string>)[act];
  const tool = act === "rub" && right[2] < -.08 ? right : tools.find(t => t.name === name)?.at;
  return worktop(fixture).point(tool ?? [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2, (left[2] + right[2]) / 2]);
}

// The part of each thing that is read or watched, in its own frame. The controller is not looked at: the game is on the screen.
const READ: Partial<Record<HandProp, Triple>> = { book: [.03, .01, .01], phone: [0, .01, .01], laptop: [0, .12, .1], lamp: [0, .14, 0] };
export function propSight(prop: HandProp, item: TrafficItem, unit: number, floor: number, held: PropFrame): Triple | undefined {
  const at = READ[prop], frame = bodyFrame(item, unit, floor);
  if (prop === "fork") return new Vector3(0, .78, .33).applyMatrix4(frame).toArray(); // the plate, not the fork on its way
  return at && new Vector3(...at).applyMatrix4(propMatrix(held)).applyMatrix4(frame).toArray();
}

/** The middle of the screen of the flat. */
export function screenSight(fixtures: readonly PlacedFixture[]): Triple | undefined {
  const screen = fixtures.find(f => f.watch !== undefined);
  return screen && [screen.at[0]!, screen.at[1]! + .9 * screen.scale[1]!, screen.at[2]!];
}

/** The middle between the two hands of somebody who tends the bed. */
export function handsSight({ at, turn, scale, character }: TrafficItem): Triple | undefined {
  const [a, b] = character?.targets?.arms ?? [];
  if (!a || !b) return;
  const [x, y, z] = [0, 1, 2].map(i => (a.end[i]! + b.end[i]!) / 2 * scale) as Triple, [c, s] = turn;
  return [at[0]! + x * c! - z * s!, at[1]! + y, at[2]! + x * s! + z * c!];
}

/** A drawn person: the turn and place of each bone, and how the body stands in the world (heads/ `Wearer`). */
interface Drawn { readonly data: Int16Array; readonly at: ArrayLike<number>; readonly ahead: number; readonly across: number; readonly size: number }
const eyesOf = ({ data, at, ahead, across, size }: Drawn): Vector3 => {
  const v = new Vector3(0, 1.6, .08).applyQuaternion(new Quaternion().fromArray(data, 54 * 8).normalize()).add(new Vector3().fromArray(data, 54 * 8 + 4).multiplyScalar(4 / 32767)).multiplyScalar(size);
  return new Vector3(at[0]! + across * v.x + ahead * v.z, at[1]! + v.y, at[2]! - ahead * v.x + across * v.z);
};
/** From the eyes of one to the eyes of the other, in the body's own frame of the first. */
export function between(one: Drawn, other: Drawn): Vector3 {
  const d = eyesOf(other).sub(eyesOf(one));
  return new Vector3(one.across * d.x - one.ahead * d.z, d.y, one.ahead * d.x + one.across * d.z);
}

export interface Heed { /** Toward the other one, in the body's own frame. */ toward: Vector3; /** 0 to 1. */ amount: number }
/** The head follows the eyes to the other one, as far as a neck turns. */
export function turnHead(head: Quaternion, chest: Quaternion, { toward, amount }: Heed): void {
  const ahead = new Vector3(0, 0, 1).applyQuaternion(chest), front = Math.atan2(ahead.x, ahead.z), side = Math.atan2(toward.x, toward.z) - front;
  const yaw = Math.atan2(Math.sin(side), Math.cos(side)), up = Math.atan2(toward.y, Math.hypot(toward.x, toward.z));
  if (Math.abs(yaw) > 2.3) return; // behind the back
  // The eyes do the last part of the way (heads/face.ts).
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), front + Math.max(-1.05, Math.min(1.05, yaw * .86)));
  head.slerp(turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.max(-.5, Math.min(.35, up * .8)))), amount);
}

/** Whether somebody turns to the other one: while one of the two speaks and for a moment after. Hands at work get looks in between. */
export class Attention {
  private way = 0; private last: number | undefined; private spoke = -Infinity;
  /** `voices`: whether one of the two makes a sound now. */
  at(id: string, seconds: number, voices: boolean, busy: boolean): number {
    const passed = this.last === undefined ? Infinity : Math.abs(seconds - this.last);
    this.last = seconds;
    if (voices) this.spoke = seconds;
    const now = seconds >= this.spoke && seconds - this.spoke < 1.1 && !(busy && fract(seconds / 5.2 + liveNoise(id, "flat-heed")) > .56);
    this.way = passed > 1.5 ? Number(now) : Math.max(0, Math.min(1, this.way + (now ? passed : -passed) / .65));
    return smooth(0, 1, this.way);
  }
}
