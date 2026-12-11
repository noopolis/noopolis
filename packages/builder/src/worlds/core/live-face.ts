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
