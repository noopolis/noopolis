// 3D hardware primitives and live simulation-synced analog station clocks
// (Amsterdam NS, Tokyo JR East, Florence RFI Solari) for city station screens.
import {
  cityMesh, selfLit, type CityMesh, type Material,
} from "../../../shared/three/index.ts";
import type { Point } from "../../../shared/layout/index.ts";

export interface SimClockParts {
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
  readonly hhmm: string;
  readonly hhmmss: string;
}

/** Converts simulation seconds of day into exact 24-hour clock components to the second. */
export function simClockParts(simSecondsOfDay: number): SimClockParts {
  const wrapped = ((Math.floor(simSecondsOfDay) % 86400) + 86400) % 86400;
  const hours = Math.floor(wrapped / 3600);
  const minutes = Math.floor((wrapped % 3600) / 60);
  const seconds = wrapped % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return { hours, minutes, seconds, hhmm: `${pad(hours)}:${pad(minutes)}`, hhmmss: `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` };
}

/** Formats a future departure clock time (HH:MM) from simulation time plus remaining seconds. */
export function formatDepartureClockTime(simSecondsOfDay: number, remainingSeconds: number): string {
  return simClockParts(simSecondsOfDay + Math.max(0, remainingSeconds)).hhmm;
}

/** Draws a vertical cylindrical pole in local metres. */
export function roundPole(
  mesh: CityMesh, x: number, y0: number, y1: number, r: number, color: Material, sides = 8,
): void {
  const r0: Point[] = [], r1: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    r0.push([x + Math.cos(a) * r, y0, Math.sin(a) * r]);
    r1.push([x + Math.cos(a) * r, y1, Math.sin(a) * r]);
  }
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    mesh.face([r0[i]!, r0[next]!, r1[next]!, r1[i]!], color, 0.78 + 0.18 * Math.cos((i / sides) * Math.PI * 2 - 0.6));
  }
}

/** Draws a slightly bevelled rectangular housing in local metres. */
export function bevelBox(
  mesh: CityMesh, cx: number, y0: number, cz: number, w: number, h: number, d: number, r: number, color: Material,
): void {
  const b = Math.min(r, w * 0.3, h * 0.3, d * 0.3);
  const hw = w / 2, hd = d / 2, y1 = y0 + h;
  const ring = (y: number, inset: number): Point[] => {
    const x0 = cx - hw + inset, x1 = cx + hw - inset;
    const z0 = cz - hd + inset, z1 = cz + hd - inset;
    const k = Math.max(0.002, b * 0.72);
    return [[x0 + k, y, z0], [x1 - k, y, z0], [x1, y, z0 + k], [x1, y, z1 - k],
      [x1 - k, y, z1], [x0 + k, y, z1], [x0, y, z1 - k], [x0, y, z0 + k]];
  };
  const levels = [ring(y0, b), ring(y0 + b, 0), ring(y1 - b, 0), ring(y1, b)];
  mesh.face([...levels[0]!].reverse(), color, 0.58);
  mesh.face(levels[3]!, color, 0.98);
  const shades = [0.70, 0.86, 0.95];
  for (let li = 0; li < 3; li++) {
    const lo = levels[li]!, hi = levels[li + 1]!;
    for (let i = 0; i < 8; i++) {
      const next = (i + 1) % 8;
      mesh.face([lo[i]!, lo[next]!, hi[next]!, hi[i]!], color, shades[li]! * (0.88 + 0.12 * Math.cos((i / 8) * Math.PI * 2 - 0.6)));
    }
  }
}

/** Draws a recessed perimeter bezel around a double-sided screen housing. */
export function addRecessedBezel(
  mesh: CityMesh, cx: number, w: number, h: number, d: number,
  topB: number, botB: number, sideB: number, lipD: number, color: Material,
): void {
  const hh = h / 2;
  for (const dir of [1, -1] as const) {
    const fz = dir * (d / 2 - lipD / 2);
    mesh.box(cx, hh - topB, fz, w, topB, lipD, color);
    mesh.box(cx, -hh, fz, w, botB, lipD, color);
    mesh.box(cx - w / 2 + sideB / 2, -hh, fz, sideB, h, lipD, color);
    mesh.box(cx + w / 2 - sideB / 2, -hh, fz, sideB, h, lipD, color);
  }
}

/** Adds fine stainless-steel bird spikes along the top edge of an outdoor station sign or screen. */
export function addBirdSpikes(
  mesh: CityMesh, x0: number, x1: number, yTop: number, count: number, color: Material = "#9aa2a8",
): void {
  const n = Math.max(2, count);
  mesh.box((x0 + x1) / 2, yTop, 0, x1 - x0, 0.009, 0.018, "#6f767c");
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / (n - 1);
    for (const s of [-1, 1] as const) {
      mesh.face([[x - 0.003, yTop, 0], [x + 0.003, yTop, 0],
        [x + s * 0.018, yTop + 0.085, s * 0.022], [x + s * 0.014, yTop + 0.085, s * 0.022]], color);
    }
  }
}

/** Adds a slim power/data cable running neatly beside a ceiling hanger pipe. */
export function addPowerCable(
  mesh: CityMesh, x: number, y0: number, y1: number, zOff = -0.030, color: Material = "#1b1e22",
): void {
  mesh.box(x, y0, zOff, 0.014, y1 - y0, 0.014, color);
  const clips = Math.max(2, Math.floor((y1 - y0) / 0.45));
  for (let i = 1; i < clips; i++) {
    const cy = y0 + ((y1 - y0) * i) / clips;
    mesh.box(x, cy, zOff * 0.5, 0.056, 0.016, Math.abs(zOff) + 0.045, "#2b3036");
  }
}

/** Adds twin round overhead suspension pipes with collar mounts and an optional power cable. */
export function addTwinHangers(
  mesh: CityMesh, halfSpan: number, yTop: number, rise: number, radius: number, color: Material, withCable = true,
): void {
  for (const hx of [-halfSpan, halfSpan]) {
    roundPole(mesh, hx, yTop, yTop + rise, radius, color);
    mesh.box(hx, yTop, 0, radius * 3.4, 0.024, radius * 3.4, "#2a3036");
  }
  if (withCable) addPowerCable(mesh, -halfSpan, yTop + 0.02, yTop + rise - 0.04, -(radius + 0.008));
}

/** Draws a flat filled circle on the z-plane facing dir (+1 or -1). */
export function drawFaceDisc(
  mesh: CityMesh, cx: number, cy: number, z: number, r: number, segments: number, color: Material, dir: 1 | -1,
): void {
  const xPos = (lx: number) => dir * lx;
  const pts: Point[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push([xPos(cx + Math.cos(a) * r), cy + Math.sin(a) * r, z]);
  }
  mesh.face(dir > 0 ? pts : [...pts].reverse(), color, 1);
}

/** Draws a flat hollow ring on the z-plane facing dir (+1 or -1). */
export function drawFaceRing(
  mesh: CityMesh, cx: number, cy: number, z: number, rIn: number, rOut: number, segments: number, color: Material, dir: 1 | -1,
): void {
  const xPos = (lx: number) => dir * lx;
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
    const p0: Point = [xPos(cx + Math.cos(a0) * rIn), cy + Math.sin(a0) * rIn, z];
    const p1: Point = [xPos(cx + Math.cos(a0) * rOut), cy + Math.sin(a0) * rOut, z];
    const p2: Point = [xPos(cx + Math.cos(a1) * rOut), cy + Math.sin(a1) * rOut, z];
    const p3: Point = [xPos(cx + Math.cos(a1) * rIn), cy + Math.sin(a1) * rIn, z];
    mesh.face(dir > 0 ? [p0, p1, p2, p3] : [p3, p2, p1, p0], color, 1);
  }
}

/** Draws a flat quad in board-local (x, y) on face z with correct winding for dir (+1 or -1). */
export function drawFaceRect(
  mesh: CityMesh, x0: number, x1: number, y0: number, y1: number, z: number, color: Material, dir: 1 | -1,
): void {
  const xPos = (lx: number) => dir * lx;
  const pts: Point[] = [[xPos(x0), y0, z], [xPos(x1), y0, z], [xPos(x1), y1, z], [xPos(x0), y1, z]];
  mesh.face(dir > 0 ? pts : [...pts].reverse(), color, 1);
}

/** Adds subtle diagonal specular reflection bands across cover glass without washing out text. */
export function addGlassReflection(
  mesh: CityMesh, x0: number, x1: number, y0: number, y1: number, z: number, dir: 1 | -1, tintHex: string,
): void {
  const xPos = (lx: number) => dir * lx;
  const w = x1 - x0, col = selfLit(tintHex);
  for (const [f0, f1] of [[0.10, 0.22], [0.56, 0.65]] as const) {
    const ax = x0 + w * f0, bx = x0 + w * f1;
    const skew = Math.min(w * 0.10, (y1 - y0) * 0.35);
    const pts: Point[] = [[xPos(ax), y0, z], [xPos(bx), y0, z],
      [xPos(Math.min(x1, bx + skew)), y1, z], [xPos(Math.min(x1, ax + skew)), y1, z]];
    mesh.face(dir > 0 ? pts : [...pts].reverse(), col, 1);
  }
}

export type AnalogClockStyle = "ns" | "jr" | "solari";

function clockHandBar(
  mesh: CityMesh, cx: number, cy: number, z: number, dir: 1 | -1,
  angleRad: number, r0: number, r1: number, halfW: number, color: Material,
): void {
  const xPos = (lx: number) => dir * lx;
  const sx = Math.sin(angleRad), sy = Math.cos(angleRad);
  const px = sy * halfW, py = -sx * halfW;
  const pt = (r: number, side: number): Point => [xPos(cx + sx * r + px * side), cy + sy * r + py * side, z];
  const quad = [pt(r0, -1), pt(r1, -1), pt(r1, 1), pt(r0, 1)];
  mesh.face(dir > 0 ? quad : [...quad].reverse(), color, 1);
}

/** Draws an authentic live analog station clock face tracking simulation time to the second, on a `dial` of its own colour if given. */
export function drawAnalogClockFace(
  mesh: CityMesh, cx: number, cy: number, z: number, radius: number,
  simSecondsOfDay: number, style: AnalogClockStyle, dir: 1 | -1, dial?: string,
): void {
  const { hours, minutes, seconds } = simClockParts(simSecondsOfDay);
  const zStep = dir * 0.0025;
  const rimCol = style === "ns" ? "#3b4249" : style === "solari" ? "#1c2025" : "#2e3338";
  const dialCol = selfLit(dial ?? "#e2e5ea");
  const markCol = style === "ns" ? "#163c8c" : "#161a1f";
  const handCol = style === "ns" ? "#1d2430" : "#15191e";
  const secCol = style === "ns" ? "#c9252d" : style === "jr" ? "#cc2a24" : "#22262b";

  drawFaceDisc(mesh, cx, cy, z - zStep * 0.6, radius * 1.05, 28, rimCol, dir);
  drawFaceDisc(mesh, cx, cy, z, radius, 28, dialCol, dir);
  if (!dial) addGlassReflection(mesh, cx - radius * 0.68, cx + radius * 0.68, cy - radius * 0.68, cy + radius * 0.68, z + zStep * 0.4, dir, "#eef1f6");

  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    if (i % 5 === 0) {
      const rIn = style === "ns" ? radius * 0.72 : radius * (i % 15 === 0 ? 0.68 : 0.74);
      const hw = radius * (style === "ns" ? 0.044 : i % 15 === 0 ? 0.042 : 0.030);
      clockHandBar(mesh, cx, cy, z + zStep, dir, a, rIn, radius * 0.90, hw, markCol);
    } else if (style === "ns") {
      drawFaceDisc(mesh, cx + Math.sin(a) * radius * 0.86, cy + Math.cos(a) * radius * 0.86, z + zStep, radius * 0.018, 6, markCol, dir);
    } else {
      clockHandBar(mesh, cx, cy, z + zStep, dir, a, radius * 0.84, radius * 0.91, radius * 0.011, markCol);
    }
  }

  const secFrac = style === "ns" ? Math.min(1, seconds / 58.5) : seconds / 60;
  const secAngle = secFrac * Math.PI * 2;
  const minAngle = ((minutes + (style === "ns" ? 0 : seconds / 60)) / 60) * Math.PI * 2;
  const hourAngle = (((hours % 12) + minutes / 60 + seconds / 3600) / 12) * Math.PI * 2;

  clockHandBar(mesh, cx, cy, z + zStep * 2, dir, hourAngle, -radius * 0.14, radius * 0.56, radius * 0.048, handCol);
  clockHandBar(mesh, cx, cy, z + zStep * 3, dir, minAngle, -radius * 0.18, radius * 0.82, radius * 0.036, handCol);

  if (style === "ns") {
    clockHandBar(mesh, cx, cy, z + zStep * 4, dir, secAngle, -radius * 0.22, radius * 0.49, radius * 0.014, secCol);
    clockHandBar(mesh, cx, cy, z + zStep * 4, dir, secAngle, radius * 0.67, radius * 0.85, radius * 0.013, secCol);
    drawFaceRing(mesh, cx + Math.sin(secAngle) * radius * 0.58, cy + Math.cos(secAngle) * radius * 0.58, z + zStep * 4.2, radius * 0.068, radius * 0.105, 12, secCol, dir);
    drawFaceDisc(mesh, cx, cy, z + zStep * 4.5, radius * 0.042, 10, secCol, dir);
  } else {
    clockHandBar(mesh, cx, cy, z + zStep * 4, dir, secAngle, -radius * 0.20, radius * 0.82, radius * 0.013, secCol);
    drawFaceDisc(mesh, cx, cy, z + zStep * 4.5, radius * 0.045, 10, handCol, dir);
  }
}

/**
 * Adds a ground-standing twin-post platform gantry (two round posts anchored at `bottomY` plus a crossbeam)
 * for open-air platforms without a live overhead roof. Frames the cabinet on both sides when `postHalfSpan`
 * clears the board width, or supports cleanly under `boardBottomY` when platform width requires narrower spacing.
 */
export function addPlatformPosts(
  mesh: CityMesh,
  postHalfSpan: number,
  bottomY: number,
  boardBottomY: number,
  boardTopY: number,
  boardHalfW: number,
  radius: number,
  color: Material,
): void {
  const frameSides = postHalfSpan >= boardHalfW + radius + 0.02;
  const topY = frameSides ? boardTopY + 0.08 : boardBottomY;
  const beamY = frameSides ? boardTopY + 0.04 : boardBottomY - 0.045;
  for (const px of [-postHalfSpan, postHalfSpan]) {
    roundPole(mesh, px, bottomY, topY, radius, color);
    mesh.box(px, bottomY, 0, radius * 3.4, 0.04, radius * 3.4, "#24282e");
  }
  mesh.box(0, beamY, 0, postHalfSpan * 2 + radius * 2.4, 0.055, radius * 2.2, color);
  if (frameSides) {
    const braceX = Math.min(boardHalfW * 0.65, postHalfSpan - 0.12);
    for (const bx of [-braceX, braceX]) {
      roundPole(mesh, bx, boardTopY, beamY + 0.02, Math.max(0.016, radius * 0.55), color);
    }
  }
}

export { cityMesh, selfLit };
