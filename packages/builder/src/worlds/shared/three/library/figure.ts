// A person of the simulation as the library draws them: where they stand, which way they face and which frames of which
// motion they show. The way walked sets the walk, so feet stay where they are put; a change of motion runs over a third
// of a second. Nothing here moves anybody.
import { pedalAngle } from "./pedals.ts";
import type { Act, Carry, Choice, Figure, Ride } from "./frame.ts";
import type { Clip, Held, LibraryPerson, Range } from "./pack.ts";

/** What a motion shows now: two frames and the way between them, what is held, and how much of it is on a seat (1), not on their feet (0). */
export interface Shown { a: number; b: number; mix: number; hand: Held | undefined; back: Held | undefined; sits?: number }

const phoneIn = .22;
const rides: ReadonlySet<string> = new Set<Ride>(["ride", "ridelow", "upright", "uprightlow", "ridebox", "scooter"]);
export const onRide = (act: Act): boolean => rides.has(act);

const seated: ReadonlySet<Act> = new Set<Act>(["sit", "lean", "clap", "raise"]);
/** How much of a seat is in an act; `up`: how far somebody is on the way to their feet. */
export const sitsIn = (act: Act, up: number): number => act === "rise" ? 1 - up * up * (3 - 2 * up) : seated.has(act) ? 1 : 0;
/** The same for two motions of which one runs into the other. */
export const sitting = (now: Shown, before: Shown, left: number): number => (now.sits ?? 0) * (1 - left) + (before.sits ?? 0) * left;
/** The corners of a far body: those of the seat for who sits, where they have them. They only fit the bent legs, so whoever begins to rise has the standing ones. */
export const sizeOf = ({ levels, seats, far }: LibraryPerson, level: 0 | 1 | 2 | 3 | 4, sits: number): Range => level === 4 ? far![sits > .9 ? 1 : 0] : (sits > .9 && seats || levels)[level];

/** The motion of an act for what somebody carries: a bag stays in the hand whatever they do. */
export function clipName(act: Act, carry: Carry, offset: number): string {
  if (act === "sit" || act === "type" || onRide(act)) return act;
  if (carry !== "none" && carry !== "back") return carry + (act === "walk" ? "walk" : "stand");
  if (act !== "stand") return act;
  const roll = offset / 40;
  return roll < phoneIn ? "phone" : roll < .62 ? "stand" : "stand2";
}

export function clipOf(choice: Choice, act: Act): Clip {
  const clips = choice.person.clips;
  return clips[clipName(act, choice.carry, choice.offset)] ?? clips[act] ?? clips[act === "type" ? "sit" : "stand"]!;
}

/** The frames of a motion at a time (seconds) or, walking, at a way (metres). */
export function showClip(clip: Clip, choice: Choice, seconds: number, metres: number, out: Shown, phase?: number): Shown {
  const [first, frames, step, walk, things] = clip;
  const at = phase === undefined ? (walk ? metres / walk : seconds + choice.offset) / step : frames * phase / (2 * Math.PI);
  const whole = Math.floor(at), frame = ((whole % frames) + frames) % frames;
  out.a = first + frame; out.b = first + (frame + 1) % frames; out.mix = at - whole;
  out.hand = things.hand;
  out.back = choice.carry === "back" ? things.back : undefined;
  return out;
}

const hold = (out: Shown, frame: number): void => { out.a = out.b = frame; out.mix = 0; };
/** Between the lap and the clap the hands would go through each other. So this change leads over the poses of `keys`, from
 *  the lap on, in which they are apart, each joined to the next as any two motions are. `gone`: how much of the change is
 *  over (0 to 1). Says how much of `before` is left. */
export function parted([first, count]: Clip, toClap: boolean, gone: number, now: Shown, before: Shown): number {
  const at = Math.min(1, Math.max(0, gone)) * (count + 1), piece = Math.min(count, Math.floor(at)), way = at - piece, key = (n: number): number => first + (toClap ? n : count - 1 - n);
  if (piece > 0) hold(before, key(piece - 1));
  if (piece < count) hold(now, key(piece));
  return piece === 0 ? 1 - way ** SOFT : piece === count ? (1 - way) ** SOFT : 1 - way;
}
/** How softly that way begins and ends. */
const SOFT = 1.3;

const CHANGE = .35;
interface Held2 { clip: Clip; since: number; seen: number; now: Shown; before: Shown; changing: boolean; /** The change to the clap (true) or from it to the lap leads over the parted hands. */ claps?: boolean | undefined }
const nothing = (): Shown => ({ a: 0, b: 0, mix: 0, hand: undefined, back: undefined });

/** Remembers the motion of everybody near enough to see a change of it. */
export class Motions {
  private readonly held = new Map<string, Held2>();
  private swept = 0;

  /** What a figure shows at `seconds`, the frames they come from and how much of those is left (0 to 1). */
  show(figure: Figure, choice: Choice, seconds: number, clock: number): { now: Shown; before: Shown; left: number } {
    const clip = clipOf(choice, figure.act), metres = figure.stride / (figure.unit * choice.size);
    let h = this.held.get(figure.id);
    if (!h || clock - h.seen > 1) this.held.set(figure.id, h = { clip, since: -9, seen: clock, now: nothing(), before: nothing(), changing: false });
    else if (h.clip !== clip) {
      const old = h.before, { sit, clap, part } = choice.person.clips; h.before = h.now; h.now = old;
      h.claps = !part ? undefined : h.clip === sit && clip === clap ? true : h.clip === clap && clip === sit ? false : undefined;
      h.clip = clip; h.since = clock; h.changing = true;
    }
    h.seen = clock;
    showClip(clip, choice, seconds, metres, h.now, pedalAngle(figure));
    h.now.sits = sitsIn(figure.act, Math.min(1, metres));
    const left = h.changing ? 1 - (clock - h.since) / CHANGE : 0;
    if (left <= 0) h.changing = false;
    if (h.changing && h.claps !== undefined) return { now: h.now, before: h.before, left: parted(choice.person.clips["part"]!, h.claps, 1 - left, h.now, h.before) };
    return { now: h.now, before: h.changing ? h.before : h.now, left: Math.max(0, left) ** 2 * (3 - 2 * Math.max(0, left)) };
  }

  /** Forgets who has not been seen for a while. */
  sweep(clock: number): void {
    if (clock - this.swept < 5) return;
    this.swept = clock;
    for (const [id, h] of this.held) if (clock - h.seen > 2) this.held.delete(id);
  }
}
