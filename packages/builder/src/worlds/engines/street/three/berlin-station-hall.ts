import { cityMesh, drawSignLine } from "../../../shared/three/index.ts";
import { rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { beam, block } from "./city-detail-parts.ts";
import { BAY, BAYS, WEST, columns, metres, stationPoint as at, stationYaw } from "./berlin-friedrichstrasse.ts";

// Weathered Berlin Stadtbahn ironwork (dusty upper steel, darker lower piers, rust stains at joints),
// pale hazy frosted roof & side glazing (encoded with g = -1 - g for daylight outlookLight, dark at night),
// cream-painted wood roof boarding, and warm cream clock dial.
const glaze = (hex: string): Rgb => { const [r, g, b] = rgb(hex); return [r, -1 - g, b]; };
const IRON = rgb("#24292e"), STEEL = rgb("#3b4147"), STEEL_DUST = rgb("#4c5258");
const STEEL_BASE = rgb("#1d2125"), EDGE = rgb("#555b60");
const RUST = rgb("#4a3629"), RUST_DARK = rgb("#3a2b21");
const ROOF_GLASS = glaze("#ebeae2"), ROOF_GLASS_SUN = glaze("#f3eedd"), ROOF_DIRT = glaze("#a8aaa3");
const SIDE_GLASS = glaze("#dfe3e4"), SIDE_DIRT = glaze("#b2b7b8");
const LINING = rgb("#cfc7b0"), SOFFIT = rgb("#b8b09b"), BOARD_SEAM = rgb("#938b78"), STONE = rgb("#7c7870");
const COPPER = rgb("#646a6e"), WHITE = rgb("#f4f2ea"), BLUE = rgb("#17325c");
const INK = rgb("#162c52"), TICK_BLACK = rgb("#181c20"), RED = rgb("#de3c1a");
const WARN_YELLOW = rgb("#d8b22c"), WARN_BLACK = rgb("#1a1d20"), SPIKE = rgb("#969ea4");
const DIAL: Rgb = [0.97, 0.94, -3.82]; // Cream-white DB Bahnhofsuhr dial.
const LAMP: Rgb = [0.96, 0.97, -1.85];

// Fractions of the half-span from the eaves to the ridge. A steep curved
// haunch carries the shallower, straight roof lights above the island.
const profile = [[0, 7.65], [0.07, 8.86], [0.18, 9.84], [0.32, 10.51],
  [0.4, 10.78], [0.78, 11.72], [1, 12.27]] as const;

export function archHeight(f: number, regional: boolean): number {
  const af = Math.max(0, Math.min(1, f));
  for (let i = 1; i < profile.length; i++) {
    const [f0, h0] = profile[i - 1]!, [f1, h1] = profile[i]!;
    if (af <= f1) {
      const t = (af - f0) / (f1 - f0);
      return h0 + t * (h1 - h0) + (regional ? 0.54 * af : 0);
    }
  }
  return profile[profile.length - 1]![1] + (regional ? 0.54 : 0);
}

function rib(sink: BackdropSink, u: number, v: number, centre: number, regional: boolean): void {
  const corner = (i: number, du: number, dy: number) => {
    const [f, h] = profile[i]!;
    return at(u + du, v + (centre - v) * f, h + dy + (regional ? 0.54 * f : 0));
  };
  for (let i = 1; i < profile.length; i++) {
    // Deep web (dustier on upper arch spans, darker near eaves) with wider bottom flange.
    const web = i >= 4 ? STEEL_DUST : i === 1 ? STEEL_BASE : STEEL;
    sink.quad(corner(i - 1, 0, 0), corner(i, 0, 0), corner(i, 0, -0.5), corner(i - 1, 0, -0.5), web);
    sink.quad(corner(i - 1, -0.14, -0.5), corner(i - 1, 0.14, -0.5),
      corner(i, 0.14, -0.5), corner(i, -0.14, -0.5), i === 1 ? RUST_DARK : IRON);
  }
  // Darker soot-stained haunch gusset with warm rust drip along the riveted column joint.
  sink.quad(at(u, v, 5.3), at(u, v, 7.2), corner(2, 0, -0.45), corner(1, 0, -0.9), STEEL_BASE);
  sink.quad(at(u, v, 7.05), at(u, v, 7.55), corner(1, 0, -0.52), corner(1, 0, -0.82), RUST);
}

function roof(sink: BackdropSink, u: number, v: number, centre: number, next: number, mid: number, regional: boolean): void {
  const atFrac = (f: number, t: number, dy = 0): Point3 => {
    const start = v + (centre - v) * f, end = next + (mid - next) * f;
    return at(u + BAY * t, start + (end - start) * t, archHeight(f, regional) + dy);
  };
  const point = (i: number, t: number, dy = 0): Point3 => atFrac(profile[i]![0], t, dy);
  const bars = regional ? 5 : 7;
  const sunGlass = v > centre ? ROOF_GLASS_SUN : ROOF_GLASS;
  for (let i = 1; i < profile.length; i++) {
    if (i <= 4) {
      sink.quad(point(i - 1, 0), point(i, 0), point(i, 1), point(i - 1, 1), i === 1 ? SOFFIT : LINING);
      // Cream-painted wooden roof plank seam lines running lengthwise between arches.
      if (!regional && i >= 2) {
        const fMid = (profile[i - 1]![0] + profile[i]![0]) / 2;
        sink.quad(atFrac(fMid, 0, -0.015), atFrac(fMid + 0.012, 0, -0.015),
          atFrac(fMid + 0.012, 1, -0.015), atFrac(fMid, 1, -0.015), BOARD_SEAM);
      }
    } else {
      // Pale hazy translucent-look skylight glass sheet behind glazing bars, with grime strips along purlins.
      sink.quad(point(i - 1, 0, 0.03), point(i, 0, 0.03), point(i, 1, 0.03), point(i - 1, 1, 0.03), sunGlass);
      const f0 = profile[i - 1]![0], f1 = profile[i]![0];
      sink.quad(atFrac(f0, 0, 0.022), atFrac(f0 + (f1 - f0) * 0.14, 0, 0.022),
        atFrac(f0 + (f1 - f0) * 0.14, 1, 0.022), atFrac(f0, 1, 0.022), ROOF_DIRT);
      for (let j = 1; j < bars; j++) {
        const t = j / bars;
        sink.quad(point(i - 1, t), point(i, t), point(i, t + 0.013), point(i - 1, t + 0.013), STEEL);
      }
    }
    sink.quad(point(i, 0), point(i, 1), point(i, 1, -0.14), point(i, 0, -0.14), IRON);
  }
  // Intermediate horizontal skylight purlins give the glass lantern its historic iron grid.
  for (const f of regional ? [0.6] : [0.53, 0.66, 0.89]) {
    sink.quad(atFrac(f, 0), atFrac(f, 1), atFrac(f, 1, -0.09), atFrac(f, 0, -0.09), IRON);
  }
  // Longitudinal purlin, long slender twin tube lamps, and high-voltage yellow warning triangles at roof edge.
  sink.quad(point(3, 0, -0.46), point(3, 1, -0.46), point(3, 1, -0.58), point(3, 0, -0.58), STEEL);
  if (!regional) {
    sink.quad(point(3, 0, -0.68), point(3, 1, -0.68), point(3, 1, -0.74), point(3, 0, -0.74), COPPER);
    for (const t of [0.22, 0.78]) {
      sink.quad(point(3, t - 0.003, -0.55), point(3, t + 0.003, -0.55),
        point(3, t + 0.003, -0.96), point(3, t - 0.003, -0.96), STEEL);
    }
    // Long thin fluorescent tube lamp fixture hanging horizontally along the haunch.
    sink.quad(point(3, 0.16, -0.92), point(3, 0.84, -0.92), point(3, 0.84, -0.97), point(3, 0.16, -0.97), STEEL);
    sink.quad(atFrac(0.312, 0.17, -0.985), atFrac(0.312, 0.83, -0.985),
      atFrac(0.328, 0.83, -0.985), atFrac(0.328, 0.17, -0.985), LAMP);
    // Yellow high-voltage warning triangle hanging at the roof eave edge (>= 7 mm per layer).
    const wu = u + BAY * 0.5, wv = v + (centre - v) * 0.06, wh = 6.92;
    for (const side of [-1, 1] as const) {
      const d0 = side * 0.006, d1 = side * 0.013, d2 = side * 0.020;
      sink.triangle(at(wu + d0, wv - 0.18, wh - 0.24), at(wu + d0, wv + 0.18, wh - 0.24), at(wu + d0, wv, wh + 0.08), WARN_BLACK);
      sink.triangle(at(wu + d1, wv - 0.145, wh - 0.215), at(wu + d1, wv + 0.145, wh - 0.215), at(wu + d1, wv, wh + 0.035), WARN_YELLOW);
      sink.quad(at(wu + d2, wv - 0.025, wh - 0.16), at(wu + d2, wv + 0.025, wh - 0.16),
        at(wu + d2, wv + 0.015, wh - 0.05), at(wu + d2, wv - 0.015, wh - 0.05), WARN_BLACK);
    }
  }
}

export function windowBay(sink: BackdropSink, u: number, v: number, next: number, regional: boolean): void {
  const out = regional ? 0.03 : -0.03;
  const pt = (t: number, h: number, dv = 0) => at(u + BAY * t, v + (next - v) * t + dv, h);
  // Darker weathered lower spandrel apron with rust drip along ledge (10 mm inside), plus eaves fascia girder.
  sink.quad(pt(0, 0.4), pt(1, 0.4), pt(1, 1.42), pt(0, 1.42), STEEL_BASE);
  sink.quad(pt(0, 1.32, -out * 0.35), pt(1, 1.32, -out * 0.35), pt(1, 1.38, -out * 0.35), pt(0, 1.38, -out * 0.35), RUST_DARK);
  sink.quad(pt(0, 1.38), pt(1, 1.38), pt(1, 1.46), pt(0, 1.46), IRON);
  sink.quad(pt(0, 7.36), pt(1, 7.36), pt(1, 7.65), pt(0, 7.65), STEEL);
  sink.quad(pt(0, 7.32), pt(1, 7.32), pt(1, 7.40), pt(0, 7.40), IRON);
  sink.quad(pt(0, 7.58), pt(1, 7.58), pt(1, 7.66), pt(0, 7.66), IRON);
  if (regional) {
    // Pale hazy frosted glazing across upper regional side wall (keeps lower street view open).
    sink.quad(pt(0, 3.0, out), pt(1, 3.0, out), pt(1, 7.36, out), pt(0, 7.36, out), SIDE_GLASS);
    for (const h of [3.0, 4.55, 6.05]) sink.quad(pt(0, h - 0.04), pt(1, h - 0.04), pt(1, h + 0.04), pt(0, h + 0.04), IRON);
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      sink.quad(pt(t, 1.42), pt(t, 7.36), pt(t + 0.008, 7.36), pt(t + 0.008, 1.42), STEEL);
    }
    return;
  }
  // Pale hazy upper side window glass (h = 2.74..7.36 m) with subtle grime streaks along major transoms.
  sink.quad(pt(0, 2.74, out), pt(1, 2.74, out), pt(1, 7.36, out), pt(0, 7.36, out), SIDE_GLASS);
  for (const h of [3.40, 5.38, 7.22]) {
    sink.quad(pt(0, h - 0.14, out * 0.7), pt(1, h - 0.14, out * 0.7), pt(1, h + 0.10, out * 0.7), pt(0, h + 0.10, out * 0.7), SIDE_DIRT);
  }
  // Dense historic Berlin iron glazing grid: 8 horizontal rows x 9 vertical panes per bay.
  sink.quad(pt(0, 0.88), pt(1, 0.88), pt(1, 0.93), pt(0, 0.93), IRON);
  for (const [h, d, col] of [
    [2.08, 0.026, STEEL], [2.74, 0.026, STEEL], [3.40, 0.058, IRON],
    [4.06, 0.026, STEEL], [4.72, 0.026, STEEL], [5.38, 0.058, IRON],
    [6.04, 0.026, STEEL], [6.70, 0.026, STEEL],
  ] as const) {
    sink.quad(pt(0, h - d), pt(1, h - d), pt(1, h + d), pt(0, h + d), col);
  }
  for (let i = 1; i < 9; i++) {
    const t = i / 9, major = i % 3 === 0, w = major ? 0.014 : 0.0055;
    sink.quad(pt(t - w / 2, 1.42), pt(t - w / 2, 7.36), pt(t + w / 2, 7.36), pt(t + w / 2, 1.42), major ? IRON : STEEL);
  }
  // Riveted corner knee-braces with subtle rust stain at the eaves girder joint.
  sink.triangle(pt(0, 6.55), pt(0.09, 7.36), pt(0, 7.36), RUST_DARK);
  sink.triangle(pt(1, 6.55), pt(1, 7.36), pt(0.91, 7.36), RUST_DARK);
}

// Glazed iron gable lunette closing each barrel vault end above train clearance.
function gable(sink: BackdropSink, u: number, left: number, right: number, regional: boolean): void {
  const centre = (left + right) / 2, half = (right - left) / 2;
  const chord = regional ? 7.45 : 5.6;
  const topAt = (v: number) => archHeight(1 - Math.abs(v - centre) / half, regional);
  const duGlass = u < 0 ? -0.04 : 0.04;
  // Pale hazy frosted lunette glass behind gable ironwork.
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const v0 = left + (right - left) * i / segs, v1 = left + (right - left) * (i + 1) / segs;
    sink.quad(at(u + duGlass, v0, chord), at(u + duGlass, v1, chord),
      at(u + duGlass, v1, topAt(v1)), at(u + duGlass, v0, topAt(v0)), SIDE_GLASS);
  }
  sink.quad(at(u, left, chord - 0.14), at(u, right, chord - 0.14), at(u, right, chord + 0.14), at(u, left, chord + 0.14), IRON);
  const cols = regional ? 12 : 10;
  for (let i = 1; i < cols; i++) {
    const v = left + (right - left) * i / cols, top = topAt(v);
    if (top <= chord + 0.25) continue;
    const major = i % 2 === 0, hw = major ? 0.055 : 0.028;
    sink.quad(at(u, v - hw, chord), at(u, v + hw, chord), at(u, v + hw, top), at(u, v - hw, top), major ? IRON : STEEL);
  }
  for (const h of regional ? [8.7, 10.0, 11.3] : [6.9, 8.2, 9.5, 10.8]) {
    let v0 = right, v1 = left;
    for (let i = 0; i <= 40; i++) {
      const v = left + (right - left) * i / 40;
      if (topAt(v) >= h) { v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    }
    if (v1 > v0 + 0.3) sink.quad(at(u, v0, h - 0.035), at(u, v1, h - 0.035), at(u, v1, h + 0.035), at(u, v0, h + 0.035), IRON);
  }
}

export function pier(sink: BackdropSink, u: number, v: number, divider: boolean): void {
  const [x, y, z] = at(u, v, -0.22);
  block(sink, x, y, z, metres(0.84), metres(1.02), metres(0.84), STONE, stationYaw);
  // Single column core with darker soot-weathered lower flange cladding and warm rust collars at base & arch joints.
  beam(sink, at(u, v, 0.8), at(u, v, 7.7), metres(0.39), STEEL);
  for (const side of [-1, 1]) {
    sink.quad(at(u - 0.26, v + side * 0.22, 0.8), at(u + 0.26, v + side * 0.22, 0.8),
      at(u + 0.26, v + side * 0.22, 3.2), at(u - 0.26, v + side * 0.22, 3.2), STEEL_BASE);
    sink.quad(at(u - 0.26, v + side * 0.22, 3.2), at(u + 0.26, v + side * 0.22, 3.2),
      at(u + 0.26, v + side * 0.22, 7.62), at(u - 0.26, v + side * 0.22, 7.62), IRON);
    sink.quad(at(u - 0.27, v + side * 0.228, 0.82), at(u + 0.27, v + side * 0.228, 0.82),
      at(u + 0.27, v + side * 0.228, 1.18), at(u - 0.27, v + side * 0.228, 1.18), RUST);
    sink.quad(at(u - 0.27, v + side * 0.228, 7.22), at(u + 0.27, v + side * 0.228, 7.22),
      at(u + 0.27, v + side * 0.228, 7.58), at(u - 0.27, v + side * 0.228, 7.58), RUST_DARK);
  }
  if (divider) gutter(sink, u, v);
}

/** Rainwater leaders down a column in the valley of the two barrels. */
export function gutter(sink: BackdropSink, u: number, v: number): void {
  beam(sink, at(u + 0.32, v, 7.62), at(u + 0.32, v, 1.4), metres(0.13), EDGE);
  beam(sink, at(u + 0.32, v, 1.4), at(u + 0.6, v, 0.8), metres(0.13), EDGE);
}

// Flat bar along an angle on the clock face (0 = 12 o'clock, 15 = 3 o'clock for the viewer).
function dialBar(
  sink: BackdropSink,
  p: (a: number, b: number, depth: number) => Point3,
  depth: number,
  side: 1 | -1,
  minutes: number,
  r0: number,
  r1: number,
  halfW: number,
  color: Rgb,
): void {
  const ang = minutes * Math.PI / 30;
  const dv = -side * Math.sin(ang), dh = Math.cos(ang);
  const pv = -dh * halfW, ph = dv * halfW;
  const pt = (r: number, k: number) => p(-0.5 + dv * r + pv * k, dh * r + ph * k, depth);
  sink.quad(pt(r0, -1), pt(r1, -1), pt(r1, 1), pt(r0, 1), color);
}

// Renders plain vector sign lettering (same font as departure boards and platform signs) into BackdropSink.
function drawNumeralSix(sink: BackdropSink, atFace: (a: number, b: number) => Point3): void {
  const mesh = cityMesh();
  drawSignLine(mesh, "6", { x: 0, y: -0.28, z: 0, height: 0.56, width: 0.44, depth: 0, face: "#ffffff" });
  for (const { points } of mesh.faces) {
    for (let i = 1; i + 1 < points.length; i++) {
      const a = points[0]!, b = points[i]!, c = points[i + 1]!;
      sink.triangle(atFace(a[0]!, a[1]!), atFace(b[0]!, b[1]!), atFace(c[0]!, c[1]!), WHITE);
    }
  }
}

// Suspended double-sided 3D DB Bahnhofsuhr (cream dial, black bar ticks, dark blue hands,
// orange-red second hand with open ring, thin dark case and bird spikes above), plus platform 6 sign.
function clock(sink: BackdropSink, u: number, v: number, roof: number): void {
  const p = (a: number, b: number, depth = 0) => at(u + depth, v + a, 5.5 + b);
  const halfDepth = 0.085;
  // Twin round-profile vertical hanger poles meet the tops of the clock and sign, never crossing their faces.
  beam(sink, p(-0.5, 0.41), p(-0.5, roof - 5.5), metres(0.044), STEEL);
  beam(sink, p(0.48, 0.41), p(0.48, roof - 5.5), metres(0.044), STEEL);
  beam(sink, p(-0.5, -0.49), p(-0.5, -0.41), metres(0.046), IRON);
  beam(sink, p(0.48, -0.49), p(0.48, -0.41), metres(0.046), IRON);
  beam(sink, p(-1.02, -0.45), p(1.02, -0.45), metres(0.056), IRON);
  // Thin 3D cylindrical clock drum housing (0.17 m deep) with cream-white backlit faces on both sides.
  const rim = (i: number, r: number, depth: number) =>
    p(-0.5 - r * Math.sin(i * Math.PI / 30), r * Math.cos(i * Math.PI / 30), depth);
  for (let i = 0; i < 60; i += 2.5) {
    sink.quad(rim(i, 0.415, -halfDepth), rim(i, 0.415, halfDepth),
      rim(i + 2.5, 0.415, halfDepth), rim(i + 2.5, 0.415, -halfDepth), IRON);
    for (const side of [-1, 1] as const) {
      const d = side * halfDepth;
      sink.triangle(p(-0.5, 0, d), rim(i, 0.382, d), rim(i + 2.5, 0.382, d), DIAL);
      sink.quad(rim(i, 0.382, d), rim(i, 0.415, d), rim(i + 2.5, 0.415, d), rim(i + 2.5, 0.382, d), IRON);
    }
  }
  // Fine stainless bird spikes bristling along the top arc of the clock case.
  for (const deg of [-34, -22, -10, 0, 10, 22, 34]) {
    const a = (deg * Math.PI) / 180;
    const sv = -0.5 + Math.sin(a) * 0.41, sh = Math.cos(a) * 0.41;
    sink.quad(p(sv - 0.004, sh, -0.005), p(sv + 0.004, sh, -0.005),
      p(sv + Math.sin(a) * 0.11 + 0.002, sh + Math.cos(a) * 0.11, 0.005),
      p(sv + Math.sin(a) * 0.11 - 0.002, sh + Math.cos(a) * 0.11, 0.005), SPIKE);
  }
  // 3D DB-blue platform 6 box; live departure boards hang directly below the crossbeam.
  const [sx, sy, sz] = p(0.48, -0.42, 0);
  block(sink, sx, sy, sz, metres(0.16), metres(0.84), metres(0.84), BLUE, stationYaw);
  for (const side of [-1, 1] as const) {
    const face = side * (halfDepth + 0.008);
    // DIN 41091 black bar marks without numbers: fine minute ticks + bold hour bars.
    for (let i = 0; i < 60; i++) {
      const hour = i % 5 === 0, major = i % 15 === 0;
      if (hour) {
        dialBar(sink, p, face, side, i, major ? 0.255 : 0.285, 0.362, major ? 0.019 : 0.012, TICK_BLACK);
      } else if (i % 2 === 0) {
        dialBar(sink, p, face, side, i, 0.332, 0.362, 0.0045, TICK_BLACK);
      }
    }
    // Dark navy-blue hour & minute hands + slender orange-red second hand with open ring at tip (>= 6 mm per layer).
    dialBar(sink, p, face + side * 0.006, side, 28.75, -0.06, 0.23, 0.023, INK);
    dialBar(sink, p, face + side * 0.012, side, 45, -0.07, 0.34, 0.016, INK);
    dialBar(sink, p, face + side * 0.018, side, 10, -0.08, 0.235, 0.006, RED);
    const sAng = 10 * Math.PI / 30, sv = -0.5 - side * 0.27 * Math.sin(sAng), sh = 0.27 * Math.cos(sAng);
    // Open orange-red ring (hollow circle) at the tip of the second hand + small hub.
    for (let k = 0; k < 8; k++) {
      const a0 = k * Math.PI / 4, a1 = (k + 1) * Math.PI / 4, rOut = 0.042, rIn = 0.024, hub = 0.018;
      sink.quad(
        p(sv + rIn * Math.cos(a0), sh + rIn * Math.sin(a0), face + side * 0.024),
        p(sv + rOut * Math.cos(a0), sh + rOut * Math.sin(a0), face + side * 0.024),
        p(sv + rOut * Math.cos(a1), sh + rOut * Math.sin(a1), face + side * 0.024),
        p(sv + rIn * Math.cos(a1), sh + rIn * Math.sin(a1), face + side * 0.024),
        RED,
      );
      sink.triangle(
        p(-0.5, 0, face + side * 0.024),
        p(-0.5 + hub * Math.cos(a0), hub * Math.sin(a0), face + side * 0.024),
        p(-0.5 + hub * Math.cos(a1), hub * Math.sin(a1), face + side * 0.024),
        RED,
      );
    }
    // Clean curved 6 oriented for both station approaches.
    const numDepth = side * 0.088;
    drawNumeralSix(sink, (a, b) => p(0.48 - side * a, b, numDepth));
  }
}

/** The S-Bahn hall's hanging clocks, lamps, speakers and cameras at one of the island's places, hung from `roof`. */
export function islandFitting(sink: BackdropSink, i: number, u: number, centre: number, roof = 12.2): void {
  if (i === 8 || i === 15) clock(sink, u, centre, roof + 0.02);
  if (i > 0 && i < BAYS) {
    // Center-spine suspended evening platform lamp (switches on at dusk via LAMP emissive channel).
    const [lx, ly, lz] = at(u, centre, 8.75);
    sink.quad(at(u - 0.02, centre, roof), at(u + 0.02, centre, roof), at(u + 0.02, centre, 8.85), at(u - 0.02, centre, 8.85), IRON);
    block(sink, lx, ly, lz, metres(0.46), metres(0.11), metres(0.46), IRON, stationYaw);
    sink.quad(at(u - 0.2, centre - 0.2, 8.74), at(u + 0.2, centre - 0.2, 8.74),
      at(u + 0.2, centre + 0.2, 8.74), at(u - 0.2, centre + 0.2, 8.74), LAMP);
    // Overhead PA loudspeaker and white CCTV camera every two bays along the S-Bahn hall.
    if (i % 2 === 0) {
      const [sx, sy, sz] = at(u + 0.16, centre - 2.4, 7.65);
      block(sink, sx, sy, sz, metres(0.24), metres(0.22), metres(0.32), STEEL, stationYaw);
      const [cx, cy, cz] = at(u - 0.18, centre + 2.3, 7.75);
      block(sink, cx, cy, cz, metres(0.34), metres(0.14), metres(0.15), WHITE, stationYaw);
    }
  }
}

// Each of the two mapped islands owns its roof. The shared valley, piers
// and regional wire hangers belong to the wider southern hall.
export function stationHall(sink: BackdropSink, regional: boolean): void {
  const n = regional ? 1 : 0, outer = regional ? 2 : 0;
  for (let i = 0; i <= BAYS; i++) {
    const u = WEST + i * BAY, row = columns(u), next = columns(u + BAY);
    pier(sink, u, row[outer], false);
    if (regional) {
      pier(sink, u, row[1], true);
      if (i % 2 === 0) beam(sink, at(u, row[1], 7.43), at(u, row[2], 7.43), metres(0.2), IRON);
    }
    const centre = (row[n] + row[n + 1]!) / 2, mid = (next[n] + next[n + 1]!) / 2;
    if (!regional) islandFitting(sink, i, u, centre);
    if (i === 0 || i === BAYS) gable(sink, u, row[n]!, row[n + 1]!, regional);
    for (const k of [n, n + 1]) {
      rib(sink, u, row[k]!, centre, regional);
      if (i < BAYS) roof(sink, u, row[k]!, centre, next[k]!, mid, regional);
    }
    if (i === BAYS) break;
    windowBay(sink, u, row[outer], next[outer], regional);
    if (regional) {
      beam(sink, at(u, row[1], 7.61), at(u + BAY, next[1], 7.61), metres(0.32), STEEL);
      beam(sink, at(u, row[1], 0.49), at(u + BAY, next[1], 0.49), metres(0.71), STONE);
    }
  }
}
