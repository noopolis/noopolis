// Turns the simulation's per-link walking load into positioned rows the street view can draw along.
// The session input keeps each navigation node's ground position; the page adds the loaded links to each frame.
import type { FlowSample, LiveFrame } from "./live-types.ts";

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

/** The frame with its walk links placed, when the simulation reported loads per link. */
export function withWalkLinks<T extends LiveFrame>(frame: T, nodes: readonly number[] | undefined): T {
  const walkLinks = walkLinkRows(frame.flows, nodes);
  return walkLinks ? { ...frame, walkLinks } : frame;
}
