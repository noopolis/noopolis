// Party walls of the Amsterdam backdrop: which stretches of a footprint edge a neighbouring building runs along.
// Neighbours share an edge exactly or only in part (one side of a T-junction), so an edge is matched against every
// other building's edge that lies on the same line facing the other way. Parts of one mapped building (a church's
// nave, aisles and towers) may also overlap, their walls on the same line facing the same way: such a twin wall is
// reported so only one of the two draws there.
import type { Point2 } from "../../../shared/layout/index.ts";

interface Edge<T> { owner: T; group: number; a: Point2; b: Point2 }
// A stretch [from, to] of an edge, as fractions of its length, the neighbour along it and the twin over it (if any).
export interface Stretch<T> { from: number; to: number; neighbour?: T; twin?: T }

const CELL = 6, ON_LINE = 0.06, ANTIPARALLEL = -0.995, MIN_SHARE = 0.02;

export class PartyWalls<T> {
  private readonly cells = new Map<number, Edge<T>[]>();

  // A building's rings; `group` names the mapped building whose parts may overlap it (-1 for none).
  add(owner: T, rings: readonly (readonly Point2[])[], group = -1): void {
    for (const ring of rings)
      for (let i = 0; i < ring.length; i++) {
        const edge: Edge<T> = { owner, group, a: ring[i]!, b: ring[(i + 1) % ring.length]! };
        this.visit(edge.a, edge.b, (key) => {
          const list = this.cells.get(key);
          if (list) list.push(edge);
          else this.cells.set(key, [edge]);
        });
      }
  }

  // The stretches of the edge a→b of `owner` (in `group`), in order, each with the tallest neighbour and the
  // tallest twin `height` finds along it.
  stretches(owner: T, a: Point2, b: Point2, height: (neighbour: T, at: Point2) => number, group = -1): Stretch<T>[] {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length < 1e-6) return [];
    const ux = dx / length, uz = dz / length;
    const shares: { from: number; to: number; other: T; twin: boolean }[] = [], seen = new Set<Edge<T>>();
    this.visit(a, b, (key) => {
      for (const edge of this.cells.get(key) ?? []) {
        if (edge.owner === owner || seen.has(edge)) continue;
        seen.add(edge);
        const ex = edge.b[0] - edge.a[0], ez = edge.b[1] - edge.a[1], el = Math.hypot(ex, ez), dot = el < 1e-6 ? 0 : (ex * ux + ez * uz) / el;
        const twin = group >= 0 && edge.group === group && dot > -ANTIPARALLEL;
        if (dot > ANTIPARALLEL && !twin) continue;
        const across = (p: Point2): number => (p[0] - a[0]) * uz - (p[1] - a[1]) * ux;
        const along = (p: Point2): number => ((p[0] - a[0]) * ux + (p[1] - a[1]) * uz) / length;
        const [p, q] = twin ? [edge.a, edge.b] : [edge.b, edge.a], tp = along(p), tq = along(q);
        const from = Math.max(0, tp), to = Math.min(1, tq);
        if ((to - from) * length <= MIN_SHARE) continue;
        // Only the stretch both edges cover must lie on the line: a long edge a little askew still runs along a short one.
        const on = (t: number): Point2 => { const k = (t - tp) / (tq - tp); return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; };
        const start = across(on(from)), end = across(on(to));
        if (Math.abs(start) > ON_LINE || Math.abs(end) > ON_LINE) continue;
        // A near-parallel edge entirely outside this wall cannot cover it. Clipping
        // to the other roof across the gap would expose the inside of both houses.
        // Mapped parts are subdivisions of an outline. Their seams still need the
        // full tolerance, including where a row of parts faces another building.
        if (group < 0 && edge.group < 0 && Math.min(start, end) > 1e-4) continue;
        shares.push({ from, to, other: edge.owner, twin });
      }
    });
    if (!shares.length) return [{ from: 0, to: 1 }];
    const cuts = [...new Set([0, 1, ...shares.flatMap((s) => [s.from, s.to])])].sort((x, y) => x - y);
    const result: Stretch<T>[] = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const from = cuts[i]!, to = cuts[i + 1]!, mid = (from + to) / 2;
      if ((to - from) * length < 1e-4) continue;
      const at: Point2 = [a[0] + dx * mid, a[1] + dz * mid];
      const stretch: Stretch<T> = { from, to }, tops = [-Infinity, -Infinity];
      for (const share of shares)
        if (share.from <= mid && share.to >= mid) {
          const h = height(share.other, at), slot = share.twin ? 1 : 0;
          if (h <= tops[slot]!) continue;
          tops[slot] = h;
          stretch[share.twin ? "twin" : "neighbour"] = share.other;
        }
      result.push(stretch);
    }
    return result;
  }

  // Whether another building's wall passes within ON_LINE of q (a neighbour meeting `owner` at a corner only).
  touches(owner: T, q: Point2): boolean {
    let near = false;
    this.visit(q, q, (key) => {
      for (const { owner: other, a, b } of this.cells.get(key) ?? []) {
        if (near || other === owner) continue;
        const ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * ex + (q[1] - a[1]) * ez) / (ex * ex + ez * ez || 1)));
        near = Math.hypot(a[0] + ex * t - q[0], a[1] + ez * t - q[1]) <= ON_LINE;
      }
    });
    return near;
  }

  // The cells within ON_LINE of the segment a→b: per column of cells, the rows the segment crosses there. A long
  // askew edge's box holds many cells it never comes near, and every edge is indexed and looked up this way.
  private visit(a: Point2, b: Point2, each: (key: number) => void): void {
    const minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0]), dx = b[0] - a[0], dz = b[1] - a[1];
    const i0 = Math.floor((minX - ON_LINE) / CELL), i1 = Math.floor((maxX + ON_LINE) / CELL);
    for (let i = i0; i <= i1; i++) {
      // The stretch of the segment whose x lies within ON_LINE of this column, and its z extent there.
      const x0 = Math.max(minX, i * CELL - ON_LINE), x1 = Math.min(maxX, (i + 1) * CELL + ON_LINE);
      let z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
      if (Math.abs(dx) > 1e-9) {
        const za = a[1] + dz * (x0 - a[0]) / dx, zb = a[1] + dz * (x1 - a[0]) / dx;
        z0 = Math.min(za, zb); z1 = Math.max(za, zb);
      }
      const j0 = Math.floor((z0 - ON_LINE) / CELL), j1 = Math.floor((z1 + ON_LINE) / CELL);
      for (let j = j0; j <= j1; j++) each((i + 1024) * 4096 + j + 1024);
    }
  }
}
