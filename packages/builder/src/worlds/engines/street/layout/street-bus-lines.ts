// The way a bus is drawn on: its line as the session knows it, piece by piece, beside the same way driven with both axles
// on the street (`city-bus-lines.ts`). The session keeps its own coarse line, so its timetable does not change.
export type LinePose = readonly [x: number, z: number, heading: number];
/** A straight piece of the session's line from its first point on, and the poses driven there by the share of it. */
export interface BusLinePiece { readonly x: number; readonly z: number; readonly poses: readonly (readonly [share: number, x: number, z: number, heading: number])[] }

export interface BusLine {
  readonly length: number;
  /** How far along the line a bus of the session is, near `last` where it passes a place twice. */
  find(x: number, z: number, heading: number, last?: number): number;
  /** The driven pose at a distance; the line closes on itself. */
  at(distance: number): LinePose;
}

const CELL = 12, AGAINST = 1.5, turned = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Lines as `id:piece|piece`, `;` between them: a step to the piece's first point, then share, step and heading of each pose,
 * in hundredths of a scene unit and thousandths. */
export function packBusLines(lines: ReadonlyMap<string, readonly BusLinePiece[]>): string {
  return Array.from(lines, ([id, pieces]) => {
    let ox = 0, oz = 0, px = 0, pz = 0;
    return `${id}:${pieces.map((piece) => {
      const X = Math.round(piece.x * 100), Z = Math.round(piece.z * 100), out = [X - ox, Z - oz];
      ox = X; oz = Z;
      for (const [f, x, z, h] of piece.poses) {
        const x2 = Math.round(x * 100), z2 = Math.round(z * 100);
        out.push(Math.round(f * 1000), x2 - px, z2 - pz, Math.round(turned(0, h) * 1000)); px = x2; pz = z2;
      }
      return out.join(",");
    }).join("|")}`;
  }).join(";");
}

export function readBusLines(text: string): ReadonlyMap<string, BusLine> {
  return new Map(text.split(";").filter(Boolean).map((line) => {
    const cut = line.lastIndexOf(":");
    let ox = 0, oz = 0, px = 0, pz = 0;
    return [line.slice(0, cut), busLine(line.slice(cut + 1).split("|").map((piece) => {
      const [dx = 0, dz = 0, ...n] = piece.split(",").map(Number), poses: [number, number, number, number][] = [];
      ox += dx; oz += dz;
      for (let i = 0; i + 3 < n.length; i += 4) poses.push([n[i]! / 1000, (px += n[i + 1]!) / 100, (pz += n[i + 2]!) / 100, n[i + 3]! / 1000]);
      return { x: ox / 100, z: oz / 100, poses };
    }))] as const;
  }));
}

/** The last piece only ends the line. */
export function busLine(pieces: readonly BusLinePiece[]): BusLine {
  const starts = [0], grid = new Map<number, number[]>(), key = (cx: number, cz: number): number => (cx + 4096) * 8192 + cz + 4096;
  for (let i = 0; i + 1 < pieces.length; i++) {
    const a = pieces[i]!, b = pieces[i + 1]!;
    starts.push(starts[i]! + Math.hypot(b.x - a.x, b.z - a.z));
    for (let cx = Math.floor(Math.min(a.x, b.x) / CELL) - 1; cx <= Math.floor(Math.max(a.x, b.x) / CELL) + 1; cx++) {
      for (let cz = Math.floor(Math.min(a.z, b.z) / CELL) - 1; cz <= Math.floor(Math.max(a.z, b.z) / CELL) + 1; cz++) {
        const list = grid.get(key(cx, cz));
        if (list) list.push(i); else grid.set(key(cx, cz), [i]);
      }
    }
  }
  const length = starts[starts.length - 1]!;
  return {
    length,
    find(x, z, heading, last) {
      const c = Math.cos(heading), s = Math.sin(heading);
      let best = Infinity, d = 0;
      for (const i of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? pieces.keys()) {
        const a = pieces[i]!, b = pieces[i + 1];
        if (!b) continue;
        const dx = b.x - a.x, dz = b.z - a.z, long = Math.hypot(dx, dz) || 1, on = Math.max(0, Math.min(long, ((x - a.x) * dx + (z - a.z) * dz) / long)), at = starts[i]! + on;
        const score = Math.hypot(x - a.x - dx * on / long, z - a.z - dz * on / long) + AGAINST * (1 - (dx * c + dz * s) / long) + (last === undefined ? 0 : Math.min(20, Math.abs(at - last)) * .03);
        if (score < best) { best = score; d = at; }
      }
      return d;
    },
    at(distance) {
      const d = ((distance % length) + length) % length;
      let lo = 0, hi = starts.length - 2;
      while (lo < hi) { const mid = (lo + hi + 1) >>> 1; if (starts[mid]! <= d) lo = mid; else hi = mid - 1; }
      const { poses } = pieces[lo]!, f = (d - starts[lo]!) / (starts[lo + 1]! - starts[lo]! || 1);
      let k = 0;
      while (k + 2 < poses.length && poses[k + 1]![0] <= f) k++;
      const a = poses[k]!, b = poses[k + 1] ?? a, g = Math.max(0, Math.min(1, (f - a[0]) / (b[0] - a[0] || 1)));
      return [a[1] + (b[1] - a[1]) * g, a[2] + (b[2] - a[2]) * g, a[3] + turned(a[3], b[3]) * g];
    },
  };
}
