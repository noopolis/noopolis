import { hash } from "./society-bodies.ts";

export interface SurpriseObservation {
  place?: string;
  room?: string;
  peers?: readonly string[];
  recentCompanions?: readonly string[];
  passing?: readonly string[];
  /** Visible labels only. An omitted shelf conveys no new information. */
  shelves?: readonly string[];
  outOfStock?: readonly string[];
  /** Goods a shelf tag says were moved here, so even a first visit can break an expectation. */
  moved?: readonly string[];
  blockedAction?: string;
  health?: string;
  stress?: number;
  nightmareWake?: boolean;
  /** Signed warmth, -1 (hostile) to 1 (warm). */
  tone?: number;
  speech?: string;
  texts?: readonly string[];
  overduePromise?: string;
  blockedPlan?: string;
  alerts?: readonly string[];
}

export interface SurpriseSignal {
  score: number;
  reasons: string[];
  category: "none" | "epistemic" | "social" | "bodily" | "prospective" | "novelty";
}

interface Expectations {
  peers: Map<string, Set<string>>;
  shelves: Map<string, Set<string>>;
  locations: Map<string, string>;
  health: string;
  stress: number;
  tone: number;
  familiarity: Map<string, number>;
  sensitivity: number;
}

interface Options {
  seed: string;
  log?: (kind: string, fields: Record<string, unknown>) => void;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const sharp = /\b(secret|hide|hiding|scared|afraid|worried|worry|frightened|nervous|terrified|crying|promise me|are you okay|will you die|is it safe|miss you|keep quiet|between us|lying|liar|hate|betray\w*|shut up|never tell|don't tell|angry|furious)\b|!!/i;

export function createSurpriseSystem({ seed, log }: Options) {
  const minds = new Map<string, Expectations>();

  function evaluate(agentId: string, obs: SurpriseObservation): SurpriseSignal {
    const expected: Expectations = minds.get(agentId) ?? {
      peers: new Map(), shelves: new Map(), locations: new Map(), health: "", stress: 0.1, tone: 0,
      familiarity: new Map(), sensitivity: 0.95 + (hash(seed + "/" + agentId) % 101) / 1000,
    };
    minds.set(agentId, expected);
    const scene = JSON.stringify([obs.place, obs.room]);
    const result: SurpriseSignal = { score: 0, reasons: [], category: "none" };
    let strongest = 0;
    const active = new Set<string>();

    // Independent errors combine as the probability of at least one mismatch.
    function error(category: SurpriseSignal["category"], reason: string, strength: number, floor = 0) {
      const key = category + "/" + reason;
      if (active.has(key) || strength <= 0) return;
      active.add(key);
      const known = expected.familiarity.get(key) ?? 0;
      expected.familiarity.set(key, known + (1 - known) * 0.75);
      const magnitude = Math.max(floor, clamp(strength * expected.sensitivity) * (1 - known));
      if (magnitude < 0.01) return;
      result.score += (1 - result.score) * magnitude;
      result.reasons.push(reason);
      if (magnitude > strongest) {
        strongest = magnitude;
        result.category = category;
      }
    }

    if (obs.peers) {
      const prior = expected.peers.get(scene);
      const atHome = Boolean(obs.place && /^home[-_]/i.test(obs.place));
      if (prior && !atHome) for (const peer of obs.peers) {
        if (!prior.has(peer) && !obs.recentCompanions?.includes(peer) && !obs.passing?.includes(peer)) error("novelty", "New arrival: " + peer, 0.42);
      }
      expected.peers.set(scene, new Set(obs.peers));
    }
    for (const peer of obs.passing ?? []) error("novelty", "Passing: " + peer, 0.38);
    for (const alert of obs.alerts ?? []) error("novelty", "Alert: " + alert, 0.6);
    if (obs.shelves) {
      const seen = new Set(obs.shelves);
      for (const label of expected.shelves.get(scene) ?? []) {
        if (!seen.has(label)) error("epistemic", "Missing: " + label, 0.8);
      }
      for (const label of seen) {
        const item = JSON.stringify([obs.place, label]);
        const previous = expected.locations.get(item);
        if (previous && previous !== scene) {
          error("epistemic", "Moved: " + label, 0.65);
          expected.shelves.get(previous)?.delete(label);
        }
        expected.locations.set(item, scene);
      }
      expected.shelves.set(scene, seen);
    }
    for (const label of obs.outOfStock ?? []) error("epistemic", "Missing: " + label, 0.55);
    for (const label of obs.moved ?? []) error("epistemic", "Moved: " + label, 0.58);
    if (obs.blockedAction) error("epistemic", "Blocked: " + obs.blockedAction, 0.72, 0.48);
    if (obs.overduePromise) error("prospective", "Overdue: " + obs.overduePromise, 0.82);
    if (obs.blockedPlan) error("prospective", "Plan blocked: " + obs.blockedPlan, 0.75);

    if (obs.health !== undefined) {
      if (obs.health !== expected.health && obs.health && !/^(healthy|well|fine)$/i.test(obs.health) && !/\bstandby\b/i.test(obs.health)) {
        error("bodily", "Health: " + obs.health, 0.72);
      }
      expected.health = obs.health;
    }
    if (obs.nightmareWake) error("bodily", "Nightmare wake", 0.85);
    if (obs.stress !== undefined) {
      error("bodily", "Stress rising", (obs.stress - expected.stress - 0.1) * 1.3);
      expected.stress = obs.stress;
    }
    if (obs.tone !== undefined) {
      error("social", "Change in tone", Math.abs(obs.tone - expected.tone) * 0.7);
      expected.tone += (obs.tone - expected.tone) * 0.3;
    }
    if (obs.speech && sharp.test(obs.speech)) error("social", "Tense speech: " + obs.speech, 0.8, 0.5);
    for (const text of obs.texts ?? []) {
      const substantive = text.trim().length >= 35 || /\?|\b(please|can you|could you|call me|bring|send me|help|pick up|let me know)\b/i.test(text);
      if (substantive || sharp.test(text)) error("social", "Message: " + text, sharp.test(text) ? 0.85 : 0.65, 0.46);
    }

    // Unobserved cues gradually regain salience. Prune old messages and alerts.
    for (const [key, known] of expected.familiarity) {
      if (active.has(key)) continue;
      if (known < 0.02) expected.familiarity.delete(key);
      else expected.familiarity.set(key, known * 0.94);
    }
    if (result.score > 0) log?.("surprise", { agentId, ...result });
    return result;
  }

  return { evaluate };
}
