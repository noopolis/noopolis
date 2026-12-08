// Turns the simulation's per-link riding load into positioned rows the street view draws riders along:
// each ridden cycle link's ends, its riders, the offset they keep from the centre line, and whether they
// stand at its end because the signal there shows red. View-only; the session says where the links run.
import type { SessionTrafficCycleMeta, SessionTrafficSignalMeta } from "../../worlds/contract/index.ts";
import type { FlowSample } from "./live-types.ts";

interface CycleIndex {
  /** Offset and bridge per cycle link, keyed by `linkKey`. */
  readonly links: ReadonlyMap<number, readonly [offset: number, bridge: number]>;
  readonly stops: ReadonlyMap<number, SessionTrafficSignalMeta>;
}

const indexes = new WeakMap<SessionTrafficCycleMeta, CycleIndex>();
// A number per directed link, so a frame looks its links up without building a string for each.
const linkKey = (from: number, to: number): number => from * 0x200000 + to;

function cycleIndex(meta: SessionTrafficCycleMeta, signals: readonly SessionTrafficSignalMeta[] | undefined): CycleIndex {
  const known = indexes.get(meta);
  if (known) return known;
  const links = new Map<number, readonly [number, number]>();
  for (const row of meta.links.split(";")) {
    const [from, to, , offset, bridge] = row.split(",").map(Number);
    if (Number.isFinite(from) && Number.isFinite(to)) links.set(linkKey(from!, to!), [offset ?? 0, bridge ?? 0]);
  }
  const byId = new Map((signals ?? []).map((signal) => [signal.id, signal]));
  const stops = new Map<number, SessionTrafficSignalMeta>();
  for (const [node, id] of Object.entries(meta.stops)) { const signal = byId.get(id); if (signal) stops.set(Number(node), signal); }
  const index = { links, stops };
  indexes.set(meta, index);
  return index;
}

/** Whether the signal holding riders at a stop shows them red at `tick` (it gives them the road's phase). */
export function cycleStopRed(signal: Pick<SessionTrafficSignalMeta, "cycleTicks" | "openTicks" | "offsetTicks">, tick: number): boolean {
  const phase = (((tick - signal.offsetTicks) % signal.cycleTicks) + signal.cycleTicks) % signal.cycleTicks;
  return phase >= signal.openTicks;
}

/** Rows of from x, from z, to x, to z, riders, offset, held at the end (1 or 0), bridge (1 or 0) per ridden cycle link. */
export function cycleLinkRows(
  flows: FlowSample | undefined, nodes: readonly number[] | undefined, tick: number,
  meta: SessionTrafficCycleMeta | undefined, signals: readonly SessionTrafficSignalMeta[] | undefined,
): number[] | undefined {
  if (!flows?.byLink || !nodes || !meta) return undefined;
  const index = cycleIndex(meta, signals);
  const rows: number[] = [];
  for (const id in flows.byLink) {
    const link = flows.byLink[id]!;
    let riders = 0;
    for (const profile in link.byProfile) if (profile !== "walk") riders += link.byProfile[profile]!;
    const known = riders > 0 ? index.links.get(linkKey(link.from, link.to)) : undefined;
    if (!known) continue;
    const ax = nodes[link.from * 2], az = nodes[link.from * 2 + 1], bx = nodes[link.to * 2], bz = nodes[link.to * 2 + 1];
    if (!Number.isFinite(ax) || !Number.isFinite(az) || !Number.isFinite(bx) || !Number.isFinite(bz)) continue;
    const stop = index.stops.get(link.to);
    rows.push(ax!, az!, bx!, bz!, riders, known[0], stop && cycleStopRed(stop, tick) ? 1 : 0, known[1]);
  }
  return rows.length ? rows : undefined;
}
