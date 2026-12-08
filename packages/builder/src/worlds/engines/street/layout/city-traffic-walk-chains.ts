// Walk links that a later pass cuts into a chain (a conflict disc stub, a corner around a rail bend) are already
// walked by compiled routes. Their gate lists step from one end of the old link to the other, so each such step
// takes the chain's inner nodes too, at progress spread by distance, or Simfile finds no link between the gates.

type Gate = [number, number];

/** Inner nodes of each replaced directed walk link, keyed `from>to`. */
export type WalkChains = Map<string, number[]>;

interface FootGates { via?: Gate[]; reverse_via?: Gate[]; by_agent?: Record<string, FootGates> }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isCourse = (value: unknown): value is FootGates => isRecord(value) && !("blocked" in value);

const flat = (nodes: readonly number[][], a: number, b: number): number =>
  Math.hypot((nodes[b]?.[0] ?? 0) - (nodes[a]?.[0] ?? 0), (nodes[b]?.[2] ?? 0) - (nodes[a]?.[2] ?? 0));

function threaded(via: Gate[], nodes: readonly number[][], chains: WalkChains): Gate[] {
  const out: Gate[] = [];
  for (const [i, gate] of via.entries()) {
    out.push(gate);
    const next = via[i + 1];
    const inner = next && chains.get(`${gate[1]}>${next[1]}`);
    if (!next || !inner) continue;
    const path = [gate[1], ...inner, next[1]];
    const legs = path.slice(1).map((node, k) => flat(nodes, path[k]!, node));
    // A sliver per leg keeps the shares strictly increasing even across a zero-length leg.
    const sliver = 1e-9, total = legs.reduce((sum, leg) => sum + leg + sliver, 0);
    let walked = 0;
    for (const [k, node] of inner.entries()) {
      walked += legs[k]! + sliver;
      out.push([gate[0] + (next[0] - gate[0]) * (walked / total), node]);
    }
  }
  return out;
}

function rethread(course: unknown, nodes: readonly number[][], chains: WalkChains): void {
  if (!isCourse(course)) return;
  if (course.via) course.via = threaded(course.via, nodes, chains);
  if (course.reverse_via) course.reverse_via = threaded(course.reverse_via, nodes, chains);
  for (const variant of Object.values(course.by_agent ?? {})) rethread(variant, nodes, chains);
}

/** Threads every compiled walking course through the chains that replaced the links it steps along. */
export function rethreadWalkGates(world: { routes?: Record<string, Record<string, unknown>> }, nodes: readonly number[][],
  chains: WalkChains): void {
  if (!chains.size) return;
  for (const route of Object.values(world.routes ?? {})) {
    rethread(route.walk, nodes, chains);
    const bindings = [route.ride, ...(isRecord(route.clearance) ? Object.values(route.clearance) : [])];
    for (const binding of bindings) {
      if (!isRecord(binding) || "blocked" in binding) continue;
      rethread(binding.access, nodes, chains);
      rethread(binding.exit, nodes, chains);
    }
  }
}
