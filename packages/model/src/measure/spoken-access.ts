import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import { promptEvidence } from "./hearing-evidence.ts";

/** A line's onset, acoustic receipt and appearance in a decision can be
 * three different events. Keep only the first verified appearance per
 * listener. Don't expose private inputs or repeat the dialogue. */
export function spokenAccessRows(trace: BehaviorTrace) {
  const byId = new Map<string, SpeechEvent | null>(), groups = new Map<string, SpeechEvent[]>();
  const key = (s: SpeechEvent) => JSON.stringify([s.agent, s.clock]);
  for (const s of trace.speech) {
    if (s.kind !== "say") continue;
    const group = groups.get(key(s)) ?? [];
    group.push(s);
    groups.set(key(s), group);
    if (s.line) byId.set(s.line, byId.has(s.line) ? null : s);
  }
  const seen = new Set<string>(), rows = [];
  for (const p of promptEvidence(trace).rows) {
    if (p.status !== "verified" || p.seq === undefined) continue;
    const s = byId.get(p.line);
    const r = s?.receipts?.[p.agent], band = s?.heardBy?.[p.agent];
    if (!s || s.seq === undefined || !r || r.invalid || r.receivedSeq === undefined || r.receivedAfterSec === undefined
        || r.receivedSeq <= s.seq || r.receivedSeq >= p.seq || p.t < s.t + r.receivedAfterSec
        || (band !== "clear" && band !== "partial")) continue;
    const pair = JSON.stringify([p.agent, p.line]);
    if (seen.has(pair)) continue;
    seen.add(pair);
    const group = groups.get(key(s)) ?? [];
    const which = group.length > 1 ? " (" + (group.indexOf(s) + 1) + " of " + group.length + ")" : "";
    const detail = band === "partial" ? "part of" : "all of";
    const text = `${p.clock} [decision input] ${p.agent} was shown ${detail} ${s.agent}'s ${s.clock} line${which}`;
    rows.push({ t: p.t, seq: p.seq, participants: [p.agent, s.agent], place: "", text });
  }
  return rows;
}
