import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";

type Proposal = { agent: string; earlier: number; seq: number | undefined;
  items: { item: string; again: { seq: number | undefined; t: number } | null }[] };
type Pair = { a: SpeechEvent; b: SpeechEvent; items: string[]; first: number; second: number };
const physical = new Set(["go", "leave", "take", "hand", "use"]);
const clear = (s: SpeechEvent) => Object.keys(s.heardBy ?? {}).filter(id => s.heardBy?.[id] === "clear");

/** Group by the two speech events, not by item or clock. This orders
 * review of repeated proposals. It does not decide whether reassurance
 * was appropriate, what someone understood, or what a move accomplished. */
export function pickupRenewals(trace: BehaviorTrace, offers: readonly Proposal[]) {
  const index = new Map<number, SpeechEvent | null>(), pairs = new Map<string, Pair>();
  const ids = new Set<string>(), duplicate = new Set<string>();
  for (const s of trace.speech) {
    if (s.kind !== "say") continue;
    if (s.seq !== undefined) index.set(s.seq, index.has(s.seq) ? null : s);
    if (!s.line) continue;
    if (ids.has(s.line)) duplicate.add(s.line);
    ids.add(s.line);
  }
  let unlinkedItems = 0;
  for (const o of offers) for (const { item, again } of o.items) {
    if (!again) continue;
    const first = o.seq, second = again.seq;
    const a = first === undefined ? null : index.get(first), b = second === undefined ? null : index.get(second);
    if (!a || !b || first === undefined || second === undefined || first >= second || a.agent !== o.agent
      || b.agent !== o.agent || a.t !== o.earlier || b.t !== again.t || a.t > b.t) { unlinkedItems++; continue; }
    const key = first + "/" + second;
    const pair: Pair = pairs.get(key) ?? { a, b, items: [], first, second };
    pair.items.push(item);
    pairs.set(key, pair);
  }
  const commands = trace.action.filter(c => c.outcomeSource === "explicit" && physical.has(c.requestedVerb ?? c.verb));
  const rows = [...pairs.values()].map(({ a, b, items, first, second }) => {
    const earlier = clear(a), later = clear(b);
    const shared = later.filter(id => earlier.includes(id)), added = later.filter(id => !earlier.includes(id));
    const attempts = commands.filter(c => c.agent === a.agent && c.seq !== undefined && c.seq > first && c.seq < second)
      .map(c => ({ seq: c.seq, verb: c.requestedVerb ?? c.verb, ok: c.ok }));
    const known = [a, b].every(s => s.line && !duplicate.has(s.line) && s.heardBy && !s.hearingUnknown);
    const exact = a.text === b.text, delaySec = b.t - a.t;
    const changed = !!(added.length || attempts.length);
    const priority = known ? !changed && (exact || delaySec <= 10) : null;
    return { agent: a.agent, earlier: a.t, t: b.t, first, second, items, exact, delaySec, attempts, shared, added, priority };
  });
  return { rows, summary: { pairs: rows.length, unlinkedItems, shared: rows.filter(r => r.shared.length).length,
    laterClear: rows.filter(r => r.added.length).length, withAttempt: rows.filter(r => r.attempts.length).length,
    exact: rows.filter(r => r.exact).length, withinTen: rows.filter(r => r.delaySec <= 10).length,
    priority: rows.filter(r => r.priority).length, unknown: rows.filter(r => r.priority === null).length } };
}
