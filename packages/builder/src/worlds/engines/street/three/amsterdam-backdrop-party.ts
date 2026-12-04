// Party walls of the Amsterdam backdrop: which stretches of a footprint edge a neighbouring building runs along.
// Neighbours share an edge exactly or only in part (one side of a T-junction), so an edge is matched against every
// other building's edge that lies on the same line facing the other way.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";

interface Edge<T> { owner: T; a: Point2; b: Point2 }
// A stretch [from, to] of an edge, as fractions of its length, and the neighbour along it (if any).
export interface Stretch<T> { from: number; to: number; neighbour?: T }

const CELL = 6, ON_LINE = 0.06, ANTIPARALLEL = -0.995, MIN_SHARE = 0.02;

export class PartyWalls<T> {
  private readonly cells = new Map<number, Edge<T>[]>();

  add(owner: T, rings: readonly (readonly Point2[])[]): void {
    for (const ring of rings)
      for (let i = 0; i < ring.length; i++) {
        const edge: Edge<T> = { owner, a: ring[i]!, b: ring[(i + 1) % ring.length]! };
        this.visit(edge.a, edge.b, (key) => {
          const list = this.cells.get(key);
          if (list) list.push(edge);
          else this.cells.set(key, [edge]);
        });
      }
  }

  // The stretches of the edge a→b of `owner`, in order, each with the tallest neighbour `height` finds along it.
  stretches(owner: T, a: Point2, b: Point2, height: (neighbour: T, at: Point2) => number): Stretch<T>[] {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length < 1e-6) return [];
    const ux = dx / length, uz = dz / length;
    const shares: Stretch<T>[] = [], seen = new Set<Edge<T>>();
    this.visit(a, b, (key) => {
      for (const edge of this.cells.get(key) ?? []) {
        if (edge.owner === owner || seen.has(edge)) continue;
        seen.add(edge);
        const ex = edge.b[0] - edge.a[0], ez = edge.b[1] - edge.a[1], el = Math.hypot(ex, ez);
        if (el < 1e-6 || (ex * ux + ez * uz) / el > ANTIPARALLEL) continue;
        const across = (p: Point2): number => Math.abs((p[0] - a[0]) * uz - (p[1] - a[1]) * ux);
        if (across(edge.a) > ON_LINE || across(edge.b) > ON_LINE) continue;
        const along = (p: Point2): number => ((p[0] - a[0]) * ux + (p[1] - a[1]) * uz) / length;
        const from = Math.max(0, along(edge.b)), to = Math.min(1, along(edge.a));
        if ((to - from) * length > MIN_SHARE) shares.push({ from, to, neighbour: edge.owner });
      }
    });
    if (!shares.length) return [{ from: 0, to: 1 }];
    const cuts = [...new Set([0, 1, ...shares.flatMap((s) => [s.from, s.to])])].sort((x, y) => x - y);
    const result: Stretch<T>[] = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const from = cuts[i]!, to = cuts[i + 1]!, mid = (from + to) / 2;
      if ((to - from) * length < 1e-4) continue;
      const at: Point2 = [a[0] + dx * mid, a[1] + dz * mid];
      let best: T | undefined, top = -Infinity;
      for (const share of shares)
        if (share.from <= mid && share.to >= mid && share.neighbour !== undefined) {
          const h = height(share.neighbour, at);
          if (h > top) [best, top] = [share.neighbour, h];
        }
      result.push(best === undefined ? { from, to } : { from, to, neighbour: best });
    }
    return result;
  }

  private visit(a: Point2, b: Point2, each: (key: number) => void): void {
    const i0 = Math.floor((Math.min(a[0], b[0]) - ON_LINE) / CELL), i1 = Math.floor((Math.max(a[0], b[0]) + ON_LINE) / CELL);
    const j0 = Math.floor((Math.min(a[1], b[1]) - ON_LINE) / CELL), j1 = Math.floor((Math.max(a[1], b[1]) + ON_LINE) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) each((i + 1024) * 4096 + j + 1024);
  }
}
