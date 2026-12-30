import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace } from "./behavior-types.ts";
import { availableTo, beforeReceipt, type promptEvidence } from "./hearing-evidence.ts";

type Point = { t: number; seq?: number | undefined };
const after = (a: Point, b: Point) => a.t > b.t || a.t === b.t && (a.seq ?? 0) > (b.seq ?? 0);

/** An unaddressed remark can be meant for everyone, or for nobody. Look for
 * at least one prompt with the words, not a reply from each person in earshot. */
export function roomSpeech(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const end = traceStart(trace) + trace.durationSec;
  const ids = new Set<string>(), duplicate = new Set<string>();
  for (const s of trace.speech) if (s.kind === "say" && s.line) {
    if (ids.has(s.line)) duplicate.add(s.line);
    ids.add(s.line);
  }
  const rows = [];
  for (const s of trace.speech) {
    if (s.kind !== "say" || s.to || s.called?.length || !s.line) continue;
    const listeners = Object.entries(s.heardBy ?? {}).filter(([, band]) => band === "clear").map(([person]) => {
      const receipt = s.receipts?.[person];
      const heard = Math.max(availableTo(s, person), s.t + (receipt?.receivedAfterSec ?? 0));
      const seen = trace.sense.filter(w => w.agent === person && after(w, s) && w.t >= heard && !beforeReceipt(w, s));
      const actual = seen.find(w => w.heardLines?.includes(s.line ?? ""));
      const proof = actual && prompts.rows.find(p => p.line === s.line && p.agent === person && p.t === actual.t && p.seq === actual.seq);
      const until = heard + 30;
      const unknown = duplicate.has(s.line ?? "") || !receipt || receipt.invalid || receipt.receivedAfterSec === undefined
        || seen.some(w => w.t <= until && w.heardLines === undefined);
      const verified = !unknown && proof?.status === "verified" ? actual : undefined;
      const delaySec = verified ? verified.t - heard : null;
      const status = unknown ? "unknown" : verified ? (verified.t <= until ? "presented" : "late")
        : actual ? "unverified" : end <= until ? "cutoff" : seen.some(w => w.t <= until) ? "omitted" : "no-prompt";
      return { person, status, delaySec, available: heard, observedSec: Math.max(0, end - heard),
        firstPrompt: seen[0]?.clock ?? null, presented: verified?.clock ?? null };
    });
    if (!listeners.length) continue;
    const first = listeners.filter(x => x.delaySec !== null).sort((a, b) => a.available + (a.delaySec ?? 0) - b.available - (b.delaySec ?? 0))[0];
    const status = listeners.some(x => x.status === "presented") ? "presented"
      : listeners.some(x => x.status === "unknown" || x.status === "unverified") ? "unknown"
      : listeners.some(x => x.status === "cutoff") ? "cutoff" : "none-within-30s";
    rows.push({ earlier: s.t, t: first ? first.available + (first.delaySec ?? 0) : s.t, clock: s.clock, agent: s.agent, place: s.place,
      room: s.room, line: s.line, listeners, status, first: first?.person ?? null });
  }
  return rows;
}
