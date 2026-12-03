// Reusable architectural window and entry door builders for street and metropolis facades.
// Keeps geometry lean (boxes for real 3D frames/sills/thresholds, single quads for recessed glass & mullions).
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";

export type FacadeAxis = "z" | "x";
export type MullionPattern = "cross" | "horizontal" | "vertical" | "none";
export type DoorStyle = "residential" | "commercial" | "roman";

export interface FramedWindowSpec {
  axis: FacadeAxis;
  /** Wall surface coordinate along the normal axis (e.g. z + front * d / 2). */
  wallPos: number;
  /** Outward normal sign (+1 or -1). */
  out: 1 | -1;
  /** Center coordinate along the wall (x for axis "z", z for axis "x"). */
  along: number;
  /** Bottom Y of the framed window (including bottom sill). */
  y: number;
  /** Total outer width of the framed window. */
  width: number;
  /** Total outer height of the framed window. */
  height: number;
  /** Outer surround / jamb and lintel material. */
  frame: Material;
  /** Protruding bottom sill material (defaults to frame). */
  sill?: Material;
  /** Base glass hex color (without emissive wrapper; `lit` controls dusk glow). */
  glass: string;
  /** Whether the glass emits warm light after dusk. */
  lit?: boolean;
  /** Mullion / sash bar material (defaults to frame). */
  mullion?: Material;
  /** Mullion divider layout (defaults to "cross"). */
  mullions?: MullionPattern;
  /** Optional subtle upper-pane sheen tint for unlit glass. */
  sheen?: string;
}

export interface FramedDoorSpec {
  axis: FacadeAxis;
  /** Wall surface coordinate along the normal axis (e.g. z + front * d / 2). */
  wallPos: number;
  /** Outward normal sign (+1 or -1). */
  out: 1 | -1;
  /** Center coordinate along the wall (x for axis "z", z for axis "x"). */
  along: number;
  /** Floor/plinth base Y of the door opening. */
  y: number;
  /** Total outer width of the door opening (including jambs). */
  width: number;
  /** Total outer height of the door opening (including lintel). */
  height: number;
  /** Differentiates cozy residential doors, wider commercial/civic double doors, and Roman doors. */
  style: DoorStyle;
  /** Door leaf material. */
  leaf: Material;
  /** Jamb and lintel material. */
  frame: Material;
  /** Recessed entry threshold step material (defaults to warm stone). */
  threshold?: Material;
  /** Glass hex color for door lites and transom. */
  glass?: string;
  /** Whether the door glass / transom emits light after dusk. */
  lit?: boolean;
  /** Door handle / hardware material (defaults to warm brass). */
  hardware?: Material;
}

const WALL_CLEARANCE = 0.002;

function faceLight(axis: FacadeAxis, out: 1 | -1): number {
  if (axis === "z") return out > 0 ? 0.85 : 0.68;
  return out > 0 ? 0.9 : 0.73;
}

/** Places a 3D box projecting outward from `wallPos + out * depthStart` by `depthOut`. */
function wallBox(
  m: CitySolids,
  axis: FacadeAxis,
  wallPos: number,
  out: 1 | -1,
  along: number,
  yBase: number,
  alongW: number,
  height: number,
  depthStart: number,
  depthOut: number,
  color: Material,
): void {
  const normalCenter = wallPos + out * (depthStart + depthOut / 2);
  if (axis === "z") {
    m.box(along, yBase, normalCenter, alongW, height, depthOut, color);
  } else {
    m.box(normalCenter, yBase, along, depthOut, height, alongW, color);
  }
}

/** Places a single outward-facing quad (6 vertices) parallel to the wall at `wallPos + out * depthOffset`. */
function wallQuad(
  m: CitySolids,
  axis: FacadeAxis,
  wallPos: number,
  out: 1 | -1,
  along: number,
  yBase: number,
  alongW: number,
  height: number,
  depthOffset: number,
  color: Material,
  lightScale = 1,
): void {
  const u0 = along - alongW / 2;
  const u1 = along + alongW / 2;
  const n = wallPos + out * depthOffset;
  const light = faceLight(axis, out) * lightScale;
  if (axis === "z") {
    m.face(
      [
        [u0, yBase, n],
        [u1, yBase, n],
        [u1, yBase + height, n],
        [u0, yBase + height, n],
      ],
      color,
      light,
    );
  } else {
    m.face(
      [
        [n, yBase, u0],
        [n, yBase, u1],
        [n, yBase + height, u1],
        [n, yBase + height, u0],
      ],
      color,
      light,
    );
  }
}

/**
 * Draws a crisp recessed architectural window:
 * - Protruding bottom window sill that catches top light
 * - Projecting top lintel and side jambs creating real 3D reveal depth
 * - Recessed glass pane with subtle sheen (or warm dusk glow when lit)
 * - Clean mullion / crossbar divider
 */
export function framedWindow(m: CitySolids, spec: FramedWindowSpec): void {
  const {
    axis,
    wallPos,
    out,
    along,
    y,
    width,
    height,
    frame,
    sill = frame,
    glass,
    lit = false,
    mullion = frame,
    mullions = "cross",
    sheen = "#b9d4d6",
  } = spec;

  const jambW = Math.max(0.036, Math.min(0.068, width * 0.11));
  const lintelH = Math.max(0.044, Math.min(0.078, height * 0.11));
  const sillH = Math.max(0.04, Math.min(0.068, height * 0.095));
  const innerW = Math.max(0.12, width - jambW * 2);
  const innerH = Math.max(0.14, height - lintelH - sillH);
  const innerY = y + sillH;

  // Protruding bottom sill (wider & deeper than frame to read clearly in 3/4 view).
  wallBox(m, axis, wallPos, out, along, y, width + jambW * 1.4, sillH, WALL_CLEARANCE, 0.105, sill);
  // Top lintel / head trim.
  wallBox(m, axis, wallPos, out, along, y + height - lintelH, width + jambW * 0.85, lintelH, WALL_CLEARANCE, 0.082, frame);
  // Left and right jambs creating a recessed reveal.
  const jambOffset = innerW / 2 + jambW / 2;
  wallBox(m, axis, wallPos, out, along - jambOffset, innerY, jambW, innerH, WALL_CLEARANCE, 0.066, frame);
  wallBox(m, axis, wallPos, out, along + jambOffset, innerY, jambW, innerH, WALL_CLEARANCE, 0.066, frame);

  // Recessed glass pane.
  wallQuad(m, axis, wallPos, out, along, innerY, innerW, innerH, 0.016, illuminated(glass, lit), lit ? 1.05 : 0.96);

  // Subtle upper-corner glass sheen on unlit windows so glazing reads differently from matte paint.
  if (!lit) {
    wallQuad(
      m,
      axis,
      wallPos,
      out,
      along - innerW * 0.17,
      innerY + innerH * 0.56,
      innerW * 0.42,
      innerH * 0.28,
      0.022,
      sheen,
      1.04,
    );
  }

  // Mullion / crossbar dividers recessed inside the jambs.
  if (mullions !== "none") {
    const bar = Math.max(0.024, Math.min(0.042, Math.min(innerW, innerH) * 0.09));
    if (mullions === "cross" || mullions === "horizontal") {
      wallQuad(m, axis, wallPos, out, along, innerY + innerH * 0.52 - bar / 2, innerW, bar, 0.03, mullion, 0.94);
    }
    if (mullions === "cross" || mullions === "vertical") {
      wallQuad(m, axis, wallPos, out, along, innerY, bar, innerH, 0.03, mullion, 0.94);
    }
  }
}

/**
 * Draws a crisp recessed entry door:
 * - Stone/wood threshold step, side jambs, and projecting lintel
 * - Residential: single paneled half-glass leaf, compact transom, brass door handle
 * - Commercial: wider double glazed leaves, top transom band, center meeting stile, twin pull handles
 * - Roman: coffered timber/bronze double panels with marble surround and twin bronze pulls
 */
export function framedDoor(m: CitySolids, spec: FramedDoorSpec): void {
  const {
    axis,
    wallPos,
    out,
    along,
    y,
    width,
    height,
    style,
    leaf,
    frame,
    threshold = "#d2c3a4",
    glass = "#68898e",
    lit = true,
    hardware = "#d6b56d",
  } = spec;

  const jambW = Math.max(0.048, Math.min(0.095, width * 0.1));
  const lintelH = Math.max(0.062, Math.min(0.11, height * 0.09));
  const stepH = Math.min(0.07, height * 0.065);
  const innerW = Math.max(0.24, width - jambW * 2);
  const innerY = y + stepH;
  const innerH = Math.max(0.36, height - lintelH - stepH);

  // Entry threshold step.
  const stepDepth = style === "commercial" ? 0.22 : 0.17;
  wallBox(m, axis, wallPos, out, along, y, width + jambW * 1.5, stepH, WALL_CLEARANCE, stepDepth, threshold);
  // Side jambs and top lintel.
  const jambOffset = innerW / 2 + jambW / 2;
  wallBox(m, axis, wallPos, out, along - jambOffset, innerY, jambW, innerH, WALL_CLEARANCE, 0.092, frame);
  wallBox(m, axis, wallPos, out, along + jambOffset, innerY, jambW, innerH, WALL_CLEARANCE, 0.092, frame);
  wallBox(m, axis, wallPos, out, along, y + height - lintelH, width + jambW * 1.15, lintelH, WALL_CLEARANCE, 0.115, frame);

  if (style === "roman") {
    wallBox(m, axis, wallPos, out, along, innerY, innerW, innerH, WALL_CLEARANCE, 0.032, leaf);
    wallBox(m, axis, wallPos, out, along, innerY, 0.036, innerH, 0.034, 0.018, frame);
    const panelW = innerW * 0.34;
    for (const side of [-1, 1]) {
      const px = along + side * (innerW * 0.24);
      wallQuad(m, axis, wallPos, out, px, innerY + innerH * 0.56, panelW, innerH * 0.3, 0.04, leaf, 0.78);
      wallQuad(m, axis, wallPos, out, px, innerY + innerH * 0.12, panelW, innerH * 0.3, 0.04, leaf, 0.78);
      wallBox(m, axis, wallPos, out, along + side * 0.055, innerY + innerH * 0.44, 0.03, 0.055, 0.036, 0.03, hardware);
    }
    return;
  }

  // Compact transom band at the top of residential and commercial doors.
  const transomBarH = style === "commercial" ? 0.044 : 0.036;
  const transomH = innerH * (style === "commercial" ? 0.2 : 0.16);
  const leafH = innerH - transomH - transomBarH;
  const transomY = innerY + leafH + transomBarH;

  wallQuad(m, axis, wallPos, out, along, transomY, innerW, transomH, 0.018, illuminated(glass, lit), lit ? 1.05 : 0.94);
  wallBox(m, axis, wallPos, out, along, innerY + leafH, innerW, transomBarH, WALL_CLEARANCE, 0.074, frame);

  // Recessed door leaf backing.
  wallBox(m, axis, wallPos, out, along, innerY, innerW, leafH, WALL_CLEARANCE, 0.032, leaf);

  if (style === "commercial") {
    // Vertical transom divider + center meeting stile between double leaves.
    wallQuad(m, axis, wallPos, out, along, transomY, 0.032, transomH, 0.026, frame, 0.95);
    const stileW = Math.max(0.042, innerW * 0.045);
    wallBox(m, axis, wallPos, out, along, innerY, stileW, leafH, 0.034, 0.022, frame);
    const paneW = (innerW - stileW) * 0.36;
    const paneH = leafH * 0.56;
    const paneY = innerY + leafH * 0.34;
    for (const side of [-1, 1]) {
      const leafCenter = along + side * (innerW * 0.25);
      wallQuad(m, axis, wallPos, out, leafCenter, paneY, paneW, paneH, 0.04, illuminated(glass, lit), lit ? 1.04 : 0.95);
      // Twin vertical pull handles flanking the center stile.
      wallBox(
        m,
        axis,
        wallPos,
        out,
        along + side * (stileW * 0.9 + 0.035),
        innerY + leafH * 0.38,
        0.028,
        Math.min(0.18, leafH * 0.22),
        0.036,
        0.034,
        hardware,
      );
    }
    return;
  }

  // Residential door: half-glass upper lite with muntin + lower inset panel + brass handle.
  const paneW = innerW * 0.62;
  const paneH = leafH * 0.34;
  const paneY = innerY + leafH * 0.54;
  wallQuad(m, axis, wallPos, out, along, paneY, paneW, paneH, 0.04, illuminated(glass, lit), lit ? 1.04 : 0.95);
  wallQuad(m, axis, wallPos, out, along, paneY, 0.024, paneH, 0.046, frame, 0.95);
  wallQuad(m, axis, wallPos, out, along, innerY + leafH * 0.12, innerW * 0.64, leafH * 0.3, 0.04, leaf, 0.8);
  wallBox(m, axis, wallPos, out, along + innerW * 0.32, innerY + leafH * 0.44, 0.038, 0.038, 0.036, 0.034, hardware);
}
