// Amsterdammertjes: the slim red-brown bollards that line the kerbs of Amsterdam's old streets, a short step in
// from the carriageway, in evenly spaced rows along each run of kerb the detail draws.
import type { Point2 } from "../../../shared/layout/index.ts";
import type { BackdropSink, Rgb } from "./city-backdrop-sink.ts";
import { block, lerp2 } from "./city-detail-parts.ts";

// About 1.9 m apart and 25 cm in from the kerb's edge; a run shorter than one gap gets none.
export const BOLLARD_GAP = 0.8;
const INSET = 0.1;
const BODY = 0.05, HEIGHT = 0.3, CAP = 0.036, CAP_HEIGHT = 0.04;

/** Whether a city lines its street kerbs with bollards: Amsterdam's ordinary streets. */
export function linesKerbs(city: string, kind: string): boolean {
  return city === "amsterdam" && kind === "street";
}

/** A row of bollards along the kerb run a to b, set in toward `inward` (any point on the sidewalk side). */
export function kerbBollards(sink: BackdropSink, a: Point2, b: Point2, inward: Point2, y: number, body: Rgb, cap: Rgb): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz), count = Math.floor(length / BOLLARD_GAP);
  if (count < 1) return 0;
  const mid = lerp2(a, b, 0.5), ux = dx / length, uz = dz / length;
  const side = Math.sign((inward[0] - mid[0]) * -uz + (inward[1] - mid[1]) * ux) || 1;
  const nx = -uz * side * INSET, nz = ux * side * INSET, yaw = Math.atan2(dz, dx);
  for (let j = 0; j < count; j++) {
    const p = lerp2(a, b, (j + 0.5) / count), x = p[0] + nx, z = p[1] + nz;
    block(sink, x, y, z, BODY, HEIGHT, BODY, body, yaw);
    block(sink, x, y + HEIGHT, z, CAP, CAP_HEIGHT, CAP, cap, yaw);
  }
  return count;
}
