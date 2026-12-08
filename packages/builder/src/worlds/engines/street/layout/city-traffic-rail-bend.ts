// Adds corners on a walk chord that runs along the rails, so the path follows the bed
// instead of cutting the bend. The original ends stay put, so crossings still meet. The way back takes the same
// corners, and each bent link is recorded so compiled walking courses can be threaded through it.
import { pointBesideRail } from "./city-map-rail-walk.ts";
import type { SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import type { WalkChains } from "./city-traffic-walk-chains.ts";

interface BendNav { nodes: number[][]; links: unknown[][] }
// A walk link keeps all its options, its walkable width among them, when it is bent.
type WalkOptions = { classes: string[]; lanes?: number; width?: number };

function part(from: number, to: number, section: string | undefined, options: WalkOptions): unknown[] {
  return section ? [from, to, section, options] : [from, to, options];
}

function clips(obstacles: SidewalkObstacles, ax: number, az: number, bx: number, bz: number): boolean {
  const dx = bx - ax, dz = bz - az;
  const steps = Math.max(2, Math.ceil(Math.hypot(dx, dz) || 1));
  for (let s = 1; s < steps; s++) {
    if (obstacles.alongRail(ax + dx * (s / steps), az + dz * (s / steps), dx, dz)) return true;
  }
  return false;
}

export function bendClippingWalkLinks(nav: BendNav, linked: Set<string>, obstacles: SidewalkObstacles, chains: WalkChains): unknown[][] {
  const kept: unknown[][] = [];
  const add = (from: number, to: number, section: string | undefined, opts: WalkOptions): void => {
    const key = `${from}>${to}`;
    if (from === to || linked.has(key)) return;
    linked.add(key);
    kept.push(part(from, to, section, opts));
  };
  // The corners between two nodes, in walking order.
  const corners = (from: number, to: number, depth: number): number[] => {
    const a = nav.nodes[from], b = nav.nodes[to];
    if (!a || !b || depth > 8) return [];
    const ax = a[0] ?? 0, az = a[2] ?? 0, bx = b[0] ?? 0, bz = b[2] ?? 0;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.12 || !clips(obstacles, ax, az, bx, bz)) return [];
    const steps = Math.max(2, Math.ceil(len));
    let at: [number, number] | undefined;
    let best = 0;
    for (let s = 1; s < steps; s++) {
      const sample: [number, number] = [ax + (bx - ax) * (s / steps), az + (bz - az) * (s / steps)];
      const rail = obstacles.alongRail(sample[0], sample[1], bx - ax, bz - az) ?? obstacles.nearestRail(sample[0], sample[1]);
      let beside = pointBesideRail(sample, obstacles);
      if (rail && rail.dist < rail.half) {
        const sign = (sample[0] - rail.foot[0]) * rail.nx + (sample[1] - rail.foot[1]) * rail.nz < 0 ? -1 : 1;
        const gap = rail.half + 3.2;
        beside = [rail.foot[0] + rail.nx * sign * gap, rail.foot[1] + rail.nz * sign * gap];
      }
      const along = ((beside[0] - ax) * (bx - ax) + (beside[1] - az) * (bz - az)) / (len * len);
      const off = Math.hypot(beside[0] - (ax + (bx - ax) * along), beside[1] - (az + (bz - az) * along));
      if (off > best) { best = off; at = beside; }
    }
    if (!at || best < 0.25) return [];
    const id = nav.nodes.length;
    nav.nodes.push([at[0], a[1] ?? 0, at[1], 0]);
    return [...corners(from, id, depth + 1), id, ...corners(id, to, depth + 1)];
  };
  for (const link of nav.links) {
    const row = link as unknown[];
    const from = row[0], to = row[1];
    if (typeof from !== "number" || typeof to !== "number") { kept.push(row); continue; }
    const third = row[2], fourth = row[3];
    const section = typeof third === "string" ? third : undefined;
    const options = (typeof third === "object" && third ? third : fourth) as Partial<WalkOptions> | undefined;
    const classes = options?.classes ?? [];
    const walk = classes.includes("w") || (section?.startsWith("walk/") ?? false);
    const opts = { ...options, classes: classes.length ? [...classes] : ["w", "x"] };
    if (!walk) { kept.push(row); continue; }
    linked.delete(`${from}>${to}`);
    const back = chains.get(`${to}>${from}`);
    const inner = back ? [...back].reverse() : corners(from, to, 0);
    if (inner.length) chains.set(`${from}>${to}`, inner);
    const path = [from, ...inner, to];
    for (let k = 1; k < path.length; k++) add(path[k - 1]!, path[k]!, section, opts);
  }
  return kept;
}
