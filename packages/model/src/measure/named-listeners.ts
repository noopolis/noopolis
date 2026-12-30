import type { BehaviorTrace } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import { traceStart } from "./activity-evidence.ts";

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
const first = (s: string) => fold(s.trim().split(/\s/u)[0] ?? "");
const usable = (s: string) => /^\p{L}{3,}$/u.test(s) && !["someone", "unknown", "somebody"].includes(s);

// Recover public first names from speech attribution. A plain id can also be a
// nickname. Ambiguous and masked names cannot support an inference of intent.
export function namedListeners(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const finish = traceStart(trace) + trace.durationSec;
  const names = new Map<string, Set<string>>();
  const register = (name: string, agent: string) => {
    if (!usable(name)) return;
    const actors = names.get(name) ?? new Set<string>();
    actors.add(agent);
    names.set(name, actors);
  };
  for (const s of trace.speech) {
    register(fold(s.agent), s.agent);
    for (const other of Object.keys(s.heardBy ?? {})) register(fold(other), other);
    for (const receipt of Object.values(s.receipts ?? {})) {
      if (receipt.as && !receipt.invalid) register(first(receipt.as), s.agent);
    }
  }
  let clear = 0;
  const rows = [];
  for (const s of trace.speech) {
    if (s.kind !== "say" || !s.line) continue;
    const parts = fold(s.text);
    const candidates = new Set<string>();
    for (const m of parts.matchAll(/(?:^|[.!?,—]\s*)@?(\p{L}{3,})(?=\s*[,!?.—])/gu)) {
      const who = names.get(m[1] ?? "");
      if (who?.size === 1) for (const id of who) candidates.add(id);
    }
    for (const [listener, band] of Object.entries(s.heardBy ?? {})) {
      if (band !== "clear" || s.receipts?.[listener]?.invalid || listener === s.agent) continue;
      clear++;
      if (!candidates.has(listener)) continue;
      const shown = prompts.rows.find(p => p.agent === listener && p.line === s.line && p.status === "verified");
      rows.push({ earlier: s.t, clock: s.clock, agent: s.agent, line: s.line, to: s.to ?? "", listener,
        role: !s.to ? "undirected" : listener === s.to ? "primary" : "additional", called: s.called?.includes(listener) ?? null,
        t: shown?.t ?? Math.max(s.t, finish - (trace.simSecondsPerTick ?? 1)), shownAt: shown?.clock ?? null,
        afterSec: shown ? shown.t - s.t : null, observedSec: Math.max(0, finish - s.t) });
    }
  }
  return { clear, rows };
}
