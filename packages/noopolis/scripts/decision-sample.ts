import { buildBehaviorTrace, conversationEvidence } from "@noopolis/model";

// A development sample for inspecting repetition against other choices.
// Select within each group, independent of the order responses arrived.
// Never serialize the prompts or proposals from this command.
export type Candidate = { index: number; request: number; agent: string; tick: number; verb: string };

export function decisionSample(events: readonly Record<string, unknown>[], step: number, ticks: number, candidates: Candidate[], batches: 1 | 2 = 1) {
  const trace = buildBehaviorTrace({ worldEvents: events, simSecondsPerTick: step, durationSec: step * ticks });
  const { repeatedPhrases } = conversationEvidence(trace);
  const repeated = new Set(repeatedPhrases.rows.flatMap(r => r.line ? [r.line] : []));
  const locations = new Map<string, string | null>();
  for (const e of events) if (e.kind === "say") {
    const key = JSON.stringify([e.tick, e.agent]);
    locations.set(key, typeof e.line === "string" && !locations.has(key) ? e.line : null);
  }
  const pools: Record<string, Candidate[]> = {};
  const quota = { repeat: 6, otherSpeech: 6, physical: 4, wait: 2 };
  for (const c of candidates) {
    const line = locations.get(JSON.stringify([c.tick, c.agent]));
    const group = c.verb === "say" && line ? repeated.has(line) ? "repeat" : "otherSpeech" : c.verb === "wait"
      ? "wait" : ["take", "go", "use", "leave", "hand"].includes(c.verb) ? "physical" : null;
    if (group) (pools[group] ??= []).push(c);
  }
  const orders = ["BHT", "HTB", "TBH", "BTH", "THB", "HBT"];
  const sample = [], people = new Set<string>();
  for (const [group, target] of Object.entries(quota)) {
    const pool = pools[group] ?? [], counts = new Map<string, number>();
    for (let n = 0; n < target * batches && pool.length; n++) {
      pool.sort((a, b) => (counts.get(a.agent) ?? 0) - (counts.get(b.agent) ?? 0) || a.request - b.request);
      const choice = pool.shift();
      if (!choice) break;
      people.add(choice.agent);
      counts.set(choice.agent, (counts.get(choice.agent) ?? 0) + 1);
      sample.push({ command: choice.index + 1, group, order: orders[sample.length % orders.length] });
    }
  }
  const requested = batches * Object.values(quota).reduce((a, b) => a + b);
  return { requested, people: people.size, selected: sample.length, sample };
}
