// Short acts of the arm that somebody who decides alone does over whatever they are doing: a sip, a thing handed over
// or taken, a nod. The world says when each one happened; the painters draw it from the same clock, so a past moment
// shows the gesture of that moment. Looks only.
import { ASIDES, isAside, type Aside } from "./asides.ts";
import { idleTimeRate } from "./body-idle.ts";

export const GESTURES = ["drink", "give", "take", "nod"] as const;
export type GestureAct = (typeof GESTURES)[number] | Aside;
/** A gesture at a moment: how many seconds it has run, and for a thing held out, for how many it has been let go. */
export interface Gesture { act: GestureAct; t: number; other?: string | undefined; gone?: number | undefined }

interface Kept { act: GestureAct; tick: number; other?: string | undefined; taken?: number }
const kept = new Map<string, Kept>();
// How long each one lasts, and how long an arm stays out while nobody takes what it holds.
export const SIP_LASTS = 6;
const LASTS = { drink: SIP_LASTS, give: 22, take: 2.6, nod: 1.6 } as const;
const lasts = (act: GestureAct): number => isAside(act) ? ASIDES[act].lasts : LASTS[act];
/** When the two hands meet, in seconds from the moment the other one takes it; and how long the arm then needs to sink. */
export const MEET = .75;
const SINK = 1;
// Faster than this a sip is shorter than a blink between two others.
const FASTEST = 12;

export function noteMindGesture(agent: string, act: GestureAct, tick: number, other?: string): void {
  // A small move never takes the hand off what it holds out.
  const now = kept.get(agent);
  if (isAside(act) && now && !isAside(now.act) && now.taken === undefined && tick - now.tick < LASTS[now.act]) return;
  const giver = act === "take" && other ? kept.get(other) : undefined;
  if (giver?.act === "give" && giver.other === agent) giver.taken = tick;
  kept.set(agent, { act, tick, other });
}
export const clearMindGestures = (): void => kept.clear();

/** What `agent` does with a hand or the head at a render tick, or undefined. `tickSeconds` is the simulated time of a
 * tick and `playbackSeconds` the real time it takes; fast playback slows a gesture as it slows a breath. */
export function mindGesture(agent: string, renderTick: number, tickSeconds = 1, playbackSeconds = 1): Gesture | undefined {
  const found = kept.get(agent), speed = tickSeconds / playbackSeconds;
  if (!found || !(speed <= FASTEST)) return undefined;
  const seconds = (from: number): number => (renderTick - from) * tickSeconds * idleTimeRate(speed), { act, other } = found;
  const t = seconds(found.tick), gone = found.taken === undefined ? t - (LASTS.give - SINK) : seconds(found.taken) - MEET;
  if (t < 0 || t >= lasts(act) || act === "give" && gone >= SINK) return undefined;
  return { act, t, ...(other && { other }), ...(act === "give" && gone > 0 && { gone }) };
}
