// Sculpted Berlin Friedrichstraße platform furnishings rendered as cached TrafficInstance meshes
// (zero tile flat vertices): steel wire-mesh DB benches with armrests, curved-lid stainless bins,
// grey-steel Information cases with paper posters, ad boards on perforated steel posts, and
// stair-side track 5/6 signs plus non-smoking notice boards.
import type { Point } from "../../../shared/layout/index.ts";
import {
  cityMesh, drawSignLine, finishTintedMesh, materialRgb, selfLit,
  type CityMesh, type Material, type TrafficInstance,
} from "../../../shared/three/index.ts";
import type { MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";
import { analyzePlatformHole, localHolePoint } from "./city-platform-openings.ts";
import {
  EXIT_SIGN_US, PLATFORM_AD_SPOTS, PLATFORM_BENCH_SPOTS, PLATFORM_BIN_SPOTS,
  PLATFORM_NOTICE_US, PLATFORM_VITRINE_SPOTS, SPINE_V,
} from "./berlin-platform-furniture.ts";
import { boostSelfLitMesh } from "./station-departure-themes.ts";

type Vec3 = readonly [number, number, number];
const INK = materialRgb("#808080");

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

function tube(mesh: CityMesh, a: Vec3, b: Vec3, radius: number, sides: number, color: Material): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const ux = dx / len, uy = dy / len, uz = dz / len;
  const ref: Vec3 = Math.abs(uy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let e1x = uy * ref[2] - uz * ref[1];
  let e1y = uz * ref[0] - ux * ref[2];
  let e1z = ux * ref[1] - uy * ref[0];
  const e1Len = Math.hypot(e1x, e1y, e1z) || 1;
  e1x /= e1Len; e1y /= e1Len; e1z /= e1Len;
  const e2x = uy * e1z - uz * e1y, e2y = uz * e1x - ux * e1z, e2z = ux * e1y - uy * e1x;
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
    mesh.face([r0[i]!, r0[next]!, r1[next]!, r1[i]!], color, 0.78 + 0.18 * Math.cos((i / sides) * Math.PI * 2 - 0.7));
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
  const frameSteel = "#7c8389", legDark = "#3d444b", footScuff = "#282d32";
  const meshWire = "#c2c7cc", meshShadow = "#52585e";

  // Round brushed-steel legs with bolted floor flanges and underslung frame beam.
  for (const x of [-0.78, 0.78]) {
    tube(mesh, [x, 0, -0.17], [x, 0.025, -0.17], 0.052, 8, footScuff);
    tube(mesh, [x, 0, 0.19], [x, 0.025, 0.19], 0.052, 8, footScuff);
    tube(mesh, [x, 0.02, -0.17], [x, 0.42, -0.13], 0.026, 8, legDark);
    tube(mesh, [x, 0.02, 0.19], [x, 0.43, 0.15], 0.026, 8, legDark);
    tubeChain(mesh, [[x, 0.42, 0.19], [x, 0.64, 0.23], [x, 0.88, 0.28]], 0.021, 6, frameSteel);
  }
  tube(mesh, [-0.96, 0.36, 0.01], [0.96, 0.36, 0.01], 0.028, 8, legDark);
  // Perimeter tubular steel edge frame wrapping the wire-mesh seat & backrest.
  tube(mesh, [-len / 2, 0.435, -0.23], [len / 2, 0.435, -0.23], 0.018, 6, frameSteel);
  tube(mesh, [-len / 2, 0.875, 0.28], [len / 2, 0.875, 0.28], 0.018, 6, frameSteel);

  // Steel wire-mesh seat pan: recessed perforated shadow backing + staggered crossed steel mesh ribs (>= 6 mm clear).
  bevelBox(mesh, 0, 0.435, -0.02, len - 0.04, 0.012, 0.40, 0.004, meshShadow);
  for (let zi = 0; zi < 5; zi++) {
    const z = -0.19 + zi * 0.09;
    mesh.box(0, 0.453, z, len - 0.11, 0.008, 0.014, meshWire);
  }
  for (let xi = 0; xi <= 14; xi++) {
    const x = -len / 2 + 0.06 + (xi / 14) * (len - 0.12);
    mesh.box(x, 0.467, -0.02, 0.014, 0.008, 0.36, meshWire);
  }
  // Steel wire-mesh reclined backrest: dark perforated backing + crossed steel mesh bars (>= 6 mm clear).
  for (let ri = 0; ri < 4; ri++) {
    const y = 0.54 + ri * 0.095, z = 0.205 + ri * 0.022;
    mesh.box(0, y, z, len - 0.04, 0.068, 0.012, meshShadow);
    mesh.box(0, y + 0.024, z - 0.018, len - 0.03, 0.012, 0.012, meshWire);
  }
  for (let xi = 0; xi <= 14; xi++) {
    const x = -len / 2 + 0.06 + (xi / 14) * (len - 0.12);
    tube(mesh, [x, 0.52, 0.184], [x, 0.87, 0.258], 0.007, 4, meshWire);
  }
  // Three arched tubular armrests (ends + center divider).
  for (const x of [-1.06, 0, 1.06]) {
    tubeChain(
      mesh,
      [[x, 0.44, -0.19], [x, 0.62, -0.17], [x, 0.66, -0.02], [x, 0.65, 0.16], [x, 0.62, 0.23]],
      0.017, 6, frameSteel,
    );
  }
  return (benchCache = finishTintedMesh(mesh, 1.35));
}

let binCache: CityMesh | undefined;
function buildDbBinMesh(): CityMesh {
  if (binCache) return binCache;
  const mesh = cityMesh();
  const w = 0.82, d = 0.46;
  const plinth = "#252a2f", steelMain = "#b2b8bd", steelWear = "#989fa5", lidSteel = "#c0c6cb";
  const chuteHole = "#171b1f", redStripe = "#9e2d28", whiteBadge = "#e2dfd7";

  // Recessed scuffed plinth + brushed stainless steel rounded rectangular bin body.
  bevelBox(mesh, 0, 0, 0, w - 0.08, 0.072, d - 0.08, 0.018, plinth);
  bevelBox(mesh, 0, 0.078, 0, w, 0.23, d, 0.035, steelWear);
  bevelBox(mesh, 0, 0.305, 0, w, 0.56, d, 0.035, steelMain);
  // Curved arched stainless-steel lid hood over the throw-in mouth.
  const archPts: readonly (readonly [z: number, y: number])[] = [
    [-0.24, 0.90], [-0.16, 1.02], [0, 1.07], [0.16, 1.02], [0.24, 0.90],
  ];
  for (let i = 0; i + 1 < archPts.length; i++) {
    const [z0, y0] = archPts[i]!, [z1, y1] = archPts[i + 1]!;
    const shade = 0.84 + 0.16 * (1 - Math.abs((z0 + z1) / 0.48));
    mesh.face([[-w / 2, y0, z0], [w / 2, y0, z0], [w / 2, y1, z1], [-w / 2, y1, z1]], lidSteel, shade);
    mesh.face([[w / 2, y0 - 0.025, z0], [-w / 2, y0 - 0.025, z0], [-w / 2, y1 - 0.025, z1], [w / 2, y1 - 0.025, z1]], "#565d64", 0.72);
  }
  // Curved lid side cheeks + dark recessed waste chute openings + DB red notice label on lower front (>= 6 mm clear).
  for (const side of [-1, 1] as const) {
    bevelBox(mesh, 0, 0.72, side * (d / 2 + 0.014), w - 0.14, 0.14, 0.016, 0.004, chuteHole);
    bevelBox(mesh, -0.06, 0.46, side * (d / 2 + 0.012), 0.32, 0.15, 0.012, 0.003, redStripe);
    bevelBox(mesh, 0.22, 0.46, side * (d / 2 + 0.012), 0.14, 0.15, 0.012, 0.003, whiteBadge);
  }
  return (binCache = finishTintedMesh(mesh, 0.90));
}

let vitrineCache: CityMesh | undefined;
function buildDbVitrineMesh(): CityMesh {
  if (vitrineCache) return vitrineCache;
  const mesh = cityMesh();
  const w = 1.72, h = 1.76, base = 0.38, d = 0.15;
  const frameSteel = "#7c838a", silverTrim = "#9da4ab", headerBlue = "#17325c", plinth = "#2a2f34";
  const paper = "#e2e1d9", mapTint = "#c8d0d4", ruleDark = "#50565d", posterWarm = "#d4cbb8";

  // Twin round brushed-steel legs with flanged boots.
  for (const x of [-0.74, 0.74]) {
    tube(mesh, [x, 0, 0], [x, 0.032, 0], 0.068, 8, plinth);
    tube(mesh, [x, 0.03, 0], [x, base + h + 0.04, 0], 0.038, 8, silverTrim);
  }
  // Grey steel perimeter frame + dark DB blue "Information" header band across top.
  bevelBox(mesh, 0, base, 0, w, h, d, 0.022, frameSteel);
  bevelBox(mesh, 0, base + h - 0.16, 0, w + 0.02, 0.18, d + 0.018, 0.012, headerBlue);
  // Center vertical grey steel mullion dividing the twin poster/map bays.
  mesh.box(0, base + 0.05, 0, 0.048, h - 0.22, d + 0.022, silverTrim);

  for (const dir of [-1, 1] as const) {
    const z = dir * (d / 2 + 0.008);
    const rev = dir < 0;
    const q = (x0: number, x1: number, y0: number, y1: number, col: Material, zOff = 0) => {
      const zz = z + dir * zOff;
      mesh.face(rev
        ? [[x1, y0, zz], [x0, y0, zz], [x0, y1, zz], [x1, y1, zz]]
        : [[x0, y0, zz], [x1, y0, zz], [x1, y1, zz], [x0, y1, zz]], col, 0.96);
    };
    drawSignLine(mesh, "Information", {
      x: 0, y: base + h - 0.11, z: z + dir * 0.014, height: 0.088, width: 0.95,
      depth: 0, face: selfLit("#ffffff"), reverse: rev,
    });
    // Left and right paper poster & transit-map sheets inside grey steel glazing frame (>= 7 mm clear).
    q(-0.77, -0.04, base + 0.08, base + h - 0.22, paper);
    q(0.04, 0.77, base + 0.08, base + h - 0.22, posterWarm);
    q(-0.70, -0.10, base + 0.75, base + h - 0.30, mapTint, 0.007);
    for (let r = 0; r < 5; r++) {
      const ry = base + 0.18 + r * 0.11;
      q(-0.70, -0.12, ry, ry + 0.022, ruleDark, 0.007);
      q(0.11, 0.70, ry + 0.35, ry + 0.375, ruleDark, 0.007);
    }
  }
  return (vitrineCache = boostSelfLitMesh(finishTintedMesh(mesh, 1.55), 1.8));
}

let adBoardCache: CityMesh | undefined;
function buildDbAdBoardMesh(): CityMesh {
  if (adBoardCache) return adBoardCache;
  const mesh = cityMesh();
  const w = 1.82, h = 0.92, base = 1.06, d = 0.10;
  const postSteel = "#8d949a", holeDark = "#262b30", frameWhite = "#dde0dc";
  const posterSlate = "#4a5661", posterCream = "#e0ddd2", posterOchre = "#c48d3a", posterNavy = "#273b4f";

  // Two vertical steel posts with visible punched mounting holes along both posts (>= 6 mm clear).
  for (const x of [-w / 2 - 0.042, w / 2 + 0.042]) {
    mesh.box(x, 0, 0, 0.068, base + h + 0.04, 0.068, postSteel);
    for (let k = 0; k < 5; k++) {
      const hy = 0.22 + k * 0.16;
      for (const side of [-1, 1] as const) {
        const hz = side * 0.041;
        mesh.face(
          side > 0
            ? [[x - 0.011, hy, hz], [x + 0.011, hy, hz], [x + 0.011, hy + 0.022, hz], [x - 0.011, hy + 0.022, hz]]
            : [[x + 0.011, hy, hz], [x - 0.011, hy, hz], [x - 0.011, hy + 0.022, hz], [x + 0.011, hy + 0.022, hz]],
          holeDark,
        );
      }
    }
  }
  // Horizontal brushed-white framed poster board mounted between the two perforated posts.
  bevelBox(mesh, 0, base, 0, w, h, d, 0.018, frameWhite);
  for (const dir of [-1, 1] as const) {
    const z = dir * (d / 2 + 0.007);
    const rev = dir < 0;
    const q = (x0: number, x1: number, y0: number, y1: number, col: Material, zOff = 0) => {
      const zz = z + dir * zOff;
      mesh.face(rev
        ? [[x1, y0, zz], [x0, y0, zz], [x0, y1, zz], [x1, y1, zz]]
        : [[x0, y0, zz], [x1, y0, zz], [x1, y1, zz], [x0, y1, zz]], col, 0.95);
    };
    q(-0.84, 0.84, base + 0.06, base + h - 0.06, posterCream);
    q(-0.80, -0.14, base + 0.10, base + h - 0.10, posterSlate, 0.007);
    q(0.28, 0.80, base + 0.10, base + h - 0.10, posterNavy, 0.007);
    q(-0.08, 0.22, base + 0.20, base + 0.72, posterOchre, 0.007);
  }
  return (adBoardCache = finishTintedMesh(mesh, 1.5));
}

const trackSignCache = new Map<string, CityMesh>();
function buildTrackSignMesh(trackNum: "5" | "6"): CityMesh {
  const cached = trackSignCache.get(trackNum);
  if (cached) return cached;
  const mesh = cityMesh();
  const w = 1.02, h = 0.44, d = 0.11;
  const face = selfLit("#ffffff");
  mesh.box(0, -h / 2, 0, w, h, d, "#17325c");
  for (const hx of [-0.34, 0.34]) tube(mesh, [hx, h / 2 + 0.006, 0], [hx, h / 2 + 1.8, 0], 0.022, 6, "#55606a");
  const lines = trackNum === "6"
    ? ["S3 Erkner", "S5 Strausberg", "S7 Ahrensfelde"]
    : ["S3 Spandau", "S5 Westkreuz", "S7 Potsdam Hbf"];
  for (const dir of [1, -1] as const) {
    const rev = dir < 0;
    const xPos = (lx: number) => dir * lx;
    drawSignLine(mesh, trackNum, {
      x: xPos(-0.34), y: -0.11, z: dir * (d / 2 + 0.008), height: 0.27, width: 0.24, depth: 0, face, reverse: rev,
    });
    lines.forEach((line, idx) => {
      drawSignLine(mesh, line, {
        x: xPos(0.16), y: 0.08 - idx * 0.10, z: dir * (d / 2 + 0.008), height: 0.068, width: 0.56,
        depth: 0, face, reverse: rev,
      });
    });
  }
  const built = boostSelfLitMesh(finishTintedMesh(mesh, 1.9), 2.1);
  trackSignCache.set(trackNum, built);
  return built;
}

let noticeSignCache: CityMesh | undefined;
function buildNoticeSignMesh(): CityMesh {
  if (noticeSignCache) return noticeSignCache;
  const mesh = cityMesh();
  // Round grey steel pole carrying dark blue "i" sign and ochre-orange non-smoking notice board.
  tube(mesh, [0, 0, 0], [0, 3.15, 0], 0.042, 8, "#6a7178");
  mesh.box(-0.46, 2.38, 0, 0.88, 0.56, 0.06, "#17325c");
  mesh.box(0.42, 2.38, 0, 0.82, 0.54, 0.04, "#cc8636");
  for (const dir of [1, -1] as const) {
    const rev = dir < 0;
    // Keep "i" strictly on the blue panel (x = -0.46) and dark text strictly on the ochre panel (x = +0.42) on both sides.
    drawSignLine(mesh, "i", {
      x: -0.46, y: 2.54, z: dir * 0.038, height: 0.24, width: 0.22, depth: 0, face: selfLit("#ffffff"), reverse: rev,
    });
    drawSignLine(mesh, "Rauchfreier Bahnhof", {
      x: 0.42, y: 2.74, z: dir * 0.028, height: 0.068, width: 0.72, depth: 0, face: "#1f2428", reverse: rev,
    });
    drawSignLine(mesh, "Non-Smoking Station", {
      x: 0.42, y: 2.62, z: dir * 0.028, height: 0.056, width: 0.72, depth: 0, face: "#2f3438", reverse: rev,
    });
  }
  return (noticeSignCache = boostSelfLitMesh(finishTintedMesh(mesh, 3.25), 2.0));
}

let stairNameTextCache: CityMesh | undefined;
function buildStairNameTextMesh(): CityMesh {
  if (stairNameTextCache) return stairNameTextCache;
  const mesh = cityMesh();
  const face = selfLit("#f1f3f5");
  for (const dir of [1, -1] as const) {
    const rev = dir < 0;
    const xPos = (lx: number) => dir * lx;
    drawSignLine(mesh, "S", {
      x: xPos(-1.05), y: -0.095, z: dir * 0.044, height: 0.19, width: 0.20, depth: 0, face, reverse: rev,
    });
    drawSignLine(mesh, "Friedrichstraße", {
      x: xPos(0.14), y: -0.095, z: dir * 0.044, height: 0.20, width: 1.96, depth: 0, face, reverse: rev,
    });
  }
  return (stairNameTextCache = boostSelfLitMesh(finishTintedMesh(mesh, 1.4), 2.0));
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

/** Returns TrafficInstance placements for sculpted Friedrichstraße platform benches, bins, vitrines, ad boards & track signs. */
export function berlinPlatformPropInstances(cover: MapCover | undefined): TrafficInstance[] {
  if (!cover) return [];
  const platY = VIADUCT_TRACK_Y + PLATFORM_OVER_TRACK;
  const unit = 1 / CITY_UNIT;
  const turn: readonly [number, number] = [Math.cos(stationYaw), Math.sin(stationYaw)];
  const acrossHeading = stationYaw + Math.PI / 2;
  const acrossTurn: readonly [number, number] = [Math.cos(acrossHeading), Math.sin(acrossHeading)];
  const bench = buildDbBenchMesh();
  const bin = buildDbBinMesh();
  const vitrine = buildDbVitrineMesh();
  const adBoard = buildDbAdBoardMesh();
  const notice = buildNoticeSignMesh();
  const track5 = buildTrackSignMesh("5");
  const track6 = buildTrackSignMesh("6");
  const out: TrafficInstance[] = [];
  const push = (id: string, u: number, v: number, margin: number, mesh: CityMesh, hMetres = 0, across = false) => {
    if (margin > 0 && !isClearDeck(cover, u, v, margin)) return;
    const [x, , z] = stationPoint(u, v, 0);
    out.push({
      id, mode: "boat", model: "boat", at: [x, platY + hMetres * unit, z],
      heading: across ? acrossHeading : stationYaw, turn: across ? acrossTurn : turn,
      scale: unit, step: 0, ink: INK, mesh,
    });
  };
  PLATFORM_BENCH_SPOTS.forEach(([u, v], i) => push(`platform-prop/berlin-bench-${i}`, u, v, 0.85, bench));
  PLATFORM_BIN_SPOTS.forEach(([u, v], i) => push(`platform-prop/berlin-bin-${i}`, u, v, 0.55, bin));
  PLATFORM_VITRINE_SPOTS.forEach(([u, v], i) => push(`platform-prop/berlin-vitrine-${i}`, u, v, 0.75, vitrine));
  // Horizontal ad boards on perforated posts directly behind the primary bench zones.
  PLATFORM_AD_SPOTS.forEach(([u, v], i) => push(`platform-prop/berlin-ad-${i}`, u, v, 0.85, adBoard));
  // Pole-mounted blue "i" + ochre-orange non-smoking notice sign near each clock bay.
  PLATFORM_NOTICE_US.forEach((u, i) => push(`platform-prop/berlin-notice-${i}`, u, SPINE_V, 0.5, notice));
  // Overhead Track 5 and Track 6 signs with small service lines flanking both sides of the stairwells.
  EXIT_SIGN_US.forEach((u, i) => {
    push(`platform-prop/berlin-track6-${i}`, u, SPINE_V - 1.95, 0, track6, 3.55, true);
    push(`platform-prop/berlin-track5-${i}`, u, SPINE_V + 1.95, 0, track5, 3.55, true);
  });
  // Plain vector lettering on the stair-head DB nameboards (instanced to save static tile vertices).
  const stairText = buildStairNameTextMesh();
  let stairIdx = 0;
  for (const ring of cover.rings.slice(1)) {
    const frame = analyzePlatformHole(ring);
    if (!frame || frame.kind !== "stair" || frame.length < 8 * unit || frame.width < 3 * unit) continue;
    const uPost = -frame.entrySign * (frame.length / 2 + 0.02);
    const [x, y, z] = localHolePoint(frame, uPost, 0, platY + 2.36 * unit);
    const hdg = Math.atan2(frame.n[1], frame.n[0]);
    out.push({
      id: `platform-prop/berlin-stair-name-${stairIdx++}`,
      mode: "boat", model: "boat", at: [x, y, z],
      heading: hdg, turn: [Math.cos(hdg), Math.sin(hdg)],
      scale: unit, step: 0, ink: INK, mesh: stairText,
    });
  }
  return out;
}
