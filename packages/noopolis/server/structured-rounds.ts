/** The structured endpoint issues at most one verb per body round. A
 * decision ends with one further round, including a local fast close.
 * Look for holes before the next verb. Its tick locates the next piece
 * of evidence, not necessarily the missing round. Never infer its content.
 * A prefix starting at tick zero is sufficient. The tail is unobservable. */
export function structuredRounds(events: readonly Readonly<Record<string, unknown>>[]) {
  const next = new Map<string, number | null>();
  const gaps: { agent: string; tick: number; expected: number; observed: number }[] = [];
  let commands = 0, checked = 0, unknown = 0, regressions = 0;
  for (const e of events) {
    if (e.kind !== "verb" && e.kind !== "decided" && e.kind !== "reconsider") continue;
    if (e.kind === "verb") commands++;
    const { agent, tick, round } = e;
    if (typeof agent !== "string" || !agent.trim()) { unknown++; continue; }
    const expected = next.has(agent) ? next.get(agent) : 1;
    if (e.kind === "reconsider" || e.outcome === "error") {
      unknown++;
      next.set(agent, null);
      continue;
    }
    if (e.kind === "decided") {
      if (expected != null) next.set(agent, expected + 1);
      continue;
    }
    if (typeof tick !== "number" || !Number.isSafeInteger(tick) || tick < 0
      || typeof round !== "number" || !Number.isSafeInteger(round) || round < 1) {
      next.set(agent, null);
      unknown++;
      continue;
    }
    if (expected != null) {
      checked++;
      if (round > expected) gaps.push({ agent, tick, expected, observed: round });
      else if (round < expected) regressions++;
    }
    next.set(agent, round + 1);
  }
  return { commands, checked, unknown, regressions, extra: gaps.reduce((n, g) => n + g.observed - g.expected, 0), gaps };
}
