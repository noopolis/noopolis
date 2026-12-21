import { Surface, surfaceOf, type SurfaceId } from "../../../shared/three/index.ts";
import type { MapCover } from "../layout/city-map-data.ts";
import { signedArea } from "../layout/city-map-clip.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { rgb, type BackdropSink, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import { lerp2 } from "./city-detail-parts.ts";
import { Layer } from "./city-ground-layers.ts";
import { metres, stationYaw } from "./berlin-friedrichstrasse.ts";

const STONE = rgb("#898d8b"), LIP = rgb("#afb0aa"), NOSING = rgb("#e3ddcf");
const GUIDE = rgb("#484c4b"), BORDER = rgb("#514e46"), FRAME = rgb("#88847a"), SLOT = rgb("#3b3c39");

// The final paving layer uses the same filtered stone, wear and joints as the
// streets. The viaduct stays solid when the detail tile leaves the view.
export function islandPaving(ground: GroundSink, cover: MapCover): void {
  const ring = cover.rings[0]!, y = VIADUCT_TRACK_Y + PLATFORM_OVER_TRACK + 0.002;
  ground.polygon(Layer.paint, cover.rings, y, STONE, surfaceOf(Surface.slabs, stationYaw));
  const inward = Math.sign(signedArea(ring));
  const band = (from: number, to: number, color: Rgb, surface: SurfaceId): void => {
    const [left, right] = ribbonEdges(ring, metres((to - from) / 2), inward * metres((to + from) / 2), true);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      // Only the two long faces are boarding edges.
      if (Math.abs(Math.cos(angle - stationYaw)) < 0.8) continue;
      const l = left[i]!, r = right[i]!, m = left[i + 1]!, n = right[i + 1]!;
      ground.quad(Layer.paint, [l[0], y, l[1]], [m[0], y, m[1]], [n[0], y, n[1]], [r[0], y, r[1]], color, surfaceOf(surface, angle));
    }
  };
  band(0, 0.19, NOSING, Surface.coping);
  band(0.19, 0.84, LIP, Surface.slabs);
  band(0.84, 0.86, BORDER, Surface.plain);
  // Fluted 40 cm units, with the six grooves running parallel to the trains.
  band(0.86, 1.18, GUIDE, Surface.vereda);
  band(1.18, 1.2, BORDER, Surface.plain);
}

// Slotted channel just inboard of the edge stones. Keep the grate flush and
// give its bars real width only where a close observer can resolve them.
export function islandDrains(sink: BackdropSink, cover: MapCover, y: number): void {
  const ring = cover.rings[0]!, inward = Math.sign(signedArea(ring));
  const [left, right] = ribbonEdges(ring, metres(0.052), inward * metres(0.51), true);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    if (Math.abs(Math.cos(Math.atan2(b[1] - a[1], b[0] - a[0]) - stationYaw)) < 0.8) continue;
    const run = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const strip = (t0: number, t1: number, inset: number, h: number, color: Rgb): void => {
      const point = (t: number, f: number) => {
        const [x, z] = lerp2(lerp2(left[i]!, left[i + 1]!, t), lerp2(right[i]!, right[i + 1]!, t), f);
        return [x, h, z] as const;
      };
      sink.quad(point(t0, inset), point(t1, inset), point(t1, 1 - inset), point(t0, 1 - inset), color);
    };
    strip(0, 1, 0, y + 0.002, FRAME);
    strip(0, 1, 0.2, y + 0.0026, SLOT);
    const count = Math.max(1, Math.round(run / metres(2.4)));
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      for (let j = -3; j <= 3; j++) {
        const start = t + j * metres(0.055) / run;
        strip(start, start + metres(0.024) / run, 0.1, y + 0.0032, FRAME);
      }
    }
  }
}
