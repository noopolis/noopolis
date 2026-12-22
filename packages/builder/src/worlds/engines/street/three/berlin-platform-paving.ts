import { Surface, surfaceOf, type SurfaceId } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { MapCover } from "../layout/city-map-data.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { signedArea } from "../layout/city-map-clip.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { hashOf, rgb, type BackdropSink, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import { jitter, lerp2 } from "./city-detail-parts.ts";
import { Layer } from "./city-ground-layers.ts";
import { EAST, metres, stationPoint, stationYaw, WEST } from "./berlin-friedrichstrasse.ts";

const STONE = rgb("#797e7e"), REPAIR = rgb("#6c716f"), LIP = rgb("#a7aaa6"), NOSING = rgb("#c0c1bb");
const GUIDE = rgb("#484c4b"), BORDER = rgb("#514e46"), FRAME = rgb("#88847a"), SLOT = rgb("#3b3c39");

// In the sheltered hall, individual stones weather differently. Inset the
// worn face from the shader's 60 cm grid to keep a narrow, darker mortar joint.
// Leave cut stones to the continuous base material around stair and lift wells.
function wornStone(ground: GroundSink, cover: MapCover, y: number): void {
  const size = metres(0.6), c = Math.cos(stationYaw), s = Math.sin(stationYaw);
  const [x0, , z0] = stationPoint(0, 0, 0);
  const offsetU = (x0 * c + z0 * s) / size, offsetV = (z0 * c - x0 * s) / size;
  const [outer, ...wells] = cover.rings;
  const corners = new Set(wells.flat().map(([x, z]) =>
    Math.floor((x * c + z * s) / size) * 4096 + Math.floor((z * c - x * s) / size)));
  const inside = (p: Point2) => pointInRing(p, outer!) && !wells.some(ring => pointInRing(p, ring));
  for (let i = Math.ceil(offsetU + WEST / 0.6); i < offsetU + EAST / 0.6; i++) {
    for (let j = Math.floor(offsetV); j < offsetV + 21; j++) {
      if (corners.has(i * 4096 + j)) continue;
      const seed = hashOf(i * 103 + j);
      const face = (a: number, b: number): Point2 =>
        [size * ((i + a) * c - (j + b) * s), size * ((i + a) * s + (j + b) * c)];
      const pad = 0.008 + (seed % 4) * 0.001;
      const p = [face(pad, pad), face(1 - pad, pad), face(1 - pad, 1 - pad), face(pad, 1 - pad)];
      if (!p.every(inside)) continue;
      const paint = jitter(seed % 19 ? STONE : REPAIR, seed, 0.072);
      const surface = seed % 5 ? Surface.asphalt : Surface.plain;
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [x, z] = p[k]!;
        ground.vertex(Layer.paint, x, y, z, jitter(paint, hashOf(seed + k), 0.055), surface);
      }
    }
  }
}

// The final paving layer uses the same filtered stone, wear and joints as the
// streets. The viaduct stays solid when the detail tile leaves the view.
export function islandPaving(ground: GroundSink, cover: MapCover): void {
  const ring = cover.rings[0]!, y = VIADUCT_TRACK_Y + PLATFORM_OVER_TRACK + 0.002;
  ground.polygon(Layer.paint, cover.rings, y, STONE, surfaceOf(Surface.slabs, stationYaw));
  wornStone(ground, cover, y);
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
  band(0, 0.19, NOSING, Surface.kerb);
  band(0.19, 0.84, LIP, Surface.coping);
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
    const count = Math.max(1, Math.round(run / metres(3.6)));
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      for (let j = -1; j <= 1; j++) {
        const start = t + j * metres(0.055) / run;
        strip(start, start + metres(0.024) / run, 0.1, y + 0.0032, FRAME);
      }
    }
  }
}
