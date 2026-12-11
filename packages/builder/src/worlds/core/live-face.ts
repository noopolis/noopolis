// The expression a person's face shows up close, from what the session already publishes: their sentiment and
// whether a line of theirs is up on screen. Talking opens and closes the mouth in a seeded syllable rhythm over the
// mood's own face. Looks only: nothing here feeds back into the session.
import type { AgentSentiment } from "./live-sentiment.ts";

export type FaceExpression = "neutral" | "smiling" | "worried" | "talking";
export const faceExpressions: readonly FaceExpression[] = ["neutral", "smiling", "worried", "talking"];

const glad: ReadonlySet<AgentSentiment> = new Set(["happy", "love", "excited"]);
const low: ReadonlySet<AgentSentiment> = new Set(["sad", "annoyed", "doubtful", "lonely", "tired", "hungry"]);

/** The face a mood shows while the person is quiet. */
export const moodFace = (sentiment: AgentSentiment | undefined): FaceExpression =>
  sentiment && glad.has(sentiment) ? "smiling" : sentiment && low.has(sentiment) ? "worried" : "neutral";

const seedOf = (id: string): number => {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 1000;
  return h / 1000 * Math.PI * 2;
};

/** Whether a speaker's mouth is open at a wall-clock time (ms): two beats a little out of step, about four syllables a second. */
export function mouthOpen(id: string, ms: number): boolean {
  const s = ms / 1000, seed = seedOf(id);
  return Math.sin(s * 2 * Math.PI * 3.1 + seed) + .6 * Math.sin(s * 2 * Math.PI * 4.7 + seed * 1.7) > .15;
}

/** The face a person shows now: mid-word while their line is up, else their mood's. */
export const faceNow = (id: string, sentiment: AgentSentiment | undefined, talking: boolean, ms: number): FaceExpression =>
  talking && mouthOpen(id, ms) ? "talking" : moodFace(sentiment);

export interface SpeechPose { attention: number; gesture: number; nod: number; jaw: number }
const ease = (n: number): number => {
  const u = Math.max(0, Math.min(1, n));
  return u * u * (3 - 2 * u);
};

/** Separate the line, phrase and syllable clocks. All three settle before the bubble fades. */
export function speechAt(line: { agent: string; text: string; since: number; until: number }, now: number): SpeechPose {
  const t = (now - line.since) * .001, left = (line.until - now) * .001, seed = seedOf(line.agent);
  const attention = ease(t / .68) * ease(left / .76);
  const phrase = t / (1.95 + .19 * Math.cos(seed)), u = phrase - Math.floor(phrase);
  const gesture = attention * ease(u / .32) * ease((1 - u) / .4);
  const nod = attention * Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI) ** 2;
  const progress = Math.max(0, Math.min(1, t / Math.max(.001, t + left)));
  const cursor = progress * line.text.length, index = Math.floor(cursor);
  const pause = /[,.!?:;]/.test(line.text[index] ?? "") ? Math.sin(Math.PI * (cursor - index)) ** 2 : 0;
  const articulation = .5 - .5 * Math.cos(2 * Math.PI * (3.4 * t + .13 * Math.sin(4 * t + seed)));
  const jaw = ease(t / .14) * ease(left / .2) * articulation * (.76 + .24 * Math.sin(6 * t + seed))
    * (1 - .88 * pause);
  return { attention, gesture, nod, jaw };
}
