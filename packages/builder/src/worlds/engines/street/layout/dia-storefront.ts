// Street-facing Día% neighborhood supermarket frontage for Almagro's ground-floor retail bay:
// bold red-and-white fascia (marquesina) with readable raised DIA% lettering, wide supermarket
// glazing with promotional accents, and a recessed sliding-glass entrance aligned to the real
// street walk path. Upper storeys keep their normal Porteño apartment windows above the fascia.
import { inFootprint, illuminated } from "../../../shared/layout/index.ts";
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { lettering, letteringWidth } from "./landmark-lettering.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const DIA_RED = "#c81e25";
const DIA_RED_DARK = "#9e161c";
const DIA_WHITE = "#f4f1ea";
const FRAME = "#2d3238";
const SILVER = "#c4c9cf";
const GLASS = "#293d47";
const GLASS_GLOW = "#d8d1be";
const PROMO_YELLOW = "#efc234";
const MAT = "#34383e";

/** Whether a placed building should wear the bespoke Almagro Día% street frontage. */
export function isDiaStorefront(city: string, place: { id: string; use?: string | undefined }): boolean {
  return (city === "buenos-aires-almagro" || city === "buenos-aires") && place.id === "dia-market" && place.use === "grocery";
}

interface FrontEdge {
  left: Point2;
  right: Point2;
  /** Unit vector reading left-to-right when viewed from the street. */
  u: Point2;
  /** Outward unit normal pointing toward the street. */
  n: Point2;
  length: number;
  /** Position of `door` along `u` from `left`. */
  doorS: number;
}

/** Finds the outer-ring edge aligned with the building's street entrance face. */
export function findStorefrontEdge(b: MapBuilding, door: Point2, normal: Point2): FrontEdge | undefined {
  const ring = b.rings[0];
  if (!ring || ring.length < 3) return undefined;
  let best: { edge: FrontEdge; score: number } | undefined;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, c = ring[(i + 1) % ring.length]!;
    const dx = c[0] - a[0], dz = c[1] - a[1], length = Math.hypot(dx, dz);
    if (length < 1.2) continue;
    let nx = dz / length, nz = -dx / length;
    const mid: Point2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    if (inFootprint([mid[0] + nx * 0.15, mid[1] + nz * 0.15], b.rings)) [nx, nz] = [-nx, -nz];
    const align = nx * normal[0] + nz * normal[1];
    if (align < 0.5) continue;
    // Viewer looking at the wall from the street (-n) has viewer-right = (nz, -nx).
    const rx = nz, rz = -nx;
    const dotAlong = (dx * rx + dz * rz) / length;
    const left: Point2 = dotAlong >= 0 ? a : c;
    const right: Point2 = dotAlong >= 0 ? c : a;
    const ux = (right[0] - left[0]) / length, uz = (right[1] - left[1]) / length;
    const doorS = (door[0] - left[0]) * ux + (door[1] - left[1]) * uz;
    const clamped = Math.max(0, Math.min(length, doorS));
    const px = left[0] + ux * clamped, pz = left[1] + uz * clamped;
    const dist = Math.hypot(door[0] - px, door[1] - pz);
    const score = align * 10 - dist;
    if (!best || score > best.score) {
      best = { edge: { left, right, u: [ux, uz], n: [nx, nz], length, doorS }, score };
    }
  }
  return best?.edge;
}

const pt = (e: FrontEdge, s: number, out: number, y: number): Point3 =>
  [e.left[0] + e.u[0] * s + e.n[0] * out, y, e.left[1] + e.u[1] * s + e.n[1] * out];

function quad(m: CitySolids, e: FrontEdge, s0: number, s1: number, y0: number, y1: number, out: number, paint: Material): void {
  if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
  m.face([pt(e, s0, out, y0), pt(e, s1, out, y0), pt(e, s1, out, y1), pt(e, s0, out, y1)], paint);
}

function slab(m: CitySolids, e: FrontEdge, s0: number, s1: number, y0: number, y1: number, out0: number, out1: number, paint: Material): void {
  const width = s1 - s0, height = y1 - y0, depth = out1 - out0;
  if (width < 0.01 || height < 0.01 || depth < 0.01) return;
  const sc = (s0 + s1) / 2, oc = (out0 + out1) / 2;
  const yaw = Math.atan2(e.u[1], e.u[0]);
  m.box(e.left[0] + e.u[0] * sc + e.n[0] * oc, y0, e.left[1] + e.u[1] * sc + e.n[1] * oc, width, height, depth, paint, yaw);
}

/** Draws the ground-floor Día% storefront on the street-facing edge. Returns true when drawn. */
export function drawDiaStorefront(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  levels: readonly number[] | undefined,
  door: Point2,
  normal: Point2,
): boolean {
  const edge = findStorefrontEdge(b, door, normal);
  if (!edge) return false;
  const lift = map.hasTerrain ? GROUND_Y : 0;
  const y0 = Math.max(0.31, b.base + lift + 0.31);
  const floor1 = levels && levels.length > 1 ? levels[1]! : y0 + 1.64;
  const h = Math.max(1.3, Math.min(1.9, floor1 - y0));
  const yFasciaBottom = y0 + h * 0.67;
  const yFasciaTop = y0 + h * 1.0;
  const yGlassBottom = y0 + 0.26;
  const yGlassTop = yFasciaBottom - 0.04;

  // Clean light plaster surround behind the ground-floor shopfront.
  quad(m, edge, 0.02, edge.length - 0.02, y0, yFasciaTop + 0.03, 0.015, DIA_WHITE);

  // Red-and-white Día% fascia (marquesina) spanning the full street frontage.
  const fasciaH = yFasciaTop - yFasciaBottom;
  const whiteBandH = Math.max(0.06, fasciaH * 0.2);
  // White lower trim band, bold DIA red fascia, and crisp white top coping.
  slab(m, edge, 0.0, edge.length, yFasciaBottom, yFasciaBottom + whiteBandH, 0.01, 0.2, DIA_WHITE);
  slab(m, edge, 0.0, edge.length, yFasciaBottom + whiteBandH, yFasciaTop - 0.035, 0.01, 0.22, DIA_RED);
  slab(m, edge, 0.0, edge.length, yFasciaTop - 0.035, yFasciaTop, 0.01, 0.23, DIA_WHITE);
  // Thin dark-red underside lip for depth at eye level.
  quad(m, edge, 0.02, edge.length - 0.02, yFasciaBottom - 0.02, yFasciaBottom, 0.19, DIA_RED_DARK);

  // Raised white "DIA%" lettering centered on the red fascia band.
  const label = "DIA%";
  const redH = (yFasciaTop - 0.035) - (yFasciaBottom + whiteBandH);
  const pixel = Math.min((redH * 0.78) / 7, (edge.length * 0.56) / letteringWidth(label));
  const letterH = pixel * 7;
  const letterY = yFasciaBottom + whiteBandH + (redH - letterH) / 2;
  const centreS = edge.length / 2;
  const letterAt: Point2 = [edge.left[0] + edge.u[0] * centreS + edge.n[0] * 0.22, edge.left[1] + edge.u[1] * centreS + edge.n[1] * 0.22];
  lettering(m, label, letterAt, letterY, edge.u, edge.n, pixel, 0.04, DIA_WHITE);

  // Subtle white vertical accent bars flanking the sign on the red band.
  const textSpan = letteringWidth(label) * pixel;
  if (edge.length > textSpan + 1.2) {
    for (const side of [-1, 1]) {
      const barS = centreS + side * (textSpan / 2 + 0.3);
      quad(m, edge, barS - 0.035, barS + 0.035, yFasciaBottom + whiteBandH + 0.05, yFasciaTop - 0.08, 0.228, DIA_WHITE);
    }
  }

  // Sliding glass entrance aligned to `door` (clamped neatly inside the frontage).
  const doorHalf = Math.min(0.54, edge.length * 0.14);
  const doorCenter = Math.max(doorHalf + 0.12, Math.min(edge.length - doorHalf - 0.12, edge.doorS));
  const d0 = doorCenter - doorHalf;
  const d1 = doorCenter + doorHalf;

  // Entrance frame, warm illuminated interior vestibule, twin glass sliding doors and threshold mat.
  slab(m, edge, d0 - 0.06, d1 + 0.06, y0, yFasciaBottom - 0.01, 0.01, 0.07, FRAME);
  quad(m, edge, d0, d1, y0 + 0.02, yGlassTop - 0.02, 0.045, illuminated(GLASS_GLOW));
  // Left and right sliding glass door leaves with translucent dark glazing and silver handles.
  const midD = (d0 + d1) / 2;
  quad(m, edge, d0 + 0.03, midD - 0.015, y0 + 0.04, yGlassTop - 0.04, 0.062, GLASS);
  quad(m, edge, midD + 0.015, d1 - 0.03, y0 + 0.04, yGlassTop - 0.04, 0.062, GLASS);
  // Central mullion and horizontal pull bars.
  slab(m, edge, midD - 0.014, midD + 0.014, y0 + 0.02, yGlassTop - 0.02, 0.05, 0.075, FRAME);
  slab(m, edge, d0 + 0.08, midD - 0.06, y0 + 0.56, y0 + 0.60, 0.065, 0.09, SILVER);
  slab(m, edge, midD + 0.06, d1 - 0.08, y0 + 0.56, y0 + 0.60, 0.065, 0.09, SILVER);
  // Red accent header strip over the doors.
  quad(m, edge, d0 + 0.02, d1 - 0.02, yGlassTop - 0.08, yGlassTop - 0.01, 0.072, DIA_RED);
  // Welcome mat on sidewalk threshold aligned to entrance.
  slab(m, edge, d0 + 0.08, d1 - 0.08, y0, y0 + 0.025, 0.08, 0.38, MAT);

  // Glazed shopfront windows on whichever side(s) of the entrance have room.
  const drawWindowRun = (w0: number, w1: number): void => {
    const span = w1 - w0;
    if (span < 0.55) return;
    // Lower white bulkhead with red kicker stripe.
    slab(m, edge, w0, w1, y0, yGlassBottom, 0.01, 0.07, DIA_WHITE);
    quad(m, edge, w0 + 0.02, w1 - 0.02, y0 + 0.06, y0 + 0.14, 0.074, DIA_RED);
    // Dark window surround frame.
    slab(m, edge, w0, w1, yGlassBottom, yGlassTop, 0.01, 0.065, FRAME);
    const panes = Math.max(1, Math.round(span / 1.15));
    const paneW = (span - 0.08) / panes;
    for (let i = 0; i < panes; i++) {
      const p0 = w0 + 0.04 + i * paneW + 0.025;
      const p1 = w0 + 0.04 + (i + 1) * paneW - 0.025;
      // Warm interior hint visible inside the lower window, dark glass upper reflection.
      quad(m, edge, p0, p1, yGlassBottom + 0.03, yGlassTop - 0.03, 0.045, illuminated(GLASS));
      quad(m, edge, p0 + 0.04, p1 - 0.04, yGlassBottom + 0.08, yGlassBottom + 0.42, 0.052, illuminated(GLASS_GLOW));
      // Authentic 2020 Día promotional window poster/sticker (red + yellow discount strip).
      if (i % 2 === 0 && p1 - p0 > 0.45) {
        const pw = Math.min(0.36, (p1 - p0) * 0.45);
        const px0 = p0 + 0.08;
        quad(m, edge, px0, px0 + pw, yGlassBottom + 0.16, yGlassBottom + 0.48, 0.066, DIA_RED);
        quad(m, edge, px0 + 0.03, px0 + pw - 0.03, yGlassBottom + 0.24, yGlassBottom + 0.36, 0.070, PROMO_YELLOW);
      }
    }
  };

  drawWindowRun(0.08, d0 - 0.08);
  drawWindowRun(d1 + 0.08, edge.length - 0.08);
  return true;
}
