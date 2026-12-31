// Around an accident the queue reaches back to the crossings behind it. A driver who sees no room beyond a crossing waits
// before it, on green too, so the cars of the other streets are not locked in and the jam dissolves.
import type { RoadSpot } from "./street-box-overlap.ts";
import type { RoadDrivers } from "./street-drive.ts";
import type { ViewRoadRoute } from "./street-route-loops.ts";

/** How long after the last closure drivers still take this care, seconds. */
const AFTER_S = 240;
const SEES_M = 15, STEP_M = 2, JOIN_M = 10, LINE_M = 25, CELL = 8;

/** A stretch of a route that others cross, and where a car waits before it. */
interface Crossing { readonly from: number; readonly to: number }
const cells = new WeakMap<readonly ViewRoadRoute[], Map<number, number[]>>();
const crossings = new WeakMap<ViewRoadRoute, readonly Crossing[]>();
const key = (x: number, z: number): number => Math.floor(x / CELL) * 0x100000 + Math.floor(z / CELL);

function eachCell(p: Float32Array, i: number, visit: (cell: number) => void): void {
  const x0 = Math.min(p[i * 2]!, p[i * 2 + 2]!), x1 = Math.max(p[i * 2]!, p[i * 2 + 2]!), z0 = Math.min(p[i * 2 + 1]!, p[i * 2 + 3]!), z1 = Math.max(p[i * 2 + 1]!, p[i * 2 + 3]!);
  for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) visit(key(x * CELL, z * CELL));
}

function crossingsOf(route: ViewRoadRoute, routes: readonly ViewRoadRoute[], metre: number): readonly Crossing[] {
  const known = crossings.get(route);
  if (known) return known;
  let grid = cells.get(routes);
  if (!grid) {
    cells.set(routes, (grid = new Map()));
    for (const [r, { points }] of routes.entries()) for (let i = 0; i + 3 < points.length; i += 2) eachCell(points, i / 2, (cell) => {
      const list = grid!.get(cell);
      if (list) list.push(r, i); else grid!.set(cell, [r, i]);
    });
  }
  const p = route.points, met = new Set<number>();
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i]!, az = p[i + 1]!, ux = p[i + 2]! - ax, uz = p[i + 3]! - az, long = Math.hypot(ux, uz);
    if (long > 1e-6) eachCell(p, i / 2, (cell) => {
      const list = grid!.get(cell)!;
      for (let n = 0; n < list.length; n += 2) {
        const q = routes[list[n]!]!.points, j = list[n + 1]!, vx = q[j + 2]! - q[j]!, vz = q[j + 3]! - q[j + 1]!, turn = ux * vz - uz * vx;
        if (Math.abs(turn) < .5 * long * Math.hypot(vx, vz)) continue;
        const wx = q[j]! - ax, wz = q[j + 1]! - az, f = (wx * vz - wz * vx) / turn, g = (wx * uz - wz * ux) / turn;
        if (f >= 0 && f <= 1 && g >= 0 && g <= 1) met.add(route.cumLen[i / 2]! + f * long);
      }
    });
  }
  const out: { from: number; to: number }[] = [];
  for (const d of [...met].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && d - last.to < JOIN_M * metre) last.to = d; else out.push({ from: d, to: d });
  }
  crossings.set(route, out);
  return out;
}

/** The way to the place before the next crossing if a car stands just beyond it, Infinity while there is room. */
export function keepClear(
  drivers: RoadDrivers, route: ViewRoadRoute, routes: readonly ViewRoadRoute[], dist: number, long: number,
  at: (dist: number) => RoadSpot, metre: number, scale: number, tickSeconds: number,
): number {
  const closed = drivers.closedAt?.(), now = drivers.atTick();
  if (closed === undefined || now === undefined || (now - closed) * tickSeconds > AFTER_S || !drivers.near) return Infinity;
  for (const { from, to } of crossingsOf(route, routes, metre)) {
    if (from < dist || from - dist > (SEES_M + LINE_M) * metre) continue;
    const light = route.signals.find(s => s.dist <= from && s.dist > from - LINE_M * metre);
    const line = light ? light.dist - 1.45 * scale - .02 : from - long / 2 - 2 * metre, left = line - dist, past = to + long * 1.5 + 2 * metre;
    if (left < -.2 || left > SEES_M * metre || past >= route.length) continue;
    const [mx, , mz] = at((from + past) / 2);
    const standing = drivers.near(mx, mz, (past - from) / 2 + 4 * metre).filter(b => !b.hidden && !b.passable && b.speed < .2 && b.turn !== -1);
    if (standing.length) for (let d = from; d <= past; d += STEP_M * metre) {
      const [x, , z, h] = at(d), c = Math.cos(h), s = Math.sin(h);
      if (standing.some(b => {
        const dx = x - b.x, dz = z - b.z;
        return c * b.cos + s * b.sin > .5 && Math.abs(dx * b.cos + dz * b.sin) < b.long + metre && Math.abs(-dx * b.sin + dz * b.cos) < b.wide + .5 * metre;
      })) return Math.max(0, left);
    }
  }
  return Infinity;
}
