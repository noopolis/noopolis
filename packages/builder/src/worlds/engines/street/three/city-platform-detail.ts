// Close-up Berlin elevated station platform details: side/end stairwell balustrades with clear egress,
// DIN 32984 tactile stair-entry attention fields, flush stone paving relief, and DB station nameboards.
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { signedArea } from "../layout/city-map-clip.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { renderLook } from "../../../core/index.ts";
import { cityMesh, drawSignLine, type TileSpan } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { isFriedrichstrasse } from "./berlin-friedrichstrasse.ts";
import { FRIEDRICHSTRASSE_MODEL } from "./berlin-friedrichstrasse-model.ts";
import { atHallEnds, drawUnlessModel, hallParts, hallPlatform, inHall } from "./berlin-station-models.ts";
import { drawFriedrichstrasseFurniture } from "./berlin-platform-furniture.ts";
import { drawBerlinHall } from "./berlin-halls.ts";
import { stationHall } from "./berlin-station-hall.ts";
import { REGIONAL_ISLANDS, hasNameBoard, regionalIsland } from "./berlin-station-regional.ts";
import { stationShed } from "./berlin-station-shed.ts";
import { outerGlass, stationRoof } from "./berlin-station-roof.ts";
import { islandDrains } from "./berlin-platform-paving.ts";
import { beam, block, lerp2, stripPiece } from "./city-detail-parts.ts";
import { analyzePlatformHole, localHolePoint, type PlatformHoleFrame } from "./city-platform-openings.ts";

const metres = (m: number): number => m / CITY_UNIT;

const EDGE_WHITE = rgb("#ecebe4");
const KERB_STONE = rgb("#beb9b0");
const STEEL = rgb("#adb4ba");
const STEEL_DARK = rgb("#4b535c");
const GLASS_PANEL = rgb("#6c7e8d");
const TACTILE_PAD = rgb("#dbd8cf");
const TACTILE_GROOVE = rgb("#7e7b74");
const SLAB_SEAM = rgb("#928e87");
const SLAB_TINT = rgb("#a5a19a");
const DB_BLUE = rgb("#0f2b57");
const DB_WHITE = rgb("#f1f3f5");
const SBAHN_GREEN = rgb("#006f35");

function drawBalustradeRun(sink: BackdropSink, a: Point2, b: Point2, platY: number): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 0.15) return;
  const yaw = Math.atan2(dz, dx);
  const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  const kerbH = metres(0.13), railH = metres(1.03);
  block(sink, mx, platY, mz, len, kerbH, metres(0.12), KERB_STONE, yaw);
  block(sink, mx, platY + kerbH + metres(0.05), mz, Math.max(0.05, len - 0.04), railH - kerbH - metres(0.15), metres(0.03), GLASS_PANEL, yaw);
  beam(sink, [a[0], platY + railH, a[1]], [b[0], platY + railH, b[1]], 0.026, STEEL);
  beam(sink, [a[0], platY + kerbH + metres(0.04), a[1]], [b[0], platY + kerbH + metres(0.04), b[1]], 0.018, STEEL_DARK);
  const spans = Math.max(1, Math.round(len / metres(1.6)));
  for (let k = 0; k <= spans; k++) {
    const t = k / spans;
    block(sink, a[0] + dx * t, platY + kerbH, a[1] + dz * t, 0.024, railH - kerbH, 0.024, STEEL_DARK, yaw);
  }
}

function drawStairGuardsAndAttention(sink: BackdropSink, frame: PlatformHoleFrame, platY: number): void {
  const halfL = frame.length / 2, halfW = frame.width / 2;
  const uEntry = frame.entrySign * halfL, uClosed = -frame.entrySign * halfL;
  const pt = (du: number, dv: number): Point2 => {
    const p = localHolePoint(frame, du, dv, platY);
    return [p[0], p[2]];
  };
  // Two long sides + closed end only; entry end stays completely open for clear egress.
  drawBalustradeRun(sink, pt(uEntry, -halfW), pt(uClosed, -halfW), platY);
  drawBalustradeRun(sink, pt(uEntry, halfW), pt(uClosed, halfW), platY);
  drawBalustradeRun(sink, pt(uClosed, -halfW), pt(uClosed, halfW), platY);

  // Flush DIN 32984 tactile attention field directly in front of the open stair entry.
  const uNear = uEntry + frame.entrySign * metres(0.06);
  const uFar = uNear + frame.entrySign * metres(0.55);
  const padHalfW = Math.max(0.15, halfW - 0.03);
  const yPad = platY + 0.0022;
  sink.quad(
    localHolePoint(frame, uNear, -padHalfW, yPad), localHolePoint(frame, uFar, -padHalfW, yPad),
    localHolePoint(frame, uFar, padHalfW, yPad), localHolePoint(frame, uNear, padHalfW, yPad),
    TACTILE_PAD, 0.98,
  );
  for (const frac of [0.22, 0.5, 0.78]) {
    const ur = uNear + (uFar - uNear) * frac, rw = metres(0.035);
    sink.quad(
      localHolePoint(frame, ur - rw, -padHalfW, yPad + 0.0005), localHolePoint(frame, ur + rw, -padHalfW, yPad + 0.0005),
      localHolePoint(frame, ur + rw, padHalfW, yPad + 0.0005), localHolePoint(frame, ur - rw, padHalfW, yPad + 0.0005),
      TACTILE_GROOVE, 0.96,
    );
  }
}

function stationSignText(map: CityMap, cover: MapCover): string | undefined {
  const cx = (cover.box[0] + cover.box[1]) / 2, cz = (cover.box[2] + cover.box[3]) / 2;
  let best: { name: string; dist: number } | undefined;
  for (const stop of map.stops) {
    if (stop.kind !== "station" || !stop.name) continue;
    const dist = Math.hypot(stop.at[0] - cx, stop.at[1] - cz);
    if (dist <= 22 && (!best || dist < best.dist)) best = { name: stop.name, dist };
  }
  if (!best) return undefined;
  const clean = best.name
    .replace(/^(Berlin\s+|S\s+)/i, "")
    .replace(/\s*\([^)]*\)$/, "")
    .trim();
  return clean.length >= 3 && clean.length <= 24 ? clean : undefined;
}

function drawSignText(
  sink: BackdropSink,
  at: (along: number, out: number, y: number) => Point3,
  text: string,
  centerAlong: number,
  yCenter: number,
  out: number,
  height: number,
  maxWidth: number,
  dir: 1 | -1,
): void {
  const mesh = cityMesh();
  drawSignLine(mesh, text, { x: 0, y: -height * 0.48, z: 0, height, width: maxWidth, depth: 0, face: "#ffffff" });
  for (const { points } of mesh.faces) {
    for (let i = 1; i + 1 < points.length; i++) {
      const a = points[0]!, b = points[i]!, c = points[i + 1]!;
      sink.triangle(
        at(centerAlong + dir * a[0]!, out, yCenter + a[1]!),
        at(centerAlong + dir * b[0]!, out, yCenter + b[1]!),
        at(centerAlong + dir * c[0]!, out, yCenter + c[1]!),
        DB_WHITE, 1,
      );
    }
  }
}

function drawStationNameboard(sink: BackdropSink, frame: PlatformHoleFrame, platY: number, label: string, instancedText = false): void {
  const uPost = -frame.entrySign * (frame.length / 2 + 0.02);
  const boardW = Math.min(frame.width * 0.92, metres(2.55));
  const boardH = metres(0.4);
  const bottomY = platY + metres(2.16), topY = bottomY + boardH;
  const postSpread = boardW * 0.36;
  const yaw = Math.atan2(frame.n[1], frame.n[0]);
  const [cx, , cz] = localHolePoint(frame, uPost, 0, platY);

  for (const side of [-1, 1] as const) {
    const [px, , pz] = localHolePoint(frame, uPost, side * postSpread, platY);
    block(sink, px, platY + metres(0.13), pz, 0.024, bottomY - platY - metres(0.11), 0.024, STEEL_DARK, yaw);
  }
  block(sink, cx, bottomY, cz, boardW, boardH, 0.028, DB_BLUE, yaw);
  block(sink, cx, topY, cz, boardW + 0.02, 0.014, 0.036, STEEL, yaw);
  block(sink, cx, bottomY - 0.014, cz, boardW + 0.02, 0.014, 0.036, STEEL, yaw);

  const at = (along: number, out: number, y: number): Point3 => localHolePoint(frame, uPost + out, along, y);
  const badgeW = metres(0.28);
  const textH = boardH * 0.50;
  const labelW = boardW - badgeW - metres(0.26);
  // For a viewer looking along -face*u at the sign face, viewer-right is along -face*n (so text runs along dir = -face).
  for (const face of [1, -1] as const) {
    const out = face * 0.016, dir = (-face) as 1 | -1;
    const badgeStart = -dir * (boardW / 2 - metres(0.06));
    const badgeEnd = badgeStart + dir * badgeW;
    sink.quad(
      at(badgeStart, out, bottomY + metres(0.06)), at(badgeEnd, out, bottomY + metres(0.06)),
      at(badgeEnd, out, topY - metres(0.06)), at(badgeStart, out, topY - metres(0.06)),
      SBAHN_GREEN, 1,
    );
    if (!instancedText) {
      drawSignText(sink, at, "S", (badgeStart + badgeEnd) / 2, bottomY + boardH / 2, out + face * 0.002, textH * 0.96, badgeW * 0.72, dir);
      drawSignText(sink, at, label, dir * (badgeW * 0.45), bottomY + boardH / 2, out + face * 0.002, textH, labelW, dir);
    }
  }
}

/** The white line along a platform's edge, and the `tactile` one behind it on platforms wide enough for one. */
export function drawPlatformEdgeLines(sink: BackdropSink, map: CityMap, mapped: readonly Point2[], y: number, tactile: Rgb | undefined, spans?: Map<number, TileSpan>): void {
  const ring = atHallEnds(map.city, mapped), closed = [...ring, ring[0]!];
  const inward = signedArea(ring) > 0 ? 1 : -1, stripes: [Rgb, number, number][] = [[EDGE_WHITE, 0.06, 0.04]];
  // Twice the area over the perimeter is about the width.
  let perimeter = 0;
  for (let i = 0; i + 1 < closed.length; i++) perimeter += Math.hypot(closed[i + 1]![0] - closed[i]![0], closed[i + 1]![1] - closed[i]![1]);
  if (tactile && (2 * Math.abs(signedArea(ring))) / perimeter > 1.5) stripes.push([tactile, 0.34, 0.06]);
  for (const [color, offset, width] of stripes) {
    const [left, right] = ribbonEdges(ring, width / 2, inward * offset, true);
    for (let i = 0; i + 1 < left.length; i++) {
      drawUnlessModel(spans, sink, inHall(map.city, lerp2(closed[i]!, closed[i + 1]!, 0.5)), () => stripPiece(sink, left, right, i, 0, 1, y + 0.0008, color));
    }
  }
}

function drawPlatformPavingRelief(sink: BackdropSink, cover: MapCover, platY: number): void {
  const outer = cover.rings[0];
  if (!outer || outer.length < 4) return;
  let bestLen = 0, ux = 1, uz = 0;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, b = outer[(i + 1) % outer.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len > bestLen) { bestLen = len; ux = dx / len; uz = dz / len; }
  }
  if (bestLen < 6) return;
  const nx = -uz, nz = ux;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of outer) {
    const pu = x * ux + z * uz, pv = x * nx + z * nz;
    if (pu < minU) minU = pu; if (pu > maxU) maxU = pu;
    if (pv < minV) minV = pv; if (pv > maxV) maxV = pv;
  }
  const holes = cover.rings.slice(1);
  const stepU = metres(3.6), seamHalf = metres(0.03), bandHalf = metres(0.75);
  // Keep paving relief below the white/yellow safety edge stripes (platY + 0.0008).
  const ySeam = platY + 0.0004, yBand = platY + 0.0002;
  const samples = Math.max(8, Math.min(28, Math.ceil((maxV - minV) / 0.35)));
  const dv = (maxV - minV) / samples;

  for (let u = minU + stepU, idx = 0; u < maxU - stepU * 0.5; u += stepU, idx++) {
    let runStart: number | undefined;
    const flushRun = (v0: number, v1: number): void => {
      if (v1 - v0 < 0.25) return;
      const pt = (pu: number, pv: number, y: number): Point3 => [ux * pu + nx * pv, y, uz * pu + nz * pv];
      sink.quad(pt(u - seamHalf, v0, ySeam), pt(u + seamHalf, v0, ySeam), pt(u + seamHalf, v1, ySeam), pt(u - seamHalf, v1, ySeam), SLAB_SEAM, 0.98);
      if (idx % 2 === 0) {
        sink.quad(pt(u + seamHalf, v0, yBand), pt(u + bandHalf, v0, yBand), pt(u + bandHalf, v1, yBand), pt(u + seamHalf, v1, yBand), SLAB_TINT, 0.99);
      }
    };
    for (let k = 0; k <= samples; k++) {
      const v = minV + k * dv;
      const px = ux * u + nx * v, pz = uz * u + nz * v;
      const solid = k < samples && pointInRing([px, pz], outer) && !holes.some((h) => pointInRing([px, pz], h));
      if (solid) {
        if (runStart === undefined) runStart = v;
      } else if (runStart !== undefined) {
        flushRun(runStart, v);
        runStart = undefined;
      }
    }
  }
}

// One of Friedrichstraße's two halls; the detailed look has the shed as it was measured, with its platforms' furniture.
function station(sink: BackdropSink, regional: boolean, spans?: Map<number, TileSpan>): void {
  if (renderLook() !== "detailed") return stationHall(sink, regional);
  stationRoof(sink, regional);
  drawUnlessModel(spans, sink, FRIEDRICHSTRASSE_MODEL, () => {
    outerGlass(sink, regional);
    stationShed(sink, regional);
    if (regional) for (const island of REGIONAL_ISLANDS) regionalIsland(sink, island);
  });
}

/** Draws close-up Berlin elevated platform guards, tactile attention fields, paving relief and station signage. */
export function drawBerlinPlatformDetail(sink: BackdropSink, map: CityMap, cover: MapCover, platY: number, spans?: Map<number, TileSpan>): void {
  if (map.city !== "berlin") return;
  if (isFriedrichstrasse(map.city, cover)) {
    drawUnlessModel(spans, sink, FRIEDRICHSTRASSE_MODEL, () => islandDrains(sink, cover, platY));
    station(sink, false, spans);
    drawUnlessModel(spans, sink, FRIEDRICHSTRASSE_MODEL, () => drawFriedrichstrasseFurniture(sink, cover, platY));
  } else {
    if (cover.name === "Berlin Friedrichstraße" && cover.box[1] < -280) {
      station(sink, true, spans);
    }
    drawUnlessModel(spans, sink, hallPlatform(map.city, cover), () => drawBerlinHall(sink, map, cover));
    for (const part of hallParts(map.city, cover)) drawUnlessModel(spans, sink, part.inside, () => drawPlatformPavingRelief(sink, part.cover, platY));
  }
  if (cover.rings.length < 2) return;
  drawUnlessModel(spans, sink, hallPlatform(map.city, cover), () => stairSurrounds(sink, map, cover, platY));
}

function stairSurrounds(sink: BackdropSink, map: CityMap, cover: MapCover, platY: number): void {
  const label = stationSignText(map, cover);
  for (let i = 1; i < cover.rings.length; i++) {
    const ring = cover.rings[i];
    if (!ring || ring.length < 3) continue;
    const frame = analyzePlatformHole(ring);
    if (!frame || frame.kind !== "stair") continue;
    drawStairGuardsAndAttention(sink, frame, platY);
    if (label && frame.length >= metres(8) && frame.width >= metres(3) && !(renderLook() === "detailed" && hasNameBoard(frame.center))) {
      drawStationNameboard(sink, frame, platY, label, isFriedrichstrasse(map.city, cover));
    }
  }
}
