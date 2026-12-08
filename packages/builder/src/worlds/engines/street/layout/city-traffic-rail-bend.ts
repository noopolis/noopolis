// Adds corners on a walk chord that runs along the rails, so the path follows the bed
// instead of cutting the bend. The original ends stay put, so crossings still meet.
import { pointBesideRail } from "./city-map-rail-walk.ts";
import type { SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";

interface BendNav { nodes: number[][]; links: unknown[][] }

function part(from: number, to: number, section: string | undefined, options: { classes: string[]; lanes?: number }): unknown[] {
  return section ? [from, to, section, options] : [from, to, options];
}

function clips(obstacles: SidewalkObstacles, ax: number, az: number, bx: number, bz: number): boolean {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
  const steps = Math.max(2, Math.ceil(len));
  for (let s = 1; s < steps; s++) {
    const x = ax + dx * (s / steps), z = az + dz * (s / steps);
    const rail = obstacles.nearestRail(x, z);
    if (!rail || rail.dist >= rail.half) continue;
    if (Math.abs((dx * rail.dx + dz * rail.dz) / len) >= 0.72) return true;
  }
  return false;
}

export function bendClippingWalkLinks(nav: BendNav, linked: Set<string>, obstacles: SidewalkObstacles): void {
  const kept: unknown[][] = [];
  const add = (from: number, to: number, section: string | undefined, opts: { classes: string[]; lanes?: number }): void => {
    const key = `${from}>${to}`;
    if (from === to || linked.has(key)) return;
    linked.add(key);
    kept.push(part(from, to, section, opts));
  };
  const bend = (from: number, to: number, section: string | undefined, opts: { classes: string[]; lanes?: number }, depth: number): void => {
    const a = nav.nodes[from], b = nav.nodes[to];
    if (!a || !b || depth > 5) { add(from, to, section, opts); return; }
    const ax = a[0] ?? 0, az = a[2] ?? 0, bx = b[0] ?? 0, bz = b[2] ?? 0;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.35 || !clips(obstacles, ax, az, bx, bz)) { add(from, to, section, opts); return; }
    const steps = Math.max(2, Math.ceil(len));
    let at: [number, number] | undefined;
    let best = 0;
    for (let s = 1; s < steps; s++) {
      const sample: [number, number] = [ax + (bx - ax) * (s / steps), az + (bz - az) * (s / steps)];
      const rail = obstacles.nearestRail(sample[0], sample[1]);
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
    if (!at || best < 0.25) { add(from, to, section, opts); return; }
    const id = nav.nodes.length;
    nav.nodes.push([at[0], a[1] ?? 0, at[1], 0]);
    bend(from, id, section, opts, depth + 1);
    bend(id, to, section, opts, depth + 1);
  };
  for (const link of nav.links) {
    const row = link as unknown[];
    const from = row[0], to = row[1];
    if (typeof from !== "number" || typeof to !== "number") { kept.push(row); continue; }
    const third = row[2], fourth = row[3];
    const section = typeof third === "string" ? third : undefined;
    const options = (typeof third === "object" && third ? third : fourth) as { classes?: string[]; lanes?: number } | undefined;
    const classes = options?.classes ?? [];
    const walk = classes.includes("w") || (section?.startsWith("walk/") ?? false);
    const opts = { classes: classes.length ? [...classes] : ["w", "x"], ...(options?.lanes ? { lanes: options.lanes } : {}) };
    if (!walk) { kept.push(row); continue; }
    linked.delete(`${from}>${to}`);
    bend(from, to, section, opts, 0);
  }
  nav.links = kept;
}
