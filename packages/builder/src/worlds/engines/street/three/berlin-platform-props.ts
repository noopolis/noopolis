// Sculpted, rounded Berlin Friedrichstraße platform furnishings rendered as cached
// TrafficInstance meshes (zero tile flat vertices): curved slatted DB benches,
// hooded 4-compartment recycling bins, and beveled brushed-aluminum timetable vitrines.
import type { Point } from "../../../shared/layout/index.ts";
type Vec3 = readonly [number, number, number];
import {
  cityMesh, finishTintedMesh, materialRgb, selfLit,
  type CityMesh, type Material, type TrafficInstance,
} from "../../../shared/three/index.ts";
import type { MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";
import {
  PLATFORM_BENCH_SPOTS, PLATFORM_BIN_SPOTS, PLATFORM_VITRINE_SPOTS,
} from "./berlin-platform-furniture.ts";
import { boostSelfLitMesh } from "./station-departure-themes.ts";

const INK = materialRgb("#808080");

// Beveled box centered at (cx, cz) with bottom at y0, height h, chamfer radius r on all edges.
function bevelBox(
  mesh: CityMesh,
  cx: number, y0: number, cz: number,
  w: number, h: number, d: number,
  r: number,
  color: Material,
): void {
  const b = Math.min(r, w * 0.35, h * 0.35, d * 0.35);
  const hw = w / 2, hd = d / 2, y1 = y0 + h;
  const ring = (y: number, inset: number): Point[] => {
    const x0 = cx - hw + inset, x1 = cx + hw - inset;
    const z0 = cz - hd + inset, z1 = cz + hd - inset;
    const k = Math.max(0.002, b * 0.72);
    return [
      [x0 + k, y, z0], [x1 - k, y, z0], [x1, y, z0 + k], [x1, y, z1 - k],
      [x1 - k, y, z1], [x0 + k, y, z1], [x0, y, z1 - k], [x0, y, z0 + k],
    ];
  };
  const levels = [ring(y0, b), ring(y0 + b, 0), ring(y1 - b, 0), ring(y1, b)];
  // Bottom and top octagonal caps.
  mesh.face([...levels[0]!].reverse(), color, 0.56);
  mesh.face(levels[3]!, color, 1.0);
  const bandShade = [0.68, 0.86, 0.96];
  for (let li = 0; li < 3; li++) {
    const lo = levels[li]!, hi = levels[li + 1]!;
    for (let i = 0; i < 8; i++) {
      const next = (i + 1) % 8;
      const sideBias = 0.88 + 0.12 * Math.cos((i / 8) * Math.PI * 2 - 0.6);
      mesh.face([lo[i]!, lo[next]!, hi[next]!, hi[i]!], color, bandShade[li]! * sideBias);
    }
  }
}

// Cylindrical tube segment between two 3D points with smooth radial facet shading.
function tube(
  mesh: CityMesh,
  a: Vec3, b: Vec3,
  radius: number,
  sides: number,
  color: Material,
): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const ux = dx / len, uy = dy / len, uz = dz / len;
  // Build an orthonormal basis (e1, e2) perpendicular to axis u.
  const ref: Vec3 = Math.abs(uy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let e1x = uy * ref[2] - uz * ref[1];
  let e1y = uz * ref[0] - ux * ref[2];
  let e1z = ux * ref[1] - uy * ref[0];
  const e1Len = Math.hypot(e1x, e1y, e1z) || 1;
  e1x /= e1Len; e1y /= e1Len; e1z /= e1Len;
  const e2x = uy * e1z - uz * e1y;
  const e2y = uz * e1x - ux * e1z;
  const e2z = ux * e1y - uy * e1x;

  const r0: Point[] = [], r1: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * Math.PI * 2;
    const ca = Math.cos(ang) * radius, sa = Math.sin(ang) * radius;
    const ox = e1x * ca + e2x * sa, oy = e1y * ca + e2y * sa, oz = e1z * ca + e2z * sa;
    r0.push([a[0] + ox, a[1] + oy, a[2] + oz]);
    r1.push([b[0] + ox, b[1] + oy, b[2] + oz]);
  }
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    const light = 0.78 + 0.18 * Math.cos((i / sides) * Math.PI * 2 - 0.7);
    mesh.face([r0[i]!, r0[next]!, r1[next]!, r1[i]!], color, light);
  }
  mesh.face([...r0].reverse(), color, 0.62);
  mesh.face(r1, color, 0.96);
}

function tubeChain(mesh: CityMesh, pts: readonly Vec3[], radius: number, sides: number, color: Material): void {
  for (let i = 0; i + 1 < pts.length; i++) tube(mesh, pts[i]!, pts[i + 1]!, radius, sides, color);
}

let benchCache: CityMesh | undefined;
function buildDbBenchMesh(): CityMesh {
  if (benchCache) return benchCache;
  const mesh = cityMesh();
  const len = 2.18;
  const frameDark = "#30363c", footScuff = "#23282d", steelMid = "#4a5259";
  const slatClean = "#c0c6cb", slatWorn = "#adb3b8", slatBack = "#b4bac0";

  // Bolted circular floor baseplates and angled tubular A-frame legs.
  for (const x of [-0.78, 0.78]) {
    tube(mesh, [x, 0, -0.17], [x, 0.025, -0.17], 0.055, 8, footScuff);
    tube(mesh, [x, 0, 0.19], [x, 0.025, 0.19], 0.055, 8, footScuff);
    tube(mesh, [x, 0.02, -0.17], [x, 0.42, -0.13], 0.026, 8, frameDark);
    tube(mesh, [x, 0.02, 0.19], [x, 0.43, 0.15], 0.026, 8, frameDark);
    tube(mesh, [x, 0.39, -0.17], [x, 0.42, 0.21], 0.022, 6, steelMid);
    // Curved rear spine bracket supporting the reclined backrest.
    tubeChain(mesh, [[x, 0.42, 0.19], [x, 0.64, 0.23], [x, 0.87, 0.28]], 0.021, 6, frameDark);
  }
  // Underslung longitudinal structural beam linking both legs.
  tube(mesh, [-0.95, 0.36, 0.01], [0.95, 0.36, 0.01], 0.028, 8, frameDark);

  // 5 ergonomic contoured seat slats (rounded front waterfall edge + subtle center seating patina).
  const seatProfile: readonly (readonly [z: number, y: number, d: number, col: string])[] = [
    [-0.22, 0.425, 0.068, slatClean],
    [-0.13, 0.448, 0.074, slatWorn],
    [-0.03, 0.452, 0.074, slatWorn],
    [0.07, 0.446, 0.074, slatWorn],
    [0.165, 0.440, 0.068, slatClean],
  ];
  for (const [z, y, d, col] of seatProfile) {
    bevelBox(mesh, 0, y, z, len, 0.028, d, 0.010, col);
  }

  // 4 reclined rounded backrest slats.
  const backProfile: readonly (readonly [z: number, y: number, col: string])[] = [
    [0.215, 0.56, slatBack],
    [0.235, 0.65, slatBack],
    [0.255, 0.74, slatBack],
    [0.275, 0.83, slatClean],
  ];
  for (const [z, y, col] of backProfile) {
    bevelBox(mesh, 0, y, z, len, 0.068, 0.028, 0.010, col);
  }

  // 3 arched tubular armrests (left, center anti-recline divider, right).
  for (const x of [-1.04, 0, 1.04]) {
    tubeChain(
      mesh,
      [[x, 0.44, -0.18], [x, 0.62, -0.16], [x, 0.66, -0.02], [x, 0.65, 0.16], [x, 0.62, 0.23]],
      0.017, 6, frameDark,
    );
  }
  return (benchCache = finishTintedMesh(mesh, 1.35));
}

let binCache: CityMesh | undefined;
function buildDbBinMesh(): CityMesh {
  if (binCache) return binCache;
  const mesh = cityMesh();
  const w = 1.08, d = 0.46;
  const plinth = "#252a2f", steelMain = "#adb4b9", steelWear = "#949ba1", hoodTop = "#9ba3a9";
  const seam = "#5c646b", chuteHole = "#171b1f", chuteRim = "#333940";
  const colors = ["#d8b030", "#1f5ea8", "#62686d", "#2a7d47"] as const;

  // Recessed dark scuffed toe-kick plinth.
  bevelBox(mesh, 0, 0, 0, w - 0.08, 0.085, d - 0.08, 0.018, plinth);
  // Lower subtly weathered stainless steel kick zone + clean upper brushed body.
  bevelBox(mesh, 0, 0.08, 0, w, 0.26, d, 0.028, steelWear);
  bevelBox(mesh, 0, 0.33, 0, w, 0.60, d, 0.028, steelMain);
  // Overhanging rounded rain hood canopy with dark shadow lip underneath.
  bevelBox(mesh, 0, 0.92, 0, w + 0.04, 0.032, d + 0.05, 0.014, seam);
  bevelBox(mesh, 0, 0.95, 0, w + 0.07, 0.095, d + 0.08, 0.036, hoodTop);
  bevelBox(mesh, 0, 1.03, 0, w - 0.04, 0.036, d - 0.04, 0.016, steelMain);

  // Vertical service-door dividers + 4 color-coded rounded throw-in chutes on both faces.
  for (const side of [-1, 1] as const) {
    const faceZ = side * (d / 2 + 0.004);
    for (const dx of [-0.265, 0, 0.265]) {
      bevelBox(mesh, dx, 0.11, faceZ, 0.012, 0.79, 0.008, 0.003, seam);
    }
    for (let i = 0; i < 4; i++) {
      const cx = -0.39 + i * 0.26;
      // Color-coded compartment badge strip.
      bevelBox(mesh, cx, 0.805, faceZ + side * 0.004, 0.215, 0.092, 0.014, 0.012, colors[i]!);
      // Rounded dark rubber surround + recessed throw-in opening.
      bevelBox(mesh, cx, 0.615, faceZ + side * 0.002, 0.195, 0.155, 0.016, 0.022, chuteRim);
      bevelBox(mesh, cx, 0.635, faceZ + side * 0.006, 0.155, 0.115, 0.012, 0.018, chuteHole);
    }
  }
  return (binCache = finishTintedMesh(mesh, 0.95));
}

let vitrineCache: CityMesh | undefined;
function buildDbVitrineMesh(): CityMesh {
  if (vitrineCache) return vitrineCache;
  const mesh = cityMesh();
  const w = 1.66, h = 1.84, base = 0.36, d = 0.17;
  const frameDark = "#3c444c", silverRim = "#8f979e", gasket = "#1f2429", plinth = "#292e33";
  const dbBlue = "#0f2d63", posterSand = "#e2d6bc", posterTeal = "#226572", posterCoral = "#c25742";
  const paperGlow = selfLit("#eceee8"), timetableGlow = selfLit("#eee2a4"), ruleDark = "#474d54";

  // Twin tubular brushed-steel legs with floor flange collars and scuffed boots.
  for (const x of [-0.68, 0.68]) {
    tube(mesh, [x, 0, 0], [x, 0.032, 0], 0.072, 8, plinth);
    tube(mesh, [x, 0.03, 0], [x, base + 0.04, 0], 0.042, 8, silverRim);
  }
  // Beveled dark anodized cabinet frame + rounded silver rain crown.
  bevelBox(mesh, 0, base, 0, w, h, d, 0.028, frameDark);
  bevelBox(mesh, 0, base + h - 0.01, 0, w + 0.04, 0.042, d + 0.035, 0.018, silverRim);
  // Subtle brushed-aluminum perimeter trim framing both display windows.
  for (const side of [-1, 1] as const) {
    const zFrame = side * (d / 2 + 0.003);
    bevelBox(mesh, 0, base + 0.055, zFrame, w - 0.08, h - 0.11, 0.014, 0.016, silverRim);
    bevelBox(mesh, 0, base + 0.085, zFrame + side * 0.005, w - 0.14, h - 0.17, 0.010, 0.010, gasket);
  }

  const q = (x0: number, x1: number, y0: number, y1: number, z: number, col: Material, light = 1) => {
    const pts: Point[] = z < 0
      ? [[x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]]
      : [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
    mesh.face(pts, col, light);
  };

  // North face (-Z): backlit DB Fahrplan timetable with header strip and horizontal schedule bands.
  const zn = -(d / 2 + 0.014);
  q(-0.73, 0.73, base + 0.10, base + h - 0.10, zn, paperGlow);
  q(-0.68, -0.04, base + 0.18, base + 1.54, zn - 0.003, timetableGlow);
  q(0.04, 0.68, base + 0.18, base + 1.54, zn - 0.003, timetableGlow);
  q(-0.71, 0.71, base + 1.59, base + 1.72, zn - 0.004, dbBlue, 0.95);
  for (let row = 0; row < 6; row++) {
    const ry = base + 0.28 + row * 0.21;
    q(-0.63, -0.09, ry, ry + 0.025, zn - 0.005, ruleDark, 0.9);
    q(0.09, 0.63, ry, ry + 0.025, zn - 0.005, ruleDark, 0.9);
  }

  // South face (+Z): framed geometric cultural poster behind glazing (no commercial logos).
  const zs = d / 2 + 0.014;
  q(-0.73, 0.73, base + 0.10, base + h - 0.10, zs, posterSand, 0.95);
  q(-0.65, 0.65, base + 0.92, base + 1.64, zs + 0.003, posterTeal, 0.95);
  q(-0.65, 0.18, base + 0.22, base + 0.86, zs + 0.003, posterCoral, 0.95);
  q(0.24, 0.65, base + 0.22, base + 0.86, zs + 0.003, dbBlue, 0.95);
  q(-0.65, 0.65, base + 0.16, base + 0.19, zs + 0.004, ruleDark, 0.85);

  return (vitrineCache = boostSelfLitMesh(finishTintedMesh(mesh, 1.55), 1.45));
}

function isClearDeck(cover: MapCover, u: number, v: number, margin: number): boolean {
  const [outer, ...wells] = cover.rings;
  for (const du of [-margin, 0, margin]) {
    for (const dv of [-0.5, 0, 0.5]) {
      const [x, , z] = stationPoint(u + du, v + dv, 0);
      if (!pointInRing([x, z], outer!)) return false;
      if (wells.some((w) => pointInRing([x, z], w))) return false;
    }
  }
  return true;
}

/** Returns TrafficInstance placements for sculpted Friedrichstraße platform benches, bins and vitrines. */
export function berlinPlatformPropInstances(cover: MapCover | undefined): TrafficInstance[] {
  if (!cover) return [];
  const platY = VIADUCT_TRACK_Y + PLATFORM_OVER_TRACK;
  const unit = 1 / CITY_UNIT;
  const turn: readonly [number, number] = [Math.cos(stationYaw), Math.sin(stationYaw)];
  const bench = buildDbBenchMesh();
  const bin = buildDbBinMesh();
  const vitrine = buildDbVitrineMesh();
  const out: TrafficInstance[] = [];
  const push = (id: string, u: number, v: number, margin: number, mesh: CityMesh) => {
    if (!isClearDeck(cover, u, v, margin)) return;
    const [x, , z] = stationPoint(u, v, 0);
    out.push({
      id, mode: "boat", model: "boat", at: [x, platY, z],
      heading: stationYaw, turn, scale: unit, step: 0, ink: INK, mesh,
    });
  };
  PLATFORM_BENCH_SPOTS.forEach(([u, v], i) => push(`platform-prop/berlin-bench-${i}`, u, v, 0.85, bench));
  PLATFORM_BIN_SPOTS.forEach(([u, v], i) => push(`platform-prop/berlin-bin-${i}`, u, v, 0.55, bin));
  PLATFORM_VITRINE_SPOTS.forEach(([u, v], i) => push(`platform-prop/berlin-vitrine-${i}`, u, v, 0.75, vitrine));
  return out;
}
