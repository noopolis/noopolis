// Amsterdammertjes: the slim red-brown bollards that line the kerbs of Amsterdam's old streets, a short step in
// from the carriageway, in evenly spaced rows along each run of kerb the detail draws.
import type { Point2 } from "../../../shared/layout/index.ts";
import { wallLight, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { lerp2 } from "./city-detail-parts.ts";
import { emitAmsterdamStreetProp } from "./city-street-props.ts";
import { streetProp } from "./street-kit.ts";

// About 3 m apart and 25 cm in from the kerb's edge; a run shorter than one gap gets none.
export const BOLLARD_GAP = 1.2;
const INSET = 0.1;
// A post a little narrower at its head, about 90 cm tall, its top in the cap's colour: five quads, no more.
const FOOT = 0.028, HEAD = 0.02, HEIGHT = 0.34;

/** Whether a city lines its street kerbs with bollards: Amsterdam's ordinary streets. */
export function linesKerbs(city: string, kind: string): boolean {
  return city === "amsterdam" && kind === "street";
}

// How far round its centre a post must find open ground: its own radius and a little more.
const CLEAR = 0.08;

/** A row of bollards along the kerb run a to b, set in toward `inward` (any point on the sidewalk side). Where a narrow
 * street's kerb runs into a building (`walled`), the post there is left out so it never stands in a room. */
export function kerbBollards(sink: BackdropSink, a: Point2, b: Point2, inward: Point2, y: number, body: Rgb, cap: Rgb,
  walled: (x: number, z: number) => boolean = () => false): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz), count = Math.floor(length / BOLLARD_GAP);
  if (count < 1) return 0;
  const mid = lerp2(a, b, 0.5), ux = dx / length, uz = dz / length;
  const side = Math.sign((inward[0] - mid[0]) * -uz + (inward[1] - mid[1]) * ux) || 1;
  const nx = -uz * side * INSET, nz = ux * side * INSET, yaw = Math.atan2(dz, dx);
  for (let j = 0; j < count; j++) {
    const p = lerp2(a, b, (j + 0.5) / count), x = p[0] + nx, z = p[1] + nz;
    if ([[0, 0], [CLEAR, 0], [-CLEAR, 0], [0, CLEAR], [0, -CLEAR]].some(([ox, oz]) => walled(x + ox!, z + oz!))) continue;
    if (emitAmsterdamStreetProp(sink, "street-bollard", x, y, z, yaw)) continue;
    if (!streetProp(sink, "bollard", x, y, z, yaw, HEIGHT / .84)) post(sink, x, y, z, Math.cos(yaw), Math.sin(yaw), body, cap);
  }
  return count;
}

function post(sink: BackdropSink, x: number, y: number, z: number, c: number, s: number, body: Rgb, cap: Rgb): void {
  const at = (a: number, b: number, h: number, r: number): Point3 => [x + (c * a - s * b) * r, h, z + (s * a + c * b) * r];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const, top = y + HEIGHT;
  sink.quad(...corners.map(([a, b]) => at(a, b, top, HEAD)) as [Point3, Point3, Point3, Point3], cap);
  for (let i = 0; i < 4; i++) {
    const [a0, b0] = corners[i]!, [a1, b1] = corners[(i + 1) % 4]!;
    const na = b1 - b0, nb = a0 - a1, length = Math.hypot(na, nb);
    sink.quad(at(a0, b0, y, FOOT), at(a1, b1, y, FOOT), at(a1, b1, top, HEAD), at(a0, b0, top, HEAD), body,
      wallLight((c * na - s * nb) / length, (s * na + c * nb) / length));
  }
}
