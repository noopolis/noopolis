import { Surface, surfaceOf, type SurfaceId } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { MapCover } from "../layout/city-map-data.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { signedArea } from "../layout/city-map-clip.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { rgb, type BackdropSink, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import { lerp2 } from "./city-detail-parts.ts";
import { Layer } from "./city-ground-layers.ts";
import { EAST, metres, stationPoint, stationYaw, WEST } from "./berlin-friedrichstrasse.ts";

// Real Friedrichstraße platform granite: cohesive running-bond cut-stone
// flagstones with subtle macro-scale foot-traffic wear, pale concrete coping
// and dark guide strips.
const STONE = rgb("#787c7b"), LIP = rgb("#a9a7a0"), NOSING = rgb("#bebcb4");
const GUIDE = rgb("#4b4f4e"), BORDER = rgb("#454846"), FRAME = rgb("#827f76"), SLOT = rgb("#393b38");

function stoneTone(u: number, v: number): Rgb {
  // Smooth organic weathering over multi-metre spans plus subtle commuter lanes.
  const wave = 0.032 * Math.sin(u * 0.19 + v * 0.31)
    + 0.024 * Math.cos(u * 0.43 - v * 0.57)
    + 0.016 * Math.sin(u * 0.87 + v * 0.92);
  const dA = (v - 3.3) / 1.9, dB = (v - 8.6) / 1.9;
  const laneA = Math.exp(-(dA * dA));
  const laneB = Math.exp(-(dB * dB));
  const wear = -0.062 * Math.max(laneA, laneB);
  const warm = 0.014 * Math.cos(u * 0.13 + v * 0.24);
  const shade = 1 + wave + wear;
  return [
    Math.min(1, Math.max(0, STONE[0] * (shade + warm))),
    Math.min(1, Math.max(0, STONE[1] * shade)),
    Math.min(1, Math.max(0, STONE[2] * (shade - warm))),
  ];
}

// Continuous Surface.ashlar overlay sharing vertices across cells so tonal wear
// flows naturally across staggered cut-stone flagstones with no flat patches.
function weatheredSlabs(ground: GroundSink, cover: MapCover, y: number): void {
  const step = 1.8, c = Math.cos(stationYaw), s = Math.sin(stationYaw);
  const [x0, , z0] = stationPoint(0, 0, 0);
  const [outer, ...wells] = cover.rings;
  const inside = (p: Point2) => pointInRing(p, outer!) && !wells.some(ring => pointInRing(p, ring));
  const surface = surfaceOf(Surface.ashlar, stationYaw);
  const world = (u: number, v: number): Point2 => [x0 + metres(c * u - s * v), z0 + metres(s * u + c * v)];
  for (let u = WEST; u < EAST; u += step) {
    for (let v = 0; v < 12.6; v += step) {
      const p0 = world(u, v), p1 = world(u + step, v);
      const p2 = world(u + step, v + step), p3 = world(u, v + step);
      if (!inside(p0) || !inside(p1) || !inside(p2) || !inside(p3)) continue;
      const c0 = stoneTone(u, v), c1 = stoneTone(u + step, v);
      const c2 = stoneTone(u + step, v + step), c3 = stoneTone(u, v + step);
      const pts: readonly [Point2, Rgb][] = [[p0, c0], [p1, c1], [p2, c2], [p3, c3]];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [pt, col] = pts[k]!;
        ground.vertex(Layer.paint, pt[0], y, pt[1], col, surface);
      }
    }
  }
}

// The final paving layer uses the same filtered stone, wear and joints as the
// streets. The viaduct stays solid when the detail tile leaves the view.
export function islandPaving(ground: GroundSink, cover: MapCover): void {
  const ring = cover.rings[0]!, y = VIADUCT_TRACK_Y + PLATFORM_OVER_TRACK + 0.002;
  ground.polygon(Layer.paint, cover.rings, y, STONE, surfaceOf(Surface.ashlar, stationYaw));
  weatheredSlabs(ground, cover, y);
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
  band(0.84, 0.86, BORDER, Surface.coping);
  // Fluted 40 cm units, with the six grooves running parallel to the trains.
  band(0.86, 1.18, GUIDE, Surface.vereda);
  band(1.18, 1.2, BORDER, Surface.coping);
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
    const count = Math.max(1, Math.round(run / metres(4.8)));
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      for (const j of [-0.6, 0.6]) {
        const start = t + j * metres(0.055) / run;
        strip(start, start + metres(0.024) / run, 0.1, y + 0.0032, FRAME);
      }
    }
  }
}
