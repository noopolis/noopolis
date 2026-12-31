// Turns the simulation's per-link walking load into positioned rows the street view can draw along.
// The session input keeps each navigation node's ground position; the page adds the loaded links to each frame.
import { cycleLinkRows } from "./live-cycle-links.ts";
import type { FlowSample, LiveFrame, SessionSettings } from "./live-types.ts";

/** Ground positions of the navigation nodes, two numbers (x, z) a node, from the world's `navigation.nodes`. */
export function walkNodePositions(nodes: unknown): number[] | undefined {
  if (!Array.isArray(nodes) || nodes.length === 0) return undefined;
  const out: number[] = [];
  for (const node of nodes) {
    const x = Array.isArray(node) ? node[0] : undefined, z = Array.isArray(node) ? node[2] : undefined;
    out.push(typeof x === "number" ? x : NaN, typeof z === "number" ? z : NaN);
  }
  return out;
}

/** Heights (y, metres) of the navigation nodes, one number a node in `walkNodePositions` order; NaN where a node has none. */
export function walkNodeHeights(nodes: unknown): number[] | undefined {
  if (!Array.isArray(nodes) || nodes.length === 0) return undefined;
  return nodes.map((node) => (Array.isArray(node) && typeof node[1] === "number" ? node[1] : NaN));
}

/** Rows of from x, from z, to x, to z, walkers for every link someone walks on this tick. */
export function walkLinkRows(flows: FlowSample | undefined, nodes: readonly number[] | undefined): number[] | undefined {
  if (!flows?.byLink || !nodes) return undefined;
  const rows: number[] = [];
  for (const link of Object.values(flows.byLink)) {
    const walkers = link.byProfile["walk"] ?? 0;
    const ax = nodes[link.from * 2], az = nodes[link.from * 2 + 1], bx = nodes[link.to * 2], bz = nodes[link.to * 2 + 1];
    if (walkers > 0 && Number.isFinite(ax) && Number.isFinite(az) && Number.isFinite(bx) && Number.isFinite(bz)) rows.push(ax!, az!, bx!, bz!, walkers);
  }
  return rows.length ? rows : undefined;
}

const CYCLE_LINKS_SYM = Symbol.for("noopolis.cycleLinks");

/** The frame with its walk and cycle links placed, when the simulation reported loads per link. */
export function withWalkLinks<T extends LiveFrame>(
  frame: T, nodes: readonly number[] | undefined, settings?: Pick<SessionSettings, "trafficCycle" | "trafficSignals">,
): T {
  const walkLinks = walkLinkRows(frame.flows, nodes);
  const cycleLinks = cycleLinkRows(frame.flows, nodes, frame.tick, settings?.trafficCycle, settings?.trafficSignals);
  if (cycleLinks && frame.flows) {
    Object.defineProperty(frame.flows, CYCLE_LINKS_SYM, { value: cycleLinks, configurable: true, writable: true });
  }
  return walkLinks || cycleLinks ? { ...frame, ...(walkLinks && { walkLinks }), ...(cycleLinks && { cycleLinks }) } : frame;
}
