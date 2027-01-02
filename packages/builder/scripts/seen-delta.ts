// A step as its people saw it, kept as what changed since the step before: most people sit still most of the time.
import type { WorldObservation } from "./society-observation.ts";

type Seen = WorldObservation["agents"][number];
export interface SeenDelta {
  /** Set on a row that needs no row before it. */
  full?: true;
  set: Partial<WorldObservation>;
  gone?: string[];
  agents: Seen[];
  /** Everybody in order, when that changed. */
  ids?: string[];
}

export function seenWriter(): (next: WorldObservation) => SeenDelta {
  let before: { set: Map<string, string>; agents: Map<string, string>; ids: string } | undefined;
  return ({ agents, ...rest }) => {
    const set = new Map(Object.entries(rest).filter(([, value]) => value !== undefined).map(([key, value]) => [key, JSON.stringify(value)]));
    const seen = new Map(agents.map((agent) => [agent.id, JSON.stringify(agent)])), ids = [...seen.keys()], was = before;
    before = { set, agents: seen, ids: ids.join("\n") };
    const gone = was ? [...was.set.keys()].filter((key) => !set.has(key)) : [];
    return {
      ...(!was && { full: true as const }),
      set: Object.fromEntries(Object.entries(rest).filter(([key]) => set.has(key) && was?.set.get(key) !== set.get(key))),
      ...(gone.length && { gone }),
      agents: agents.filter((agent) => was?.agents.get(agent.id) !== seen.get(agent.id)),
      ...(was?.ids !== before.ids && { ids }),
    };
  };
}

export function seenReader(): (row: SeenDelta) => WorldObservation {
  let rest: Partial<WorldObservation> = {}, ids: string[] = [];
  const known = new Map<string, Seen>();
  return (row) => {
    if (row.full) { rest = {}; known.clear(); }
    rest = { ...rest, ...row.set };
    for (const key of row.gone ?? []) Reflect.deleteProperty(rest, key);
    for (const agent of row.agents) known.set(agent.id, agent);
    ids = row.ids ?? ids;
    return { time: "", minute: 0, ...rest, agents: ids.flatMap((id) => known.get(id) ?? []) };
  };
}
