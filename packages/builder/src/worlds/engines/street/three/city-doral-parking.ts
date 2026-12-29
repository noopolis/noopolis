import { GROUND_Y } from "../layout/city-map-levels.ts";
import { Surface, surfaceOf } from "../../../shared/three/index.ts";
import { Layer } from "./city-ground-layers.ts";
import { rgb, type BackdropSink, type GroundSink } from "./city-backdrop-sink.ts";

// The measured bays own their paint. A second grid here would extend beyond the asphalt.
export function drawDoralCarParks(
  _sink: BackdropSink,
  ground: GroundSink,
  sq: readonly [number, number, number, number],
): void {
  const yPaint = GROUND_Y + 0.024;
  // Subtle darker worn asphalt wheel-track bands along the main parking aisles & NW 87th Ave travel lanes.
  // Clipped cleanly north of the small retention lake (z <= 25.0, lake starts at z=32.4) so nothing crosses water!
  const wearCol = rgb("#7e7d78");
  const wearBands: readonly (readonly [number, number, number, number])[] = [
    [-108.5, -106.5, -12, 25], [-99.8, -97.8, -12, 26], [-91.0, -89.0, -12, 28],
    [-82.4, -81.0, -40, 128], [-78.8, -77.4, -40, 128],
  ];
  for (const [wx0, wx1, wz0, wz1] of wearBands) {
    const a = Math.max(wx0, sq[0]), b = Math.min(wx1, sq[1]);
    const c = Math.max(wz0, sq[2]), d = Math.min(wz1, sq[3]);
    if (b - a < 0.2 || d - c < 0.2) continue;
    ground.quad(Layer.paint, [a, yPaint - 0.004, c], [b, yPaint - 0.004, c], [b, yPaint - 0.004, d], [a, yPaint - 0.004, d], wearCol, surfaceOf(Surface.asphalt, 0));
  }
}
