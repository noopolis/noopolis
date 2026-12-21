// The facade buffer draws a wall panel as two triangles, or one when an end tapers to a point.
// Read their shared diagonal rather than assuming a fixed number of vertices per panel.
import { facadeFloats } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";

interface Panel { p: Point2; r: Point2; lo: [number, number]; hi: [number, number] }

export function wallPanels(data: Float32Array, from = 0, to = data.length / facadeFloats): Panel[] {
  const pos = (i: number): Point2 => [data[i * facadeFloats]!, data[i * facadeFloats + 2]!];
  const y = (i: number) => data[i * facadeFloats + 1]!;
  const same = (i: number, j: number) => [0, 1, 2].every(k => data[i * facadeFloats + k] === data[j * facadeFloats + k]);
  const out: Panel[] = [];
  for (let v = from; v < to; v += 3) {
    const p = pos(v), r = pos(v + 1), end = pos(v + 2);
    const first = end[0] === r[0] && end[1] === r[1];
    const pair = first && v + 5 < to && same(v, v + 3) && same(v + 2, v + 4);
    out.push({ p, r, lo: [y(v), y(v + 1)], hi: [y(pair ? v + 5 : first ? v : v + 2), y(first ? v + 2 : v + 1)] });
    if (pair) v += 3;
  }
  return out;
}
