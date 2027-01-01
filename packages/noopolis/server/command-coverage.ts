/** Match structured body requests to attempts by actor, tick, round and
 * verb, including refusals. Discard all temporary identifiers each tick.
 * Legacy records missing the round on both sides can match by multiplicity. */
type Entry = Readonly<Record<string, unknown>>;
const object = (v: unknown): v is Entry => !!v && typeof v === "object" && !Array.isArray(v);
const validRound = (r: unknown): r is number => typeof r === "number" && Number.isSafeInteger(r) && r > 0;
const key = (e: Entry, verb: unknown) => typeof e.agent === "string" && e.agent.trim()
  && typeof e.tick === "number" && Number.isSafeInteger(e.tick) && e.tick >= 0
  && (e.round === undefined || validRound(e.round))
  && typeof verb === "string" && verb.trim() ? JSON.stringify([e.agent, e.tick, e.round, verb]) : null;
const slot = (e: Entry, round: number) => JSON.stringify([e.agent, e.tick, round]);

interface Counts {
  requested: number; recorded: number; matched: number; withoutRecord: number; withoutRequest: number; blankArgument: number;
  unidentified: number; byRound: number; missingEmptySay: number; nextSay: number; nextOther: number;
  /** Acts the person's own rule chose, without a model request. */
  local?: number;
}

export function commandCoverage() {
  const counts: Counts = { requested: 0, recorded: 0, matched: 0, withoutRecord: 0, withoutRequest: 0, blankArgument: 0,
    unidentified: 0, byRound: 0, missingEmptySay: 0, nextSay: 0, nextOther: 0 };
  const pending = new Map<string, number>();
  const empty = new Map<string, { current: string; next: string }>();
  const requests = new Map<string, number>();
  const outcomes = new Map<string, "say" | "other" | "unknown">();
  const chosen = new Set<string>();
  function observe(call: Entry) {
    if (call.purpose !== "body" || !Array.isArray(call.calls)) return;
    for (const tool of call.calls as unknown[]) {
      counts.requested++;
      const id = object(tool) && key(call, tool.name);
      if (object(tool) && object(tool.arguments)
        && Object.values(tool.arguments).some(v => typeof v === "string" && !v.trim())) counts.blankArgument++;
      if (!id || !object(tool)) { counts.unidentified++; continue; }
      pending.set(id, (pending.get(id) ?? 0) + 1);
      if (!validRound(call.round)) continue;
      const current = slot(call, call.round);
      requests.set(current, (requests.get(current) ?? 0) + 1);
      if (call.calls.length === 1 && tool.name === "say"
        && (!object(tool.arguments) || typeof tool.arguments.text !== "string" || !tool.arguments.text.trim()))
        empty.set(id, { current, next: slot(call, call.round + 1) });
    }
  }
  function record(entry: Entry) {
    if (entry.kind === "personal-choice" && typeof entry.agent === "string" && entry.route !== "legacy" && entry.applied !== false) chosen.add(entry.agent);
    if (entry.kind !== "verb") return;
    counts.recorded++;
    if (typeof entry.agent === "string" && chosen.delete(entry.agent)) { counts.local = (counts.local ?? 0) + 1; return; }
    const id = key(entry, entry.verb);
    if (!id) { counts.unidentified++; return; }
    const left = pending.get(id) ?? 0;
    if (validRound(entry.round)) {
      const current = slot(entry, entry.round);
      const one = left && requests.get(current) === 1 && !outcomes.has(current) && entry.ok === true;
      outcomes.set(current, one ? (entry.verb === "say" ? "say" : "other") : "unknown");
      if (left) counts.byRound++;
    }
    if (!left) { counts.withoutRequest++; return; }
    counts.matched++;
    if (left === 1) pending.delete(id);
    else pending.set(id, left - 1);
  }
  function finishTick() {
    for (const [id, n] of pending) {
      counts.withoutRecord += n;
      const missing = empty.get(id);
      if (!missing || requests.get(missing.current) !== 1 || outcomes.has(missing.current)) continue;
      counts.missingEmptySay++;
      const next = outcomes.get(missing.next);
      if (next === "say") counts.nextSay++;
      if (next === "other") counts.nextOther++;
    }
    pending.clear();
    requests.clear();
    empty.clear();
    outcomes.clear();
  }
  return { observe, record, finishTick, counts };
}

export function coverageLine(c: ReturnType<typeof commandCoverage>["counts"]) {
  return `Structured commands: requested ${c.requested} (blank argument ${c.blankArgument}) | Recorded ${c.recorded} | Matched ${c.matched} | No record ${c.withoutRecord} | No request ${c.withoutRequest} | Unidentified ${c.unidentified}`
    + (c.local ? ` | Chosen without a request ${c.local}` : "") + ` | Matched by round ${c.byRound} | Empty say without record ${c.missingEmptySay} | Next round succeeded: say ${c.nextSay}, other ${c.nextOther}`;
}
