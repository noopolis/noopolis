import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import { availableTo, type promptEvidence } from "./hearing-evidence.ts";

/** Exact adjacent words within a phrase. Keep common expressions too so that
 * "good morning" remains a visible counterexample to inferring influence. */
export function spokenDetails(text: string) {
  const pairs = new Set<string>();
  const clean = text.normalize("NFC").toLowerCase();
  const parts = [...clean.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’\p{Pd}][\p{L}\p{M}\p{N}]+)*/gu)];
  for (const [i, b] of parts.entries()) {
    const a = parts[i - 1];
    if (!a || a[0] === b[0] || !/^\p{L}{4,}$/u.test(a[0]) || !/^\p{L}{4,}$/u.test(b[0])) continue;
    if (/^\s+$/u.test(clean.slice(a.index + a[0].length, b.index))) pairs.add(a[0] + " " + b[0]);
  }
  return pairs;
}

type Id = { t: number; seq?: number | undefined };
const before = (a: Id, b: Id) => a.t < b.t || (a.t === b.t && (a.seq ?? 0) < (b.seq ?? 0));
export const DETAIL_MIN_SEC = 30, DETAIL_MAX_SEC = 1800;

/** A spoke directly to B, the phrase occurred in B's verified receipt, and B
 * later used it with C. The first source is only the first in this clip. */
export function repeatedDetails(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const inputs = new Map<string, typeof prompts.rows>();
  for (const r of prompts.rows) {
    if (r.status !== "verified") continue;
    const key = JSON.stringify([r.agent, r.line]), rows = inputs.get(key) ?? [];
    rows.push(r);
    inputs.set(key, rows);
  }
  const spoken = trace.speech.filter(s => s.kind === "say");
  const seen = new Set<string>(), ambiguous = new Set<string>();
  for (const s of spoken) if (s.line) { if (seen.has(s.line)) ambiguous.add(s.line); seen.add(s.line); }
  const receipt = (s: SpeechEvent) => {
    if (!s.to || !s.line || ambiguous.has(s.line)) return;
    const target = s.to, r = s.receipts?.[target];
    const words = s.heardBy?.[target] === "clear" ? s.text : r?.words;
    if (!words || r?.invalid) return;
    const at = inputs.get(JSON.stringify([s.to, s.line]))?.find(p => before(s, p) && p.t >= availableTo(s, target));
    return at ? { at, details: spokenDetails(words) } : undefined;
  };
  const receipts = new Map(spoken.map(s => [s, receipt(s)]));
  const origins = new Map<string, SpeechEvent>(), links = [];
  const offered = new Set<string>(), matched = new Set<string>(), eligible = new Set<string>();
  for (const line of spoken) {
    const later = receipts.get(line);
    const laterAddress = later && spoken.some(s => s.agent === line.to && s.to && s.to !== s.agent && s.to !== line.agent
      && before(later.at, s) && s.t - line.t >= DETAIL_MIN_SEC && s.t - line.t <= DETAIL_MAX_SEC);
    for (const detail of spokenDetails(line.text)) {
      const source = origins.get(detail);
      if (!source) {
        origins.set(detail, line);
        if (line.to && line.to !== line.agent && later?.details.has(detail)) {
          offered.add(detail);
          if (laterAddress) eligible.add(detail);
        }
        continue;
      }
      if (!offered.has(detail) || matched.has(detail) || source.to !== line.agent || !line.to
        || line.to === source.agent || line.to === line.agent) continue;
      const age = line.t - source.t;
      if (age < DETAIL_MIN_SEC || age > DETAIL_MAX_SEC) continue;
      const got = receipts.get(source);
      if (!got || !before(got.at, line)) continue;
      matched.add(detail);
      links.push({ detail, earlier: source.t, t: line.t, from: source.agent, via: line.agent, to: line.to,
        first: source.clock, presented: got.at.clock, clock: line.clock, elapsedSec: age,
        samePlace: source.place === line.place, presentedAgain: later?.details.has(detail) ? later.at.clock : null });
    }
  }
  return { distinct: origins.size, delivered: offered.size, withLaterAddress: eligible.size, links };
}
