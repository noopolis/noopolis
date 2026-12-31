import { companionWait } from "./decision-pauses.ts";

type Links = {
  priorRefusal?: number | null;
  priorMove?: number | null;
  waiting?: string;
};

/** Compare complete, flat world-verb arguments before the public trace drops
 * private fields. Keep event indices only. Distinguish a companion wait from
 * moving even if older records only have an adjacent wait effect. */
export function commandHistory() {
  const refusals = new Map<string, Map<string, { result: string; seq: number }>>();
  const moves = new Map<string, number>();
  let tick = -1;
  return (e: Readonly<Record<string, unknown>>, seq: number, previous?: Record<string, unknown>): Links => {
    const { kind, agent, params, verb, result } = e;
    if (kind === "session" || (e.tick !== undefined && e.tick !== tick)) {
      refusals.clear();
      moves.clear();
    }
    if (typeof e.tick === "number") tick = e.tick;
    if (typeof agent !== "string" || !agent.trim()) return {};
    if (kind === "wake" || kind === "decided") {
      refusals.delete(agent);
      moves.delete(agent);
    }
    if (kind !== "verb") return {};
    const links: Links = {};
    if (verb === "go" && e.ok === true) {
      const wait = companionWait(e, previous);
      if (wait !== undefined || e.effect === "wait") links.waiting = wait ?? "";
    }
    if (e.tick !== tick || !Number.isSafeInteger(tick) || tick < 0) {
      refusals.delete(agent);
      moves.delete(agent);
      return links;
    }
    if (e.ok === true && (verb === "go" || verb === "leave") && links.waiting === undefined) {
      links.priorMove = moves.get(agent) ?? null;
      moves.set(agent, seq);
    }
    if (typeof verb !== "string" || !verb.trim() || !params || typeof params !== "object"
      || Array.isArray(params) || Object.values(params).some(v => typeof v !== "string")) {
      refusals.delete(agent);
      return links;
    }
    const key = JSON.stringify([verb, Object.entries(params).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)]);
    const past = refusals.get(agent) ?? new Map<string, { result: string; seq: number }>();
    if (e.ok !== false || typeof result !== "string" || !result.trim()) {
      past.delete(key);
      return links;
    }
    const earlier = past.get(key);
    past.set(key, { result, seq });
    refusals.set(agent, past);
    links.priorRefusal = earlier?.result === result ? earlier.seq : null;
    return links;
  };
}
