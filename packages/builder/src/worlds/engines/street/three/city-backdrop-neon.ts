// Signature Tokyo shopfront neon signage (Ginza, Yurakucho, Nihonbashi): horizontal fascia signboards and vertical
// projecting sode-kanban blade signs drawn as FacadeStyle.blank + red quads that read as painted signs by day and
// ignite in their saturated neon colours after dusk (facade-shader.ts).
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { FacadeStyle, packFacade } from "../../../shared/three/facade-shader.ts";
import { hashOf, rgb, type FacadeSink, type Rgb } from "./city-backdrop-sink.ts";

const NEON_COLORS: readonly Rgb[] = [
  rgb("#2de6ff"), // Ginza electric cyan
  rgb("#ff4898"), // sakura neon magenta
  rgb("#ffd54f"), // champagne warm gold
  rgb("#ff3b3b"), // vermilion red
  rgb("#4294ff"), // cobalt neon blue
  rgb("#f4faff"), // bright white LED
  rgb("#36f2a8"), // mint neon green
  rgb("#ff8a33"), // warm amber lantern
];

const SIGN_CODE = packFacade({ seed: 0, style: FacadeStyle.blank, red: true, bay: 1, shade: 1 });

function quad(
  sink: FacadeSink,
  ax: number, az: number, bx: number, bz: number,
  y0: number, y1: number, color: Rgb,
): void {
  const push = (x: number, y: number, z: number): void => sink.vertex(x, y, z, color, 1, 0, y, y1, SIGN_CODE);
  push(ax, y0, az);
  push(bx, y0, bz);
  push(bx, y1, bz);
  push(ax, y0, az);
  push(bx, y1, bz);
  push(ax, y1, az);
}

/** Adds glowing shopfront fascia bands and vertical projecting sode-kanban neon blade signs along a street edge. */
export function drawNeonSigns(
  sink: FacadeSink,
  a: Point2,
  b: Point2,
  floor: number,
  top: number,
  seed: number,
): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1.6 || top - floor < 1.9) return;
  const ux = dx / len, uz = dz / len;
  // Counter-clockwise outer ring: outward normal to the street is (+uz, -ux).
  const nx = uz, nz = -ux;
  const h = hashOf(seed);

  // 1. Segmented horizontal shopfront fascia neon signboard above the ground-floor windows.
  const panels = Math.max(1, Math.min(4, Math.floor(len / 2.8)));
  const inset = 0.16, span = len - inset * 2;
  if (span > 0.8) {
    const out = 0.09, y0 = floor + 1.34, y1 = Math.min(top - 0.15, floor + 1.84);
    for (let k = 0; k < panels; k++) {
      const s0 = inset + (k / panels) * span + 0.08;
      const s1 = inset + ((k + 1) / panels) * span - 0.08;
      if (s1 - s0 < 0.5) continue;
      const col = NEON_COLORS[(h + k * 3) % NEON_COLORS.length]!;
      quad(
        sink,
        a[0] + ux * s0 + nx * out, a[1] + uz * s0 + nz * out,
        a[0] + ux * s1 + nx * out, a[1] + uz * s1 + nz * out,
        y0, y1, col,
      );
    }
  }

  // 2. Vertical projecting sode-kanban neon blade signs perpendicular to the facade (double-sided).
  if (top - floor >= 3.2 && len >= 2.2) {
    const blades = len >= 7.5 ? 2 : 1;
    const bladeTop = Math.min(top - 0.3, floor + 11.5);
    const outNear = 0.12, outFar = 0.82;
    for (let k = 0; k < blades; k++) {
      const along = blades === 1 ? len * (0.28 + ((h >>> 4) % 5) * 0.11) : len * (k === 0 ? 0.22 : 0.78);
      const px = a[0] + ux * along, pz = a[1] + uz * along;
      let y = floor + 2.15;
      let tier = 0;
      while (y + 1.35 <= bladeTop && tier < 4) {
        const yEnd = Math.min(bladeTop, y + 1.75);
        const col = NEON_COLORS[(h + k * 5 + tier * 2 + 1) % NEON_COLORS.length]!;
        const ax = px + nx * outNear, az = pz + nz * outNear;
        const bx = px + nx * outFar, bz = pz + nz * outFar;
        quad(sink, ax, az, bx, bz, y, yEnd, col);
        quad(sink, bx, bz, ax, az, y, yEnd, col);
        y = yEnd + 0.28;
        tier++;
      }
    }
  }

  // 3. Upper-storey illuminated billboard/sign band on taller commercial blocks (like Ginza Chuo-dori).
  if (top - floor >= 6.5 && len >= 4.2 && (h & 1) === 0) {
    const out = 0.11, s0 = len * 0.16, s1 = len * 0.84;
    const y0 = Math.min(top - 1.4, floor + 4.4), y1 = Math.min(top - 0.35, y0 + 1.05);
    if (y1 - y0 >= 0.6) {
      const col = NEON_COLORS[(h >>> 7) % NEON_COLORS.length]!;
      quad(
        sink,
        a[0] + ux * s0 + nx * out, a[1] + uz * s0 + nz * out,
        a[0] + ux * s1 + nx * out, a[1] + uz * s1 + nz * out,
        y0, y1, col,
      );
    }
  }
}
