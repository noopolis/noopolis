// The bodies that need no model: mechanical rules (fixed or seeded) and a small habit model.
export type MindBody = "mechanical" | "custom" | "llm";
export type MindRules = "deterministic" | "stochastic";

export interface AgentMindSpec {
  id: string;
  name: string;
  body: MindBody;
  rules: MindRules;
  voice: boolean;
}

export interface BodyAction {
  text: string;
  reason: string;
}

const ROUTINE: readonly BodyAction[] = [
  { text: "walks to the market", reason: "it is market time" },
  { text: "opens the shop", reason: "the shop opens now" },
  { text: "takes a coffee break", reason: "a break is due" },
  { text: "heads home", reason: "the work day is over" },
];

const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

const routineStep = (spec: AgentMindSpec, beat: number): number => Math.floor(beat / 2) + (hash(spec.id) % ROUTINE.length);

/** A fixed routine, or a seeded draw that replays the same for the same seed. */
export function mechanicalAction(spec: AgentMindSpec, beat: number, seed: string): BodyAction {
  if (spec.rules === "deterministic") return ROUTINE[routineStep(spec, beat) % ROUTINE.length] ?? ROUTINE[0]!;
  const draw = hash(seed + "/" + spec.id + "/" + Math.floor(beat / 2)) % ROUTINE.length;
  return ROUTINE[draw] ?? ROUTINE[0]!;
}

// Three inputs (time of day as a circle, energy) to one score per routine action.
const WEIGHTS: readonly (readonly [number, number, number, number])[] = [
  [1.2, 0.2, 0.8, 0.1],
  [0.3, 1.1, 0.6, 0.2],
  [-0.4, 0.1, -1.2, 0.3],
  [-1.0, -0.6, -0.5, 0.2],
];

/** A small habit model: a fixed linear policy with a softmax, no reasoning. */
export function habitAction(spec: AgentMindSpec, beat: number): BodyAction {
  const phase = ((beat + (hash(spec.id) % 8)) / 8) * Math.PI * 2;
  const energy = 1 - (beat % 6) / 6;
  const scores = WEIGHTS.map(([a, b, c, bias]) => a * Math.sin(phase) + b * Math.cos(phase) + c * energy + bias);
  const top = Math.max(...scores);
  const exps = scores.map((score) => Math.exp(score - top));
  const total = exps.reduce((sum, value) => sum + value, 0);
  const best = scores.indexOf(top);
  const action = ROUTINE[best] ?? ROUTINE[0]!;
  return { text: action.text, reason: "the habit model scores it " + Math.round((exps[best]! / total) * 100) + "%" };
}
