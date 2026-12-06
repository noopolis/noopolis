// Tokyo signage and street-level shopfronts: stacked vertical projecting tate-kanban / sode-kanban blade signs
// on every floor, horizontal tenant fascia boards, shop awnings (hisashi), split noren curtains, lit display
// windows, 24h konbini convenience-store fronts, entrance chochin lanterns and rooftop steel-truss billboards.
// Uses FacadeStyle.blank + red quads (SIGN_CODE) so signs read as painted boards by day and glow in saturated
// neon and LED colours after dusk without touching shared GLSL shaders.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { FacadeStyle, packFacade } from "../../../shared/three/facade-shader.ts";
import type { TokyoBuildingProfile } from "../layout/tokyo-building-kind.ts";
import { hashOf, rgb, wallLight, type BackdropSink, type FacadeSink, type Rgb } from "./city-backdrop-sink.ts";

const NEON_COLORS: readonly Rgb[] = [
  rgb("#f6f9fc"), rgb("#e62e2e"), rgb("#f6f9fc"), rgb("#1e68d8"), rgb("#f5bd28"),
  rgb("#14a866"), rgb("#1ebce8"), rgb("#f6f9fc"), rgb("#ea7622"), rgb("#de387c"),
];
const GRAPHIC_DARK: readonly Rgb[] = [rgb("#c82222"), rgb("#174799"), rgb("#1e2329"), rgb("#117a48")];
const WHITE_INK = rgb("#f8fbff");
const AWNING_COLORS: readonly Rgb[] = [
  rgb("#8c2828"), rgb("#1f3554"), rgb("#1f4d36"), rgb("#b57628"), rgb("#34393f"), rgb("#a04632"), rgb("#dfd7c6"),
];
const NOREN_COLORS: readonly Rgb[] = [
  rgb("#1c2d4a"), rgb("#b53226"), rgb("#e8e1ce"), rgb("#3b2d22"), rgb("#254a36"),
];
const KONBINI_SCHEMES: readonly (readonly [Rgb, Rgb, Rgb])[] = [
  [rgb("#f07820"), rgb("#1d8a46"), rgb("#e02b2b")],
  [rgb("#00a859"), rgb("#f4f8fa"), rgb("#009fe3")],
  [rgb("#0076c0"), rgb("#f5f9fc"), rgb("#e84a7a")],
];

const STEEL_DARK = rgb("#2e3339");
const LANTERN_AMBER = rgb("#ffaa33");
const LANTERN_RED = rgb("#f03c26");
const SHOP_WARM = rgb("#ffecc0");
const SHOP_BRIGHT = rgb("#eef7ff");
const KONBINI_GLOW = rgb("#f0fbff");

export const SIGN_CODE = packFacade({ seed: 0, style: FacadeStyle.blank, red: true, bay: 1, shade: 1 });

/** Emits one illuminated sign quad into the facade sink (painted by day, saturated glow by night). */
export function signQuad(
  sink: FacadeSink,
  ax: number, az: number, bx: number, bz: number,
  y0: number, y1: number, color: Rgb,
): void {
  const up0 = Math.max(0, y0);
  const up1 = Math.max(up0, y1);
  const push = (x: number, y: number, z: number, up: number): void =>
    sink.vertex(x, y, z, color, 1, 0, up, up1, SIGN_CODE);
  push(ax, y0, az, up0);
  push(bx, y0, bz, up0);
  push(bx, y1, bz, up1);
  push(ax, y0, az, up0);
  push(bx, y1, bz, up1);
  push(ax, y1, az, up1);
}

/** Lightweight crossed glowing chochin lantern (12 facade vertices, visible from all angles). */
export function drawChochinQuad(
  facades: FacadeSink,
  x: number, z: number,
  ux: number, uz: number, nx: number, nz: number,
  yBot: number, yTop: number, r: number, color: Rgb,
): void {
  signQuad(facades, x - ux * r, z - uz * r, x + ux * r, z + uz * r, yBot, yTop, color);
  signQuad(facades, x - nx * r, z - nz * r, x + nx * r, z + nz * r, yBot, yTop, color);
}

/** Draws a 24h Tokyo convenience store (konbini) frontage with triple-stripe fascia and bright LED glass. */
function drawKonbini(
  facades: FacadeSink,
  a: Point2, ux: number, uz: number, nx: number, nz: number,
  len: number, floor: number, seed: number,
): void {
  const scheme = KONBINI_SCHEMES[seed % KONBINI_SCHEMES.length]!;
  const margin = Math.min(0.24, len * 0.08);
  const s0 = margin, s1 = len - margin;
  if (s1 - s0 < 1.4) return;
  const out = 0.14;
  const ax = a[0] + ux * s0 + nx * out, az = a[1] + uz * s0 + nz * out;
  const bx = a[0] + ux * s1 + nx * out, bz = a[1] + uz * s1 + nz * out;
  signQuad(facades, ax, az, bx, bz, floor + 1.49, floor + 1.60, scheme[0]);
  signQuad(facades, ax, az, bx, bz, floor + 1.38, floor + 1.49, scheme[1]);
  signQuad(facades, ax, az, bx, bz, floor + 1.27, floor + 1.38, scheme[2]);
  const winOut = 0.05;
  signQuad(
    facades,
    a[0] + ux * (s0 + 0.08) + nx * winOut, a[1] + uz * (s0 + 0.08) + nz * winOut,
    a[0] + ux * (s1 - 0.08) + nx * winOut, a[1] + uz * (s1 - 0.08) + nz * winOut,
    floor + 0.16, floor + 1.22, KONBINI_GLOW,
  );
}

/** Draws street-level Tokyo shopfronts: awnings (hisashi), noren curtains, lit display windows, konbini and lanterns. */
export function drawTokyoShopfront(
  sink: BackdropSink,
  facades: FacadeSink,
  a: Point2,
  b: Point2,
  floor: number,
  top: number,
  profile: TokyoBuildingProfile,
  seed: number,
  isNightFront: boolean,
): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1.5 || top - floor < 1.75) return;
  const ux = dx / len, uz = dz / len, nx = uz, nz = -ux;
  const h = hashOf(seed);

  if (profile.kind === "office-tower") {
    if (!isNightFront || len < 3.0) return;
    const out = 0.05;
    signQuad(
      facades,
      a[0] + ux * 0.4 + nx * out, a[1] + uz * 0.4 + nz * out,
      a[0] + ux * (len - 0.4) + nx * out, a[1] + uz * (len - 0.4) + nz * out,
      floor + 0.18, floor + 1.22, SHOP_WARM,
    );
    return;
  }

  if ((profile.kind === "pencil-zakkyo" || profile.kind === "commercial") && len >= 2.5 && h % 11 === 0) {
    drawKonbini(facades, a, ux, uz, nx, nz, len, floor, h >>> 4);
    return;
  }

  const inset = Math.min(0.2, len * 0.08);
  const span = len - inset * 2;
  if (span < 0.9) return;
  const mid = len / 2;

  // Projecting shop awning canopy (hisashi).
  const awningColor = AWNING_COLORS[h % AWNING_COLORS.length]!;
  const depth = profile.kind === "wooden-house" ? 0.30 : 0.36;
  const yAwning = floor + 1.22;
  const ax0 = a[0] + ux * inset, az0 = a[1] + uz * inset;
  const bx0 = a[0] + ux * (len - inset), bz0 = a[1] + uz * (len - inset);
  sink.quad(
    [ax0 + nx * 0.03, yAwning + 0.16, az0 + nz * 0.03],
    [bx0 + nx * 0.03, yAwning + 0.16, bz0 + nz * 0.03],
    [bx0 + nx * depth, yAwning, bz0 + nz * depth],
    [ax0 + nx * depth, yAwning, az0 + nz * depth],
    awningColor, 0.95,
  );
  sink.quad(
    [ax0 + nx * depth, yAwning - 0.11, az0 + nz * depth],
    [bx0 + nx * depth, yAwning - 0.11, bz0 + nz * depth],
    [bx0 + nx * depth, yAwning, bz0 + nz * depth],
    [ax0 + nx * depth, yAwning, az0 + nz * depth],
    awningColor, wallLight(nx, nz),
  );

  // Lit street-level display window behind the awning.
  const winColor = profile.kind === "wooden-house" || (h & 2) === 0 ? SHOP_WARM : SHOP_BRIGHT;
  const winOut = 0.045;
  signQuad(
    facades,
    a[0] + ux * (inset + 0.12) + nx * winOut, a[1] + uz * (inset + 0.12) + nz * winOut,
    a[0] + ux * (len - inset - 0.12) + nx * winOut, a[1] + uz * (len - inset - 0.12) + nz * winOut,
    floor + 0.16, floor + 1.08, winColor,
  );

  // Split noren cloth curtains across wooden houses and ~40% of zakkyo shops.
  if ((profile.kind === "wooden-house" || (h >>> 3) % 5 < 2) && span >= 1.1) {
    const norenColor = NOREN_COLORS[(h >>> 6) % NOREN_COLORS.length]!;
    const norenSpan = Math.min(span * 0.62, 1.55);
    const panels = 3;
    const gap = 0.04;
    const pw = (norenSpan - gap * (panels - 1)) / panels;
    const startS = mid - norenSpan / 2;
    const nOut = depth * 0.7;
    const light = wallLight(nx, nz);
    for (let i = 0; i < panels; i++) {
      const s0 = startS + i * (pw + gap);
      const s1 = s0 + pw;
      const fx0 = a[0] + ux * s0 + nx * nOut, fz0 = a[1] + uz * s0 + nz * nOut;
      const fx1 = a[0] + ux * s1 + nx * nOut, fz1 = a[1] + uz * s1 + nz * nOut;
      sink.quad([fx0, floor + 0.78, fz0], [fx1, floor + 0.78, fz1], [fx1, floor + 1.14, fz1], [fx0, floor + 1.14, fz0], norenColor, light);
    }
  }

  // Glowing chochin paper lantern hung under the eave.
  if (profile.kind === "wooden-house" || isNightFront || (h >>> 8) % 3 === 0) {
    const lanternColor = (h >>> 5) % 2 === 0 ? LANTERN_RED : LANTERN_AMBER;
    const lOut = depth * 0.85;
    const along = inset + 0.28;
    drawChochinQuad(facades, a[0] + ux * along + nx * lOut, a[1] + uz * along + nz * lOut, ux, uz, nx, nz, yAwning - 0.30, yAwning - 0.04, 0.095, lanternColor);
  }
}

/** Stacked vertical projecting tate-kanban signs on every floor plus glowing horizontal tenant fascias. */
export function drawTokyoKanban(
  sink: BackdropSink,
  facades: FacadeSink,
  a: Point2,
  b: Point2,
  floor: number,
  top: number,
  profile: TokyoBuildingProfile,
  seed: number,
  isNightFront: boolean,
): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1.4 || top - floor < 2.2) return;
  const ux = dx / len, uz = dz / len, nx = uz, nz = -ux;
  const h = hashOf(seed);

  // 1. Segmented horizontal shopfront neon fascia panels above ground level.
  if (isNightFront || profile.zone === "ginza" || (h & 1) === 0) {
    const panels = Math.max(1, Math.min(3, Math.floor(len / 2.6)));
    const inset = 0.16, span = len - inset * 2;
    if (span > 0.8) {
      const out = 0.11, y0 = floor + 1.38, y1 = Math.min(top - 0.2, floor + 1.82);
      for (let k = 0; k < panels; k++) {
        const s0 = inset + (k / panels) * span + 0.07;
        const s1 = inset + ((k + 1) / panels) * span - 0.07;
        if (s1 - s0 < 0.45) continue;
        const col = NEON_COLORS[(h + k * 3) % NEON_COLORS.length]!;
        signQuad(
          facades,
          a[0] + ux * s0 + nx * out, a[1] + uz * s0 + nz * out,
          a[0] + ux * s1 + nx * out, a[1] + uz * s1 + nz * out,
          y0, y1, col,
        );
      }
    }
  }

  // 2. Stacked vertical projecting tate-kanban / sode-kanban lightboxes on every floor.
  if (top - floor >= 3.0 && len >= 1.6) {
    const dense = isNightFront || profile.zone === "ginza";
    const columns = dense && len >= 4.2 ? 2 : 1;
    const maxY = Math.min(top - 0.16, floor + 12.5);
    const outNear = 0.10;
    const outFar = dense ? 0.82 : 0.68;

    for (let colIdx = 0; colIdx < columns; colIdx++) {
      const along = columns === 2
        ? (colIdx === 0 ? Math.min(0.45, len * 0.16) : len - Math.min(0.45, len * 0.16))
        : (h & 4 ? Math.min(0.5, len * 0.22) : len - Math.min(0.5, len * 0.22));
      const px = a[0] + ux * along, pz = a[1] + uz * along;
      // Thin dark steel mounting spine along the facade.
      sink.quad(
        [px + nx * 0.04, floor + 1.65, pz + nz * 0.04],
        [px + nx * 0.11, floor + 1.65, pz + nz * 0.11],
        [px + nx * 0.11, maxY, pz + nz * 0.11],
        [px + nx * 0.04, maxY, pz + nz * 0.04],
        STEEL_DARK, 0.75,
      );

      let y = floor + 1.75;
      let tier = 0;
      const tierStep = 1.32;
      while (y + 0.92 <= maxY && tier < 6) {
        if (!dense && ((h >>> (tier + 4)) & 3) === 0) {
          y += tierStep;
          tier++;
          continue;
        }
        const yEnd = Math.min(maxY, y + 1.12);
        const col = NEON_COLORS[(h + colIdx * 5 + tier * 3 + 1) % NEON_COLORS.length]!;
        const isLight = col[0] > 0.85 && col[1] > 0.72;
        const barCol = isLight ? GRAPHIC_DARK[(h + tier) % GRAPHIC_DARK.length]! : WHITE_INK;
        const ax = px + nx * outNear, az = pz + nz * outNear;
        const bx = px + nx * outFar, bz = pz + nz * outFar;
        const mx0 = px + nx * (outNear + (outFar - outNear) * 0.28);
        const mz0 = pz + nz * (outNear + (outFar - outNear) * 0.28);
        const mx1 = px + nx * (outNear + (outFar - outNear) * 0.72);
        const mz1 = pz + nz * (outNear + (outFar - outNear) * 0.72);
        // Non-overlapping 3-part vertical signboard (outer glow + vertical kanji accent strip + inner glow) with dark rim.
        const rim0 = y + 0.07, rim1 = yEnd - 0.07;
        sink.quad([ax, y, az], [bx, y, bz], [bx, rim0, bz], [ax, rim0, az], STEEL_DARK, 0.75);
        sink.quad([ax, rim1, az], [bx, rim1, bz], [bx, yEnd, bz], [ax, yEnd, az], STEEL_DARK, 0.75);
        signQuad(facades, ax, az, mx0, mz0, rim0, rim1, col);
        signQuad(facades, mx0, mz0, ax, az, rim0, rim1, col);
        signQuad(facades, mx0, mz0, mx1, mz1, rim0, rim1, barCol);
        signQuad(facades, mx1, mz1, mx0, mz0, rim0, rim1, barCol);
        signQuad(facades, mx1, mz1, bx, bz, rim0, rim1, col);
        signQuad(facades, bx, bz, mx1, mz1, rim0, rim1, col);
        y += tierStep;
        tier++;
      }
    }
  }

  // 3. Upper-floor horizontal tenant banner on taller Ginza / Yurakucho / Kanda zakkyo blocks.
  if ((isNightFront || profile.zone === "ginza") && top - floor >= 5.2 && len >= 3.2 && (h & 3) !== 0) {
    const out = 0.10, s0 = len * 0.14, s1 = len * 0.86;
    const y0 = Math.min(top - 1.3, floor + 4.1);
    const y1 = Math.min(top - 0.3, y0 + 0.92);
    if (y1 - y0 >= 0.55) {
      const col = NEON_COLORS[(h >>> 7) % NEON_COLORS.length]!;
      signQuad(
        facades,
        a[0] + ux * s0 + nx * out, a[1] + uz * s0 + nz * out,
        a[0] + ux * s1 + nx * out, a[1] + uz * s1 + nz * out,
        y0, y1, col,
      );
    }
  }
}

/** Rooftop steel-truss neon billboard sitting atop commercial and zakkyo buildings in Ginza, Kanda and Nihonbashi. */
export function drawTokyoRooftopBillboard(
  sink: BackdropSink,
  facades: FacadeSink,
  a: Point2,
  b: Point2,
  roofY: number,
  seed: number,
  tall: boolean,
): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 2.2) return;
  const ux = dx / len, uz = dz / len, nx = uz, nz = -ux;
  const h = hashOf(seed);
  const w = Math.min(len * 0.72, tall ? 5.0 : 3.4);
  const bh = tall ? 1.55 + ((h >>> 3) % 3) * 0.25 : 1.05 + ((h >>> 3) % 3) * 0.2;
  const mid = len / 2;
  const cx = a[0] + ux * mid - nx * 0.28;
  const cz = a[1] + uz * mid - nz * 0.28;
  const base = roofY + 0.18;
  const top = base + bh;

  // Steel truss frame and dark backing board.
  for (const s of [-w * 0.42, 0, w * 0.42]) {
    const px = cx + ux * s, pz = cz + uz * s;
    sink.quad([px - ux * 0.05, roofY, pz - uz * 0.05], [px + ux * 0.05, roofY, pz + uz * 0.05],
      [px + ux * 0.05, top + 0.08, pz + uz * 0.05], [px - ux * 0.05, top + 0.08, pz - uz * 0.05], STEEL_DARK, 0.8);
  }
  sink.quad(
    [cx - ux * (w / 2 + 0.06), base - 0.05, cz - uz * (w / 2 + 0.06)],
    [cx + ux * (w / 2 + 0.06), base - 0.05, cz + uz * (w / 2 + 0.06)],
    [cx + ux * (w / 2 + 0.06), top + 0.05, cz + uz * (w / 2 + 0.06)],
    [cx - ux * (w / 2 + 0.06), top + 0.05, cz - uz * (w / 2 + 0.06)],
    STEEL_DARK, 0.72,
  );
  // Double-sided glowing billboard face with non-overlapping framed bands (zero Z-fighting at any zoom).
  const mainCol = NEON_COLORS[h % NEON_COLORS.length]!;
  const isLight = mainCol[0] > 0.85 && mainCol[1] > 0.72;
  const accentCol = isLight ? GRAPHIC_DARK[(h >>> 2) % GRAPHIC_DARK.length]! : WHITE_INK;
  const yA = base + bh * 0.26, yB = base + bh * 0.56, yC = base + bh * 0.76;
  for (const side of [1, -1] as const) {
    const off = side * 0.07;
    const x0 = cx - ux * (w / 2) + nx * off, z0 = cz - uz * (w / 2) + nz * off;
    const x1 = cx + ux * (w / 2) + nx * off, z1 = cz + uz * (w / 2) + nz * off;
    const [p0x, p0z, p1x, p1z] = side > 0 ? [x0, z0, x1, z1] : [x1, z1, x0, z0];
    signQuad(facades, p0x, p0z, p1x, p1z, base, yA, mainCol);
    signQuad(facades, p0x, p0z, p1x, p1z, yA, yB, accentCol);
    signQuad(facades, p0x, p0z, p1x, p1z, yB, yC, mainCol);
    signQuad(facades, p0x, p0z, p1x, p1z, yC, top, accentCol);
  }
}

/** Backwards-compatible wrapper used when only a street edge is available. */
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
  const ux = dx / len, uz = dz / len, nx = uz, nz = -ux;
  const h = hashOf(seed);
  const col = NEON_COLORS[h % NEON_COLORS.length]!;
  signQuad(
    sink,
    a[0] + ux * 0.2 + nx * 0.09, a[1] + uz * 0.2 + nz * 0.09,
    b[0] - ux * 0.2 + nx * 0.09, b[1] - uz * 0.2 + nz * 0.09,
    floor + 1.36, Math.min(top - 0.15, floor + 1.82), col,
  );
}
