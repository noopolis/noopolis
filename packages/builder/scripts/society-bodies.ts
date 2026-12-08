// The bodies that need no model: mechanical rules (fixed or seeded) and a small habit model. Every body, the LLM
// agent too, acts through the same few actions: go to a place, wait where it is, or talk to someone. Fixed rules are
// the world's own routine, so that body only reports it; every other body's go moves its walker.
export type MindBody = "mechanical" | "custom" | "llm";
export type MindRules = "deterministic" | "stochastic";
export type PlaceKind = "home" | "shop" | "park" | "work";

export interface MindPlace { id: string; name: string; kind: PlaceKind }

export interface AgentMindSpec {
  id: string;
  name: string;
  body: MindBody;
  rules: MindRules;
  voice: boolean;
  home: string;
}

export interface Whereabouts { place?: string; to?: string; moving: boolean }

/** What a body sees of the live world: the clock, the places and where each agent is. */
export interface WorldView {
  time: string;
  minute: number;
  places: readonly MindPlace[];
  where(agentId: string): Whereabouts;
}

export type BodyAction =
  | { kind: "go"; to: string; text: string; reason: string }
  | { kind: "wait"; text: string; reason: string }
  | { kind: "talk"; with: string; text: string; reason: string };

const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

export const placeName = (view: WorldView, id: string | undefined): string =>
  view.places.find((place) => place.id === id)?.name ?? id ?? "somewhere";

const pick = (view: WorldView, kind: PlaceKind, key: string): MindPlace | undefined => {
  const choices = view.places.filter((place) => place.kind === kind);
  return choices[hash(key) % Math.max(1, choices.length)];
};

/** Going where one already is, or setting off while on the way, is waiting. */
export function goOrWait(spec: AgentMindSpec, view: WorldView, to: string | undefined, reason: string): BodyAction {
  const here = view.where(spec.id);
  if (here.moving) return { kind: "wait", text: "keeps walking to " + placeName(view, here.to), reason };
  if (!to || here.place === to) return { kind: "wait", text: "stays at " + placeName(view, here.place), reason };
  return { kind: "go", to, text: "walks to " + placeName(view, to), reason };
}

// A day in four steps: stay, run an errand, stay, go home.
const routine = (spec: AgentMindSpec, view: WorldView, step: number): string | undefined =>
  [undefined, pick(view, "shop", spec.id)?.id, undefined, spec.home][step % 4];

/** The world's fixed routine, as it walks the agent, or a seeded draw that replays the same for the same seed. */
export function mechanicalAction(spec: AgentMindSpec, view: WorldView, beat: number, seed: string): BodyAction {
  const turn = Math.floor(beat / 4);
  if (spec.rules === "deterministic") return goOrWait(spec, view, undefined, "the routine says so");
  return goOrWait(spec, view, routine(spec, view, hash(seed + "/" + spec.id + "/" + turn) % 4), "the seeded rules drew it");
}

// Inputs: the hour as a circle, and the time spent where it is. One score per choice: stay, errand, park, home.
const WEIGHTS: readonly (readonly [number, number, number, number])[] = [
  [0.2, 0.9, -0.6, 0.4],
  [1.1, -0.2, 0.5, 0.1],
  [0.4, -0.8, 0.3, -0.2],
  [-1.2, 0.3, 0.7, 0.0],
];

/** A small habit model: a fixed linear policy with a softmax over the clock. No reasoning. */
export function habitAction(spec: AgentMindSpec, view: WorldView, beat: number): BodyAction {
  const phase = (view.minute / 1440) * Math.PI * 2;
  const settled = Math.min(1, (beat % 8) / 8);
  const scores = WEIGHTS.map(([a, b, c, bias]) => a * Math.sin(phase) + b * Math.cos(phase) + c * settled + bias);
  const top = Math.max(...scores);
  const total = scores.reduce((sum, score) => sum + Math.exp(score - top), 0);
  const best = scores.indexOf(top);
  const target = [undefined, pick(view, "shop", spec.id)?.id, pick(view, "park", spec.id)?.id, spec.home][best];
  return goOrWait(spec, view, target, "the habit model scores it " + Math.round((1 / total) * 100) + "%");
}
