// Shared Temple of Isis (VIII.7.28) architectural builders: materials, context, floors, doorway-split walls,
// 4-sided colonnade, Harpocrates shrine, raised podium temple with cult statue, and Purgatorium with sunken Nile basin.
import {
  ancientPaint, earClip, selfLit, type CitySolids, type Material, type Point2, type Point3,
} from "../../../shared/layout/index.ts";
import { ancientColumn } from "./ancient-orders.ts";
import { lathe } from "./city-landmark-kit.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import {
  ISIS_CURVED_SOUTH_WALLS, ISIS_ROOMS, ISIS_THRESHOLDS, ISIS_WALLS, splitWallAtThresholds,
  type IsisFloorFinish, type IsisThresholdDef, type IsisWallDef,
} from "./pompeii-landmark-isis-plan.ts";

export interface IsisCtx {
  readonly m: CitySolids;
  readonly cutaway: boolean;
  readonly yaw: number;
  pt(uM: number, yM: number, vM: number): Point3;
  pt2(uM: number, vM: number): Point2;
  box(uM: number, yM: number, vM: number, lenM: number, hM: number, widM: number, mat: Material, extraYaw?: number): void;
  poly(ringUv: readonly Point2[], yM: number, mat: Material, light?: number): void;
  col(uM: number, yM: number, vM: number, rM: number, hM: number, order: "doric" | "ionic" | "corinthian", shaft: Material, cap?: Material): void;
  lathe(uM: number, vM: number, profileM: readonly (readonly [number, number])[], sides: number, mat: Material): void;
  lamp(uM: number, yM: number, vM: number): void;
}

/** Explicit surface-typed ancient finishes for Temple of Isis (VIII.7.28). */
export const ISIS_MAT = {
  tuff: ancientPaint("greyTuff", C.tuff),
  tuffDark: ancientPaint("greyTuff", C.tuffDark),
  brick: ancientPaint("latericium", C.brick),
  plaster: ancientPaint("plaster", "#e6dcc8"),
  stuccoWhite: ancientPaint("plaster", "#eee8da"),
  redPlaster: ancientPaint("plaster", C.pompeianRed),
  redDark: ancientPaint("plaster", C.pompeianRedDark),
  ochre: ancientPaint("plaster", C.ochre),
  marble: ancientPaint("whiteMarble", C.marble),
  marbleShade: ancientPaint("whiteMarble", C.marbleShade),
  limestone: ancientPaint("limestone", C.travertine),
  cocciopesto: ancientPaint("cocciopesto", "#b98067"),
  cocciopestoCourt: ancientPaint("cocciopesto", "#c5967d"),
  tesseraeLight: ancientPaint("tesserae", C.mosaicLight),
  tesseraeDark: ancientPaint("tesserae", C.mosaicDark),
  terracotta: ancientPaint("terracotta", C.terracotta),
  terracottaDark: ancientPaint("terracotta", C.terracottaDark),
  timber: ancientPaint("timber", C.timber),
  wood: ancientPaint("timber", C.wood),
  bronze: ancientPaint("bronze", C.bronze),
  gold: ancientPaint("bronze", C.gold),
  water: ancientPaint("plaster", "#3a7d80"),
  ash: ancientPaint("basalt", "#3b3632"),
  flame: selfLit("#ffcb78"),
} as const;

const floorMat = (finish: IsisFloorFinish, roomId: string): Material => {
  if (finish === "tesserae") return ISIS_MAT.tesseraeLight;
  if (finish === "whiteMarble") return ISIS_MAT.marble;
  if (finish === "greyTuff") return ISIS_MAT.tuff;
  return roomId === "space-12" || roomId === "space-3c" ? ISIS_MAT.cocciopestoCourt : ISIS_MAT.cocciopesto;
};

/** Draws all 15 room floors, geometric mosaic borders, courtyard rainwater tuff gutter, and doorway thresholds. */
export function drawIsisFloorsAndThresholds(ctx: IsisCtx): void {
  for (const room of ISIS_ROOMS) {
    const yM = room.floorYM ?? 0;
    const mat = floorMat(room.floor, room.id);
    for (const poly of room.polygons) ctx.poly(poly, yM, mat, 0.96);
  }
  // B&W geometric mosaic border frame inside Ekklesiasterion (space-6), Pronaos (space-2) & Cella (space-3).
  drawMosaicCarpet(ctx, -15.75, -2.75, 6.2, 12.1, 0.015);
  drawMosaicCarpet(ctx, -0.35, 0, 3.3, 5.7, 2.165);
  drawMosaicCarpet(ctx, -3.75, 0, 2.5, 4.1, 2.165);
  // Central B&W tesserae mat in Priests' Triclinium (space-8).
  drawMosaicCarpet(ctx, 6.60, 12.40, 2.7, 3.8, 0.015);

  // Raised white-stuccoed stylobate curb and sunken grey-tuff drainage gutter around the open courtyard.
  const sy = 0.01;
  ctx.box(0, sy, -6.22, 15.85, 0.16, 0.38, ISIS_MAT.marble);
  ctx.box(0, sy, 6.22, 15.85, 0.16, 0.38, ISIS_MAT.marble);
  ctx.box(-7.68, sy, 0, 0.38, 0.16, 12.82, ISIS_MAT.marble);
  ctx.box(7.68, sy, 0, 0.38, 0.16, 12.82, ISIS_MAT.marble);
  // Tuff rainwater drainage channel just inside the stylobate (attested around all 4 sides of the court).
  ctx.box(0, sy, -5.80, 14.95, 0.05, 0.42, ISIS_MAT.tuffDark);
  ctx.box(0, sy, 5.80, 14.95, 0.05, 0.42, ISIS_MAT.tuffDark);
  ctx.box(-7.26, sy, 0, 0.42, 0.05, 11.98, ISIS_MAT.tuffDark);
  ctx.box(7.26, sy, 0, 0.42, 0.05, 11.98, ISIS_MAT.tuffDark);

  // Stone threshold slabs at every excavated doorway and arch.
  for (const t of ISIS_THRESHOLDS) {
    if (t.kind === "colonnade" || t.kind === "stair") continue;
    const span = t.hi - t.lo, mid = (t.lo + t.hi) * 0.5;
    const mat = t.sillMaterial === "whiteMarble" ? ISIS_MAT.marble : t.sillMaterial === "limestone" ? ISIS_MAT.limestone : ISIS_MAT.tuff;
    const depth = t.kind === "street-door" ? 0.56 : 0.44;
    if (t.axis === "v") ctx.box(mid, t.baseYM, t.at, span + 0.12, 0.045, depth, mat);
    else ctx.box(t.at, t.baseYM, mid, depth, 0.045, span + 0.12, mat);
  }
}

function drawMosaicCarpet(ctx: IsisCtx, cu: number, cv: number, lu: number, lv: number, yM: number): void {
  const b = 0.24;
  ctx.box(cu, yM, cv - lv / 2 + b / 2, lu, 0.012, b, ISIS_MAT.tesseraeDark);
  ctx.box(cu, yM, cv + lv / 2 - b / 2, lu, 0.012, b, ISIS_MAT.tesseraeDark);
  ctx.box(cu - lu / 2 + b / 2, yM, cv, b, 0.012, lv, ISIS_MAT.tesseraeDark);
  ctx.box(cu + lu / 2 - b / 2, yM, cv, b, 0.012, lv, ISIS_MAT.tesseraeDark);
  // Inner lozenge emblem lines
  ctx.box(cu, yM + 0.005, cv, lu * 0.36, 0.01, lv * 0.36, ISIS_MAT.tesseraeDark);
  ctx.box(cu, yM + 0.010, cv, lu * 0.28, 0.01, lv * 0.28, ISIS_MAT.tesseraeLight);
}

/** Draws every axis-aligned and curved masonry wall, strictly split around every excavated doorway/arch threshold. */
export function drawIsisWalls(ctx: IsisCtx): void {
  for (const wall of ISIS_WALLS) {
    const wallH = ctx.cutaway
      ? (wall.kind === "cella" ? 1.15 : wall.kind === "purgatorium" ? 1.15 : wall.kind === "perimeter" ? 1.55 : 1.48)
      : wall.heightM;
    const spans = splitWallAtThresholds(wall);
    for (const span of spans) {
      const len = span.hi - span.lo, mid = (span.lo + span.hi) * 0.5;
      if (!span.opening) {
        drawWallSegment(ctx, wall, mid, len, wall.baseYM, wallH);
        continue;
      }
      // Opening jambs & lintel/spandrel ABOVE clearHeightM (exterior only; cutaway stays fully open to top).
      drawDoorJambs(ctx, wall, span.opening, wallH);
      if (!ctx.cutaway && wallH > span.opening.clearHeightM + 0.12) {
        const lintelBase = wall.baseYM + span.opening.clearHeightM;
        const lintelH = wallH - span.opening.clearHeightM;
        drawWallSegment(ctx, wall, mid, len, lintelBase, lintelH, true);
        if (wall.cutoutMode === "arch" && span.opening.kind === "arch") {
          drawArchSpandrels(ctx, wall, span.opening);
        }
      }
    }
  }
  // Curved south service corridor perimeter wall north of the Large Theatre.
  const hCurve = ctx.cutaway ? 1.35 : 3.65;
  for (const seg of ISIS_CURVED_SOUTH_WALLS) {
    const du = seg.b[0] - seg.a[0], dv = seg.b[1] - seg.a[1], len = Math.hypot(du, dv);
    const cu = (seg.a[0] + seg.b[0]) * 0.5, cv = (seg.a[1] + seg.b[1]) * 0.5;
    const ang = Math.atan2(dv, du);
    ctx.box(cu, 0, cv, len + 0.24, Math.min(0.65, hCurve), seg.thickM, ISIS_MAT.tuff, ang);
    if (hCurve > 0.65) ctx.box(cu, 0.65, cv, len + 0.24, hCurve - 0.65, seg.thickM, ISIS_MAT.brick, ang);
  }
}

function drawWallSegment(ctx: IsisCtx, w: IsisWallDef, mid: number, len: number, baseYM: number, hM: number, isLintel = false): void {
  const put = (y0: number, dh: number, mat: Material, extraT = 0): void => {
    if (dh <= 0.01) return;
    if (w.axis === "v") ctx.box(mid, y0, w.at, len, dh, w.thickM + extraT, mat);
    else ctx.box(w.at, y0, mid, w.thickM + extraT, dh, len, mat);
  };
  if (isLintel) {
    put(baseYM, hM, w.kind === "cella" || w.kind === "purgatorium" ? ISIS_MAT.stuccoWhite : ISIS_MAT.plaster);
    return;
  }
  if (w.kind === "cella" || w.kind === "purgatorium") {
    const dado = Math.min(0.55, hM);
    put(baseYM, dado, w.kind === "cella" ? ISIS_MAT.redPlaster : ISIS_MAT.marbleShade);
    put(baseYM + dado, Math.max(0, hM - dado), ISIS_MAT.stuccoWhite);
    if (!ctx.cutaway) put(baseYM + hM - 0.18, 0.18, ISIS_MAT.marble, 0.08);
    return;
  }
  // Standard sanctuary wall: grey tuff/red plinth base, painted plaster/brick main zone, cream upper plaster & coping.
  const plinth = Math.min(0.65, hM);
  const midTop = Math.min(2.65, hM);
  const plinthMat = w.kind === "perimeter" ? ISIS_MAT.tuff : ISIS_MAT.redDark;
  const mainMat = w.kind === "portico-inner" ? ISIS_MAT.redPlaster
    : w.kind === "perimeter" ? ISIS_MAT.ochre : ISIS_MAT.plaster;
  put(baseYM, plinth, plinthMat);
  if (midTop > plinth) put(baseYM + plinth, midTop - plinth, mainMat);
  if (hM > midTop) put(baseYM + midTop, hM - midTop, ISIS_MAT.plaster);
  if (!ctx.cutaway && w.kind === "perimeter") put(baseYM + hM - 0.16, 0.20, ISIS_MAT.limestone, 0.08);
}

function drawDoorJambs(ctx: IsisCtx, w: IsisWallDef, t: IsisThresholdDef, wallH: number): void {
  const jH = Math.min(wallH, t.clearHeightM);
  const jambMat = t.kind === "street-door" || t.kind === "door" && w.kind === "cella" ? ISIS_MAT.marble : ISIS_MAT.limestone;
  for (const edge of [t.lo, t.hi] as const) {
    const shift = edge === t.lo ? -0.07 : 0.07;
    if (w.axis === "v") ctx.box(edge + shift, t.baseYM, w.at, 0.14, jH, w.thickM + 0.08, jambMat);
    else ctx.box(w.at, t.baseYM, edge + shift, w.thickM + 0.08, jH, 0.14, jambMat);
  }
}

function drawArchSpandrels(ctx: IsisCtx, w: IsisWallDef, t: IsisThresholdDef): void {
  // Stepped masonry arch haunches framing each Ekklesiasterion arched opening from the portico.
  const span = t.hi - t.lo, r = Math.min(span * 0.42, 0.65), spring = t.baseYM + t.clearHeightM - r;
  for (const side of [-1, 1] as const) {
    const edge = side < 0 ? t.lo : t.hi;
    ctx.box(w.at, spring, edge - side * 0.14, w.thickM + 0.04, r, 0.28, ISIS_MAT.plaster);
    ctx.box(w.at, spring + r * 0.52, edge - side * 0.34, w.thickM + 0.04, r * 0.48, 0.24, ISIS_MAT.plaster);
  }
}

/** Monumental street entrance B (Via del Tempio d'Iside) with open double timber doors & CIL X 846 marble tablet. */
export function drawStreetEntrance(ctx: IsisCtx): void {
  const cu = 9.75, v = -10.05;
  // Exterior travertine threshold step flush with Via del Tempio d'Iside
  ctx.box(cu, -0.04, v - 0.34, 2.75, 0.12, 0.42, ISIS_MAT.limestone);
  // Open double timber doors folded back cleanly against the inner reveals (leaves full 2.40 m doorway unobstructed)
  const leafH = ctx.cutaway ? 1.45 : 2.95;
  for (const side of [-1, 1] as const) {
    ctx.box(cu + side * 1.24, 0.04, v + 0.68, 0.09, leafH, 0.90, ISIS_MAT.timber);
    ctx.box(cu + side * 1.19, 1.10, v + 0.82, 0.04, 0.14, 0.14, ISIS_MAT.bronze);
  }
  if (ctx.cutaway) return;
  // Moulded travertine pilasters, lintel architrave & recessed white marble CIL X 846 dedicatory tablet
  for (const side of [-1, 1] as const) {
    ctx.box(cu + side * 1.38, 0, v - 0.22, 0.32, 3.25, 0.18, ISIS_MAT.limestone);
  }
  ctx.box(cu, 3.12, v - 0.24, 3.15, 0.28, 0.24, ISIS_MAT.marble);
  // Recessed pedimented marble plaque above lintel (CIL X 846, N. Popidius Celsinus)
  ctx.box(cu, 3.44, v - 0.22, 1.75, 0.68, 0.10, ISIS_MAT.marble);
  ctx.box(cu, 3.48, v - 0.28, 1.56, 0.52, 0.04, ISIS_MAT.stuccoWhite);
  ctx.box(cu, 4.12, v - 0.26, 1.95, 0.12, 0.22, ISIS_MAT.marble);
  // Warm bronze entrance lantern hanging inside the vestibule
  ctx.box(cu - 1.45, 2.55, v + 0.42, 0.20, 0.28, 0.20, ISIS_MAT.bronze);
  ctx.lamp(cu - 1.45, 2.68, v + 0.42);
}

/** 4-sided portico colonnade (8 N, 8 S, 7 W, 6 E with 2 central axial piers + pediment), Harpocrates niche & votive plinth. */
export function drawPorticoColonnade(ctx: IsisCtx): void {
  const colH = ctx.cutaway ? 1.55 : 3.42, baseY = 0.16;
  const redH = Math.min(1.12, colH * 0.48), upperH = Math.max(0.2, colH - redH);
  const drawPorticoCol = (u: number, v: number): void => {
    ctx.box(u, baseY, v, 0.48, 0.14, 0.48, ISIS_MAT.tuff);
    ctx.lathe(u, v, [[0.20, baseY + 0.14], [0.185, baseY + redH]], 10, ISIS_MAT.redPlaster);
    ctx.col(u, baseY + redH, v, 0.185, upperH, "doric", ISIS_MAT.stuccoWhite, ISIS_MAT.marble);
  };
  const drawSquarePier = (u: number, v: number): void => {
    ctx.box(u, baseY, v, 0.56, 0.14, 0.56, ISIS_MAT.tuff);
    ctx.box(u, baseY + 0.14, v, 0.46, redH - 0.14, 0.46, ISIS_MAT.redPlaster);
    ctx.box(u, baseY + redH, v, 0.44, upperH - 0.14, 0.44, ISIS_MAT.stuccoWhite);
    ctx.box(u, baseY + colH - 0.14, v, 0.58, 0.14, 0.58, ISIS_MAT.marble);
  };

  // North & South rows: 8 columns each (u = -7.65 .. +7.65)
  for (let i = 0; i < 8; i++) {
    const u = -7.65 + (15.30 * i) / 7;
    drawPorticoCol(u, -6.20);
    drawPorticoCol(u, 6.20);
  }
  // West row: 5 inner columns between NW and SW corners (7 total with corners)
  for (let i = 1; i < 6; i++) {
    drawPorticoCol(-7.65, -6.20 + (12.40 * i) / 6);
  }
  // East row: 2 outer round columns + 2 central square piers flanking the wide axial bay (6 total with corners)
  drawPorticoCol(7.65, -4.15);
  drawSquarePier(7.65, -1.80);
  drawSquarePier(7.65, 1.80);
  drawPorticoCol(7.65, 4.15);

  // Architrave & stucco frieze over colonnade + small axial gable pediment over east central bay (exterior only)
  if (!ctx.cutaway) {
    const ey = baseY + colH;
    ctx.box(0, ey, -6.20, 15.85, 0.48, 0.46, ISIS_MAT.stuccoWhite);
    ctx.box(0, ey, 6.20, 15.85, 0.48, 0.46, ISIS_MAT.stuccoWhite);
    ctx.box(-7.65, ey, 0, 0.46, 0.48, 12.85, ISIS_MAT.stuccoWhite);
    ctx.box(7.65, ey, 0, 0.46, 0.48, 12.85, ISIS_MAT.stuccoWhite);
    // Small classical triangular pediment crowning the wider central East portico opening, facing west toward the temple.
    const py0 = ey + 0.48, py1 = py0 + 0.76, u0 = 7.32, u1 = 8.05, hw = 2.05;
    const p = (u: number, y: number, v: number): Point3 => ctx.pt(u, y, v);
    ctx.m.face([p(u0, py0, -hw), p(u0, py0, hw), p(u0, py1, 0)], ISIS_MAT.stuccoWhite, 0.96);
    ctx.m.face([p(u1, py0, hw), p(u1, py0, -hw), p(u1, py1, 0)], ISIS_MAT.stuccoWhite, 0.88);
    ctx.m.face([p(u0, py0, -hw), p(u1, py0, -hw), p(u1, py1, 0), p(u0, py1, 0)], ISIS_MAT.terracotta, 0.92);
    ctx.m.face([p(u1, py0, hw), p(u0, py0, hw), p(u0, py1, 0), p(u1, py1, 0)], ISIS_MAT.terracotta, 0.94);
  }

  // East portico axial Harpocrates Shrine niche (u = +11.65, v = -0.75..+0.75)
  const nh = ctx.cutaway ? 1.45 : 2.75;
  ctx.box(11.62, 0, 0, 0.56, 0.72, 1.48, ISIS_MAT.marble);
  ctx.box(11.58, 0.72, 0, 0.48, nh - 0.72, 1.18, ISIS_MAT.redDark);
  for (const side of [-1, 1] as const) {
    ctx.box(11.45, 0.72, side * 0.68, 0.24, nh - 0.72, 0.24, ISIS_MAT.stuccoWhite);
  }
  ctx.lathe(11.55, 0, [[0.14, 0.72], [0.10, 1.25], [0.08, 1.42], [0.02, 1.48]], 8, ISIS_MAT.gold);
  ctx.lamp(11.24, 0.88, 0);
  if (!ctx.cutaway) ctx.box(11.56, nh, 0, 0.64, 0.22, 1.72, ISIS_MAT.marble);

  // SW Portico votive statue plinth of Isis (L. Caecilius Phoebus dedication)
  ctx.box(-10.10, 0, 7.75, 0.92, 1.12, 0.88, ISIS_MAT.marble);
  ctx.box(-10.10, 1.12, 7.75, 0.98, 0.12, 0.94, ISIS_MAT.marbleShade);
  ctx.lathe(-10.10, 7.75, [[0.16, 1.24], [0.12, 1.88], [0.09, 2.08], [0.02, 2.15]], 8, ISIS_MAT.stuccoWhite);
}

/** Helper building a planar polygon face from local-metre UV vertices via ear clipping. */
export function emitPolyFace(m: CitySolids, pts2: readonly Point2[], yWorld: number, mat: Material, light = 0.96): void {
  for (const [a, b, c] of earClip(pts2)) {
    m.face([[a[0], yWorld, a[1]], [b[0], yWorld, b[1]], [c[0], yWorld, c[1]]], mat, light);
  }
}

/** Re-export lathe/ancientColumn helpers cleanly for context factory. */
export { ancientColumn, lathe };
