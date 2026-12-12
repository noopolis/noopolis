// Fixed inputs for a recorded run. No prompts, transport or model runtime in the provider.
import { sha256Hex } from "../population/sha256.ts";
import { RUMOR_TICKS_PER_DAY, type RumorChannel, type RumorConfig } from "./config.ts";

export const RUMOR_WARNING = "Modeled behavior, not validated human behavior";

export interface RumorObservation {
  readonly tick: number;
  readonly who: string;
  readonly phase: "plant" | "eligible" | "repeating" | "stopped";
  readonly heard: readonly { from: string; channel: RumorChannel }[];
  readonly previous: readonly { from: string; tick: number }[];
  readonly distinct: number;
}

export interface RumorAction {
  readonly believe: boolean;
  /** Start one period of repeating. Plants start by design. A later hearing cannot restart it. */
  readonly repeat: boolean;
  readonly line: string;
}

export interface RumorDecision extends RumorAction {
  readonly tick: number;
  readonly who: string;
  readonly observationHash: string;
  readonly promptHash: string;
}

export interface RumorRecording {
  readonly seed: string;
  readonly configHash: string;
  readonly decisions: readonly RumorDecision[];
}

export const rumorHash = (value: unknown): string => sha256Hex(JSON.stringify(value));

export function parseRumorAction(value: unknown, phase: RumorObservation["phase"]): RumorAction {
  if (!value || typeof value !== "object") throw new Error("Missing rumor action.");
  const { believe, repeat, line } = Object.fromEntries(Object.entries(value)) as Record<string, unknown>;
  if (typeof believe !== "boolean" || typeof repeat !== "boolean" || typeof line !== "string"
    || !line.trim() || line.length > 160 || /[\r\n\u2014]/u.test(line)) throw new Error("Invalid rumor action.");
  if (phase !== "eligible" && repeat !== (phase === "plant")) throw new Error("Cannot change a fixed repeat period.");
  return { believe, repeat, line };
}

/** Index by tick, so restoring a snapshot requires no mutable playback cursor. */
export function rumorInputs(config: RumorConfig, seed: string, tape?: RumorRecording): Map<number, RumorDecision[]> {
  const ticks = new Map<number, RumorDecision[]>();
  if (config.k !== "recorded") {
    if (tape) throw new Error("Mechanical run received recorded decisions.");
    return ticks;
  }
  if (!tape || tape.seed !== seed || tape.configHash !== rumorHash(config)) throw new Error("Missing or mismatched rumor recording.");
  for (const decision of tape.decisions) {
    const t = decision.tick;
    if (!Number.isInteger(t) || t < 0 || t >= config.days * RUMOR_TICKS_PER_DAY) throw new Error("Decision outside run.");
    const group = ticks.get(t) ?? [];
    group.push(decision);
    ticks.set(t, group);
  }
  return ticks;
}

export function checkedDecisions(observations: readonly RumorObservation[], inputs: readonly RumorDecision[]): Map<string, RumorDecision> {
  if (inputs.length !== observations.length) throw new Error("Missing or extra rumor decision.");
  const out = new Map<string, RumorDecision>();
  observations.forEach((o, i) => {
    const d = inputs[i];
    if (!d || d.tick !== o.tick || d.who !== o.who || d.observationHash !== rumorHash(o) || !/^[a-f0-9]{64}$/u.test(d.promptHash)) {
      throw new Error(`Mismatched rumor decision for ${o.who} at ${o.tick}.`);
    }
    const action = parseRumorAction(d, o.phase);
    out.set(o.who, { tick: o.tick, who: o.who, observationHash: d.observationHash, promptHash: d.promptHash, ...action });
  });
  return out;
}
