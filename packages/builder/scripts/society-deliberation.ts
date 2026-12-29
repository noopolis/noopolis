// Fast and slow thinking. Most turns a person acts straight away (System 1); when something is surprising, conflicted,
// due or stressful they first think it over in private (System 2). The gate decides which, by the person's cognitive
// style. A reflection is one model call whose thought stays private: only its stance and updates colour what follows.
import { hash, type AgentMindSpec } from "./society-bodies.ts";
import type { ActivePlan } from "./society-components.ts";
import { IN_WORLD, inWorld } from "./in-world.ts";
import { getPsychePlugin, type CognitiveStyle, type PsycheLens } from "./society-psyche.ts";
import { stripThinking } from "./society-talk-line.ts";

export type DeliberationMode = "s1" | "adaptive" | "s2";

export interface DeliberationGateInput {
  mode: DeliberationMode;
  surpriseScore: number;
  highStakes?: boolean;
  stress: number;
  hasConflict: boolean;
  hasDueProspective: boolean;
  style: CognitiveStyle;
  nowSec: number;
  lastS2Sec: number;
  seed: string;
  agentId: string;
}

/** Simulated seconds between reflections when every turn may have one. */
export const S2_COOLDOWN = 60;
/** Simulated seconds between reflections in adaptive mode. */
export const ADAPTIVE_COOLDOWN = 120;
/** Surprise that breaks through the adaptive cooldown. */
export const ACUTE_SURPRISE = 0.72;
/** Stress that makes a person stop and think. */
export const HIGH_STRESS = 0.72;

// A reflective person now and then thinks for no outside reason: about 1 quiet ten-minute window in 16.
const SOLITUDE = { bias: 0.65, calm: 0.15, window: 600, gap: 900, odds: 16 };

/** Whether this turn starts with a private reflection, what set it off (or held it back), and the surprise it took. */
export function shouldRunSystem2(input: DeliberationGateInput): { run: boolean; trigger: string; threshold: number } {
  const { style, surpriseScore } = input;
  const since = input.nowSec - input.lastS2Sec;
  if (input.mode === "s1") return { run: false, trigger: "mode:s1", threshold: 1 };
  if (input.mode === "s2") return { run: since >= S2_COOLDOWN, trigger: "mode:s2", threshold: 0 };
  const threshold = Math.max(0, Math.min(1, 0.42 - (style.reflectionBias - 0.5) * 0.24 + style.impulsivity * 0.16));
  if (surpriseScore >= ACUTE_SURPRISE) return { run: true, trigger: "surprise:acute", threshold };
  if (since < ADAPTIVE_COOLDOWN) return { run: false, trigger: "cooldown", threshold };
  if (input.highStakes || surpriseScore >= threshold) return { run: true, trigger: "surprise", threshold };
  if (input.hasConflict) return { run: true, trigger: "conflict", threshold };
  if (input.hasDueProspective) return { run: true, trigger: "prospective", threshold };
  if (input.stress >= HIGH_STRESS) return { run: true, trigger: "stress", threshold };
  const pulse = style.reflectionBias >= SOLITUDE.bias && surpriseScore < SOLITUDE.calm && since >= SOLITUDE.gap
    && hash(input.seed + "/" + input.agentId + "/solitude/" + Math.floor(input.nowSec / SOLITUDE.window)) % SOLITUDE.odds === 0;
  return pulse ? { run: true, trigger: "solitude", threshold } : { run: false, trigger: "routine", threshold };
}

export interface DeliberationOutput {
  /** What went through the person's mind; for the observer, never said aloud. */
  thought: string;
  /** How the person will carry themselves now. */
  stance?: string;
  planUpdate?: { goal?: string; steps: string[] };
  beliefUpdate?: { topic: string; belief: string };
  /** Something to do later, and what should bring it to mind. */
  prospective?: { trigger: string; note: string };
  /** What the person now believes about someone. */
  tomUpdate?: { person: string; belief: string };
  /** A way of doing things the person will keep to. */
  proceduralUpdate?: { habit: string; rule: string };
}

export type DeliberationAsk = (system: string, prompt: string) => Promise<string>;

const LEAKS = [
  /\bsystem[\s-]*(?:2|two)\b/i, /\bprediction[\s-]+errors?\b/i, /\ballosta(?:tic|sis)\b/i, /\bbdi\b/i, /\binternal family systems\b/i,
  /\bfirefighter parts?\b/i, /\bshadow archetypes?\b/i, /\bsemantic memor(?:y|ies)\b/i, /\bprospective intentions?\b/i, /\bmy belief updates?\b/i,
];

/** Whether a spoken line names the theory behind the mind instead of talking like a person. */
export const hasThoughtLeak = (spokenText: string): boolean => LEAKS.some((leak) => leak.test(spokenText));

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

const THOUGHT_CAP = 600;
const FIELD_CAP = 200;
const STEP_CAP = 100;
const MAX_STEPS = 5;

/** The line within `max` characters: up to its last whole sentence when that keeps most of it, else its last whole word. */
function clip(line: string, max: number): string {
  if (line.length <= max) return line;
  const sentences = /^.*[.!?]["'”’)]*(?=\s)/.exec(line.slice(0, max + 1))?.[0] ?? "";
  return sentences.length >= max * 0.55 ? sentences : line.slice(0, max).replace(/\s+\S*$/, "").slice(0, max - 1) + "…";
}

/** The value as one line within `max` characters that stays in the world, or "". */
function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const line = value.replace(/\s+/g, " ").trim();
  if (/<\/?[a-z][a-z0-9_:-]{1,24}/i.test(line)) return "";
  return inWorld(line) ? clip(line, max) : "";
}

/** As `clean`, for a field that goes back into the person's prompts: no theory words either. */
const field = (value: unknown, max = FIELD_CAP): string => {
  const line = clean(value, max);
  return hasThoughtLeak(line) ? "" : line;
};

/** Both named fields of an update, or nothing when either is missing. */
function pair<A extends string, B extends string>(value: unknown, a: A, b: B): Record<A | B, string> | undefined {
  if (!isObject(value)) return undefined;
  const first = field(value[a]), second = field(value[b]);
  return first && second ? { [a]: first, [b]: second } as Record<A | B, string> : undefined;
}

function planOf(value: unknown): DeliberationOutput["planUpdate"] {
  if (!isObject(value)) return undefined;
  const goal = field(value.goal);
  const steps = (Array.isArray(value.steps) ? value.steps : []).map((step) => field(step, STEP_CAP)).filter(Boolean).slice(0, MAX_STEPS);
  return goal || steps.length ? { ...(goal && { goal }), steps } : undefined;
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** Reads a reflection from the model's reply: JSON, fenced or with words around it, else plain text as the bare
 * thought. A reply with no usable thought is null; an update that is incomplete or out of the world is left out. */
export function parseDeliberationReply(raw: string): DeliberationOutput | null {
  const text = stripThinking(raw).replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  const whole = readJson(text);
  const parsed = isObject(whole) ? whole : start >= 0 && end > start ? readJson(text.slice(start, end + 1)) : undefined;
  if (!isObject(parsed)) {
    // A reply cut off mid-JSON still holds its thought; its brackets are never taken for one.
    const cut = /"thought"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(text)?.[1];
    const thought = clean(cut ? readJson(cut) : /^[[{]|"\w+"\s*:/.test(text) ? "" : text, THOUGHT_CAP);
    return thought ? { thought } : null;
  }
  const thought = clean(parsed.thought, THOUGHT_CAP);
  if (!thought) return null;
  const stance = field(parsed.stance);
  const planUpdate = planOf(parsed.planUpdate);
  const beliefUpdate = pair(parsed.beliefUpdate, "topic", "belief");
  const prospective = pair(parsed.prospective, "trigger", "note");
  const tomUpdate = pair(parsed.tomUpdate, "person", "belief");
  const proceduralUpdate = pair(parsed.proceduralUpdate, "habit", "rule");
  return {
    thought,
    ...(stance && { stance }),
    ...(planUpdate && { planUpdate }),
    ...(beliefUpdate && { beliefUpdate }),
    ...(prospective && { prospective }),
    ...(tomUpdate && { tomUpdate }),
    ...(proceduralUpdate && { proceduralUpdate }),
  };
}

export interface DeliberationInput {
  spec: AgentMindSpec;
  lens: PsycheLens;
  style: CognitiveStyle;
  /** Where the person is, when, and what is going on. */
  situation: string;
  /** What was said lately, oldest first. */
  recentHeard: readonly string[];
  memories: readonly string[];
  surpriseReasons: readonly string[];
  activePlan?: ActivePlan;
}

const REPLY = "Return ONLY JSON: {\"thought\": string, \"stance\": string, \"planUpdate\": {\"goal\": string, \"steps\": [string]}, "
  + "\"beliefUpdate\": {\"topic\": string, \"belief\": string}, \"prospective\": {\"trigger\": string, \"note\": string}, "
  + "\"tomUpdate\": {\"person\": string, \"belief\": string}, \"proceduralUpdate\": {\"habit\": string, \"rule\": string}}. "
  + "thought: 1-2 short, complete first-person sentences in your own voice. stance: one concrete physical or spoken move right now (check a shelf, step back, walk to a room, ask, or stay quiet), under 20 words — never a line to quote verbatim. "
  + "planUpdate: only if your plan really changes. beliefUpdate: only if you learned something. prospective: something to do later and the time, place or person that should remind you. "
  + "tomUpdate: what you now think someone present wants, knows or feels. proceduralUpdate: a habit worth keeping from now on. "
  + "Always give thought and stance; leave out every other key that does not apply, which is most of them most of the time.";

/** The first line of the profile's voice that says something; a heading only when there is nothing else. */
const voiceCue = (soul = ""): string => {
  const lines = soul.split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.find((line) => !line.startsWith("#")) ?? lines[0]?.replace(/^#+\s*/, "") ?? "";
};

/** The same for every reflection of one person, so prompt caches stay warm. */
function reflectionSystem(spec: AgentMindSpec, lens: PsycheLens, style: CognitiveStyle): string {
  const child = spec.age !== undefined && spec.age < 13, voice = voiceCue(spec.soul);
  return [
    "You are " + spec.name + (spec.role ? ", " + spec.role : "") + (spec.age !== undefined ? ", " + spec.age + " years old" : "") + ". This is a private moment of thought; nobody hears it.",
    spec.story ? "Your life: " + spec.story : "",
    spec.duties ? "Your duties: " + spec.duties : "",
    voice ? "Inner voice: " + voice : "",
    getPsychePlugin(lens).deliberateInstruction(spec, style),
    (child ? "Think as a child your age does: simple words, one worry or wish at a time." : "Think in plain everyday words.")
      + " Keep to ordinary life and to what you actually know; small matters deserve small thoughts, and doing nothing is a fair choice. No drama, no psychology terms.",
    IN_WORLD,
    REPLY,
  ].filter(Boolean).join("\n");
}

const bullets = (title: string, items: readonly string[]): string => (items.length ? title + "\n- " + items.join("\n- ") : "");

/** Has the person think the moment over in one model call. Null when the reply holds no usable thought; a failed call
 * rejects, for the caller to go on without a reflection. */
export async function runSystem2Deliberation(input: DeliberationInput, ask: DeliberationAsk): Promise<DeliberationOutput | null> {
  const plan = input.activePlan;
  const prompt = [
    "Now: " + input.situation,
    bullets("Not what you expected:", input.surpriseReasons.slice(0, 4)),
    bullets("Said lately:", input.recentHeard.slice(-8)),
    bullets("What you remember:", input.memories.slice(0, 6)),
    plan ? "Your plan: " + plan.goal + (plan.steps.length ? " (" + plan.steps.join("; ") + ")" : "") : "",
  ].filter(Boolean).join("\n\n");
  return parseDeliberationReply(await ask(reflectionSystem(input.spec, input.lens, input.style), prompt));
}
