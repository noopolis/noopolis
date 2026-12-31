/** Match structured body tool requests and recorded world attempts by
 * actor, tick and verb, including multiplicity. A refusal reached the world.
 * Keep no inputs, replies, amounts, tools' arguments or actor names in the
 * result. The temporary index is consumed after each observed tick. */
type Entry = Readonly<Record<string, unknown>>;
const object = (v: unknown): v is Entry => !!v && typeof v === "object" && !Array.isArray(v);
const key = (e: Entry, verb: unknown) => typeof e.agent === "string" && e.agent.trim()
  && typeof e.tick === "number" && Number.isSafeInteger(e.tick) && e.tick >= 0
  && typeof verb === "string" && verb.trim() ? JSON.stringify([e.agent, e.tick, verb]) : null;

export function commandCoverage() {
  const counts = { requested: 0, recorded: 0, matched: 0, withoutRecord: 0, withoutRequest: 0, blankArgument: 0, unidentified: 0 };
  const pending = new Map<string, number>();
  function observe(call: Entry) {
    if (call.purpose !== "body" || !Array.isArray(call.calls)) return;
    for (const tool of call.calls as unknown[]) {
      counts.requested++;
      const id = object(tool) && key(call, tool.name);
      if (object(tool) && object(tool.arguments)
        && Object.values(tool.arguments).some(v => typeof v === "string" && !v.trim())) counts.blankArgument++;
      if (!id) { counts.unidentified++; continue; }
      pending.set(id, (pending.get(id) ?? 0) + 1);
    }
  }
  function record(entry: Entry) {
    if (entry.kind !== "verb") return;
    counts.recorded++;
    const id = key(entry, entry.verb);
    if (!id) { counts.unidentified++; return; }
    const left = pending.get(id) ?? 0;
    if (!left) { counts.withoutRequest++; return; }
    counts.matched++;
    if (left === 1) pending.delete(id);
    else pending.set(id, left - 1);
  }
  function finishTick() {
    for (const n of pending.values()) counts.withoutRecord += n;
    pending.clear();
  }
  return { observe, record, finishTick, counts };
}

export function coverageLine(c: ReturnType<typeof commandCoverage>["counts"]) {
  return `Structured commands: requested ${c.requested} (blank argument ${c.blankArgument}) | Recorded ${c.recorded} | Matched ${c.matched} | No record ${c.withoutRecord} | No request ${c.withoutRequest} | Unidentified ${c.unidentified}`;
}
