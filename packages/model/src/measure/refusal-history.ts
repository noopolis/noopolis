// Compare complete, flat world-verb arguments before the public trace
// discards fields such as private message content. Keep only the index of
// the preceding refusal. A different failure or a success breaks the link.
export function refusalHistory() {
  const history = new Map<string, Map<string, { result: string; seq: number }>>();
  let tick = -1;
  return (e: Readonly<Record<string, unknown>>, seq: number) => {
    if (e.kind === "session" || (e.tick !== undefined && e.tick !== tick)) history.clear();
    if (typeof e.tick === "number") tick = e.tick;
    if (typeof e.agent !== "string" || !e.agent.trim()) return;
    const { agent, params, verb, result } = e;
    if (e.kind === "wake" || e.kind === "decided") history.delete(agent);
    if (e.kind !== "verb") return;
    if (e.tick !== tick || !Number.isSafeInteger(tick) || tick < 0 || typeof verb !== "string" || !verb.trim()
      || !params || typeof params !== "object" || Array.isArray(params) || Object.values(params).some(v => typeof v !== "string")) {
      history.delete(agent);
      return;
    }
    const key = JSON.stringify([verb, Object.entries(params).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)]);
    const past = history.get(agent) ?? new Map<string, { result: string; seq: number }>();
    if (e.ok !== false || typeof result !== "string" || !result.trim()) {
      past.delete(key);
      return;
    }
    const earlier = past.get(key);
    past.set(key, { result, seq });
    history.set(agent, past);
    return earlier?.result === result ? earlier.seq : null;
  };
}
