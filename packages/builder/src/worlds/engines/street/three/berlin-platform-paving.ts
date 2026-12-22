import { Surface, surfaceOf, type SurfaceId } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { MapCover } from "../layout/city-map-data.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { signedArea } from "../layout/city-map-clip.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { rgb, type BackdropSink, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import { Layer } from "./city-ground-layers.ts";
import { EAST, metres, stationPoint, stationYaw, WEST } from "./berlin-friedrichstrasse.ts";

// Real Friedrichstraße platform paving: warm beige-grey slabs with thin joints,
// dark grey worn commuter stripes, irregular stains, sun patches, white edge line and ribbed guide.
const STONE = rgb("#736e65"), LIP = rgb("#8a857c"), NOSING = rgb("#9d988e");
const SAFETY_LINE = rgb("#e6e8e2"), GUIDE = rgb("#7e7b74"), BORDER = rgb("#44474b");
const FRAME = rgb("#707376"), HATCH_RIM = rgb("#888c90"), HATCH_SEAM = rgb("#4b4f54");

function stoneTone(u: number, v: number): Rgb {
  // Multi-scale organic grime, distinct dark-grey worn commuter stripes, localized oil/rain stains and warm sun patches.
  const grime = 0.048 * Math.sin(u * 0.19 + v * 0.31)
    + 0.036 * Math.cos(u * 0.47 - v * 0.59)
    + 0.026 * Math.sin(u * 0.97 + v * 1.13);
  // Distinct dark-grey worn walking stripes along Track 6 (v ~ 2.4), Track 5 (v ~ 9.4) and spine circulation (v ~ 5.6).
  const dA = (v - 2.45) / 1.15, dB = (v - 9.35) / 1.15, dC = (v - 5.65) / 0.85;
  const stripe = -0.22 * Math.max(Math.exp(-(dA * dA)), Math.exp(-(dB * dB))) - 0.11 * Math.exp(-(dC * dC));
  // Irregular dark stains near stopping doors, benches, bins and stairwells.
  const stainRaw = Math.sin(u * 0.61 + 0.8) * Math.cos(v * 0.92 - 0.4)
    + 0.65 * Math.sin(u * 1.37 - v * 0.83);
  const stain = stainRaw > 0.72 ? -0.17 * (stainRaw - 0.72) : 0;
  // Warm sunlit pools cast through the glazed skylight bays and south windows onto the beige deck.
  const sunWave = Math.sin(u * 0.42 + v * 0.16) * Math.cos(v * 0.34 - 0.6);
  const sunPatch = sunWave > 0.35 ? 0.18 * (sunWave - 0.35) : 0;
  const warm = 0.020 * Math.cos(u * 0.14 + v * 0.27) + sunPatch * 0.35;
  const shade = 1 + grime + stripe + stain + sunPatch;
  return [
    Math.min(1, Math.max(0, STONE[0] * (shade + warm))),
    Math.min(1, Math.max(0, STONE[1] * (shade + warm * 0.55))),
    Math.min(1, Math.max(0, STONE[2] * (shade - warm * 0.55))),
  ];
}

// Continuous Surface.stationSlabs overlay sharing vertices so worn dark-grey stripes,
// irregular stains and warm sun patches flow naturally across the 50 cm thin-joint slabs.
function weatheredSlabs(ground: GroundSink, cover: MapCover, y: number): void {
  const step = 1.2, c = Math.cos(stationYaw), s = Math.sin(stationYaw);
  const [x0, , z0] = stationPoint(0, 0, 0);
  const [outer, ...wells] = cover.rings;
  const inside = (p: Point2) => pointInRing(p, outer!) && !wells.some(ring => pointInRing(p, ring));
  const surface = surfaceOf(Surface.stationSlabs, stationYaw);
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

// The final paving layer uses the station's thin-joint slabs, edge line and
// ribbed tactile strip. The viaduct stays solid when the detail tile leaves view.
export function islandPaving(ground: GroundSink, cover: MapCover): void {
  const ring = cover.rings[0]!, y = VIADUCT_TRACK_Y + PLATFORM_OVER_TRACK + 0.002;
  ground.polygon(Layer.paint, cover.rings, y, STONE, surfaceOf(Surface.stationSlabs, stationYaw));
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
  band(0, 0.19, NOSING, Surface.stationSlabs);
  band(0.19, 0.68, LIP, Surface.stationSlabs);
  // Crisp white safety edge line inboard of the coping.
  band(0.68, 0.80, SAFETY_LINE, Surface.stationSlabs);
  band(0.80, 0.83, BORDER, Surface.stationSlabs);
  // Ribbed tactile guidance strip for blind passengers, grooves parallel to tracks.
  band(0.83, 1.19, GUIDE, Surface.vereda);
  band(1.19, 1.22, BORDER, Surface.stationSlabs);
  flushFloorHatches(ground, cover, y);
}

// Concrete-filled flush inspection hatches with galvanized steel frames, rendered on GroundSink
// with Surface.stationSlabs so day and night hall lighting matches the surrounding paving.
function flushFloorHatches(ground: GroundSink, cover: MapCover, y: number): void {
  const [outer, ...wells] = cover.rings;
  const inside = (p: Point2) => pointInRing(p, outer!) && !wells.some(r => pointInRing(p, r));
  const surf = surfaceOf(Surface.stationSlabs, stationYaw);
  const quad = (u: number, u0: number, u1: number, v0: number, v1: number, dy: number, col: Rgb) => {
    const p = (du: number, dv: number) => {
      const [x, , z] = stationPoint(u + du, 5.2 + dv, 0);
      return [x, y + dy, z] as const;
    };
    ground.quad(Layer.paint, p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1), col, surf);
  };
  for (const u of [-42, -26, -8, 12, 28, 44]) {
    const [cx, , cz] = stationPoint(u, 5.2, 0);
    if (!inside([cx, cz])) continue;
    const fill = stoneTone(u, 5.2);
    const hw = 0.44, hd = 0.32, rim = 0.035, seam = 0.012;
    // Outer galvanized frame, thin recessed gasket groove, and flush paving infill matching stone slabs.
    quad(u, -hw, hw, -hd, hd, 0.0004, HATCH_RIM);
    quad(u, -hw + rim, hw - rim, -hd + rim, hd - rim, 0.0007, HATCH_SEAM);
    quad(u, -hw + rim + seam, hw - rim - seam, -hd + rim + seam, hd - rim - seam, 0.0010, fill);
  }
}

// Subtle coping joint along the boarding edge (inspection hatches are flush on GroundSink above).
export function islandDrains(sink: BackdropSink, cover: MapCover, y: number): void {
  const ring = cover.rings[0]!, inward = Math.sign(signedArea(ring));
  const [left, right] = ribbonEdges(ring, metres(0.012), inward * metres(0.67), true);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    if (Math.abs(Math.cos(Math.atan2(b[1] - a[1], b[0] - a[0]) - stationYaw)) < 0.8) continue;
    const l = left[i]!, r = right[i]!, m = left[i + 1]!, n = right[i + 1]!;
    sink.quad([l[0], y + 0.0016, l[1]], [m[0], y + 0.0016, m[1]], [n[0], y + 0.0016, n[1]], [r[0], y + 0.0016, r[1]], FRAME);
  }
}
