// Cuts the last stretch of a walk link at a conflict disc so waiting walkers stay outside it.
// The short stub across the disc is the only piece that enters the radius. Both directions share the cut node,
// and each cut link is recorded so compiled walking courses can be threaded through it.
import type { WalkChains } from "./city-traffic-walk-chains.ts";

interface ConflictNav {
  nodes: number[][];
  links: unknown[][];
  conflicts?: { node: number; radius: number }[];
}
// A walk link keeps all its options, its walkable width among them, when it is cut.
type WalkOptions = { classes: string[]; lanes?: number; width?: number };

function part(from: number, to: number, section: string | undefined, options: WalkOptions): unknown[] {
  return section ? [from, to, section, options] : [from, to, options];
}

export function splitConflictApproaches(nav: ConflictNav, linked: Set<string>, chains: WalkChains): unknown[][] {
  const zones = new Map<number, number>();
  const cuts = new Map<string, number>();
  for (const zone of nav.conflicts ?? []) zones.set(zone.node, zone.radius);
  if (!zones.size) return nav.links;
  const kept: unknown[][] = [];
  for (const link of nav.links) {
    const row = link as unknown[];
    const from = row[0], to = row[1];
    if (typeof from !== "number" || typeof to !== "number") { kept.push(row); continue; }
    const third = row[2], fourth = row[3];
    const section = typeof third === "string" ? third : undefined;
    const options = (typeof third === "object" && third ? third : fourth) as Partial<WalkOptions> | undefined;
    const classes = options?.classes ?? [];
    const walk = classes.includes("w") || (section?.startsWith("walk/") ?? false);
    const radius = walk ? (zones.get(to) ?? zones.get(from)) : undefined;
    if (radius === undefined) { kept.push(row); continue; }
    const inward = zones.has(to);
    const outer = inward ? from : to;
    const inner = inward ? to : from;
    const a = nav.nodes[outer], b = nav.nodes[inner];
    if (!a || !b) { kept.push(row); continue; }
    const dx = (a[0] ?? 0) - (b[0] ?? 0), dz = (a[2] ?? 0) - (b[2] ?? 0);
    const len = Math.hypot(dx, dz);
    const stop = radius + 0.5;
    if (len < stop + 0.8) { kept.push(row); continue; }
    const scale = stop / len;
    const pair = `${Math.min(outer, inner)}|${Math.max(outer, inner)}`;
    let id = cuts.get(pair);
    if (id === undefined) {
      id = nav.nodes.length;
      cuts.set(pair, id);
      nav.nodes.push([(b[0] ?? 0) + dx * scale, b[1] ?? 0, (b[2] ?? 0) + dz * scale, b[3] ?? 0]);
    }
    linked.delete(`${from}>${to}`);
    chains.set(`${from}>${to}`, [id]);
    const opts = { ...options, classes: [...classes] };
    const pieces = inward
      ? [part(outer, id, section, opts), part(id, inner, section, opts)]
      : [part(inner, id, section, opts), part(id, outer, section, opts)];
    for (const piece of pieces) {
      const key = `${piece[0]}>${piece[1]}`;
      if (linked.has(key) || piece[0] === piece[1]) continue;
      linked.add(key);
      kept.push(piece);
    }
  }
  return kept;
}
