// Temple of Isis (VIII.7.28) interior room fittings (Ekklesiasterion, Sacrarium, Priests' Wing) and exterior roofs.
import type { Point2 } from "../../../shared/layout/index.ts";
import { ancientPedimentRoof } from "./ancient-orders.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ISIS_MAT, type IsisCtx } from "./pompeii-landmark-isis-parts.ts";
import { drawBronzeCandelabrum, drawTripodBrazierSculpted } from "./pompeii-sacred-lighting.ts";
import type { StatueSink } from "./pompeii-statue-geometry.ts";

const roomLightSink = (ctx: IsisCtx): StatueSink => ({
  face: (points, paint, light, shade) =>
    ctx.m.face(points.map(([u, y, v]) => ctx.pt(u, y, v)), paint, light, shade),
});

function drawAmphora(ctx: IsisCtx, u: number, v: number, scale = 1): void {
  ctx.lathe(u, v, [
    [0.09 * scale, 0], [0.22 * scale, 0.26 * scale], [0.20 * scale, 0.56 * scale],
    [0.09 * scale, 0.72 * scale], [0.11 * scale, 0.84 * scale],
  ], 8, ISIS_MAT.terracotta);
}

/** Period-accurate Roman cult & priestly fittings across Ekklesiasterion, Sacrarium, Annex, Corridor and Priests' Wing. */
export function drawSanctuaryRoomFittings(ctx: IsisCtx): void {
  // 1. Ekklesiasterion (space-6): marble ritual benches along west & north walls, offering mensa & bronze tripod brazier
  ctx.box(-18.80, 0.02, -2.75, 0.56, 0.46, 9.80, ISIS_MAT.marble);
  ctx.box(-15.75, 0.02, -8.92, 5.10, 0.46, 0.56, ISIS_MAT.marble);
  ctx.box(-15.75, 0.02, -2.75, 1.35, 0.74, 2.15, ISIS_MAT.marbleShade);
  ctx.box(-15.75, 0.76, -2.75, 1.48, 0.09, 2.28, ISIS_MAT.marble);
  const sink = roomLightSink(ctx);
  drawTripodBrazierSculpted(sink, -14.15, 0.02, -2.75, 0.82);
  drawAmphora(ctx, -18.55, 2.85, 1.0);
  drawAmphora(ctx, -18.55, 2.15, 0.92);

  // 2. Sacrarium (space-5): ritual stone table, bronze-bound cista mystica chest & lustral amphorae
  ctx.box(-15.95, 0.02, 4.75, 2.10, 0.72, 0.78, ISIS_MAT.limestone);
  ctx.box(-15.95, 0.74, 4.75, 2.20, 0.08, 0.86, ISIS_MAT.marble);
  ctx.box(-18.25, 0.02, 5.85, 1.05, 0.62, 0.72, ISIS_MAT.timber);
  ctx.box(-18.25, 0.64, 5.85, 1.08, 0.06, 0.76, ISIS_MAT.bronze);
  drawAmphora(ctx, -13.15, 4.75, 1.05);
  drawAmphora(ctx, -13.85, 4.75, 0.95);
  drawAmphora(ctx, -17.75, 8.80, 0.90);

  // 3. Sacrarium Annex (space-14): timber storage steps & lustral vessels
  for (let i = 0; i < 4; i++) ctx.box(-20.20, i * 0.24, 9.75 - i * 0.28, 0.92, 0.24, 0.28, ISIS_MAT.timber);

  // 4. Priests' Culina (space-7): masonry cooking hearth along east wall, charcoal bed, bronze cauldron & amphorae
  ctx.box(3.98, 0.02, 11.20, 0.92, 0.68, 2.15, ISIS_MAT.brick);
  ctx.box(3.98, 0.70, 11.20, 0.78, 0.06, 1.85, ISIS_MAT.ash);
  ctx.lathe(3.92, 10.95, [[0.18, 0.74], [0.24, 0.94], [0.20, 1.08]], 8, ISIS_MAT.bronze);
  ctx.lamp(3.92, 0.80, 11.55);
  drawAmphora(ctx, 1.78, 12.10, 1.0);
  drawAmphora(ctx, 2.38, 12.10, 0.90);

  // 5. Priests' Triclinium (space-8): three Roman wooden/crimson dining lecti around a marble mensa & lampstand
  ctx.box(6.60, 0.02, 12.40, 1.05, 0.56, 1.05, ISIS_MAT.marble);
  ctx.box(6.60, 0.02, 14.32, 2.35, 0.44, 0.78, ISIS_MAT.wood);
  ctx.box(6.60, 0.46, 14.32, 2.22, 0.14, 0.68, ISIS_MAT.redPlaster);
  ctx.box(5.32, 0.02, 12.50, 0.78, 0.44, 2.25, ISIS_MAT.wood);
  ctx.box(5.32, 0.46, 12.50, 0.68, 0.14, 2.12, ISIS_MAT.redPlaster);
  ctx.box(7.85, 0.02, 11.45, 0.72, 0.44, 1.55, ISIS_MAT.wood);
  ctx.box(7.85, 0.46, 11.45, 0.64, 0.14, 1.44, ISIS_MAT.redPlaster);
  drawBronzeCandelabrum(sink, 5.35, 0.02, 10.45, 1.15);

  // 6. Priests' Vestibule & Stair Hall (space-9): wooden staircase ascending to upper storey along east wall
  const stairSteps = ctx.cutaway ? 5 : 8;
  for (let i = 0; i < stairSteps; i++) {
    ctx.box(11.18, 0.02, 11.95 + i * 0.34, 1.05, 0.22 + i * 0.22, 0.34, ISIS_MAT.timber);
  }

  // 7. Priests' Cubiculum (space-10): Roman wooden lectus & scroll capsa
  ctx.box(10.55, 0.02, 16.75, 1.95, 0.44, 0.85, ISIS_MAT.wood);
  ctx.box(10.55, 0.46, 16.75, 1.84, 0.12, 0.76, ISIS_MAT.plaster);
  ctx.box(9.18, 0.02, 16.78, 0.56, 0.48, 0.52, ISIS_MAT.timber);

  // 8. Priests' Service Room (space-11): stone wash trough & storage amphorae
  ctx.box(5.65, 0.02, 16.32, 1.48, 0.52, 0.66, ISIS_MAT.tuff);
  ctx.box(5.65, 0.48, 16.32, 1.24, 0.08, 0.44, ISIS_MAT.water);
  drawAmphora(ctx, 7.55, 16.35, 0.92);
}

/** Sloped terracotta lean-to roof quad (high edge -> low courtyard edge) with raised imbrex tile ribs. */
function drawLeanToRoof(ctx: IsisCtx, pHigh0: Point2, pHigh1: Point2, pLow1: Point2, pLow0: Point2, yHighM: number, yLowM: number, ribs: number): void {
  const a0 = ctx.pt(pHigh0[0], yHighM, pHigh0[1]);
  const a1 = ctx.pt(pHigh1[0], yHighM, pHigh1[1]);
  const b1 = ctx.pt(pLow1[0], yLowM, pLow1[1]);
  const b0 = ctx.pt(pLow0[0], yLowM, pLow0[1]);
  ctx.m.face([a0, a1, b1, b0], ISIS_MAT.terracotta, 0.94);
  // Thin timber soffit fascia along the inner courtyard eaves edge
  ctx.m.face([b0, b1, [b1[0], b1[1] - 0.14 / M, b1[2]], [b0[0], b0[1] - 0.14 / M, b0[2]]], ISIS_MAT.timber, 0.8);
  // Raised terracotta cover-tile (imbrex) ribs running down the roof slope
  for (let i = 1; i < ribs; i++) {
    const t = i / ribs, w = 0.015;
    const h0 = [a0[0] + (a1[0] - a0[0]) * t, a0[1] + 0.03 / M, a0[2] + (a1[2] - a0[2]) * t] as const;
    const l0 = [b0[0] + (b1[0] - b0[0]) * t, b0[1] + 0.03 / M, b0[2] + (b1[2] - b0[2]) * t] as const;
    const h1 = [a0[0] + (a1[0] - a0[0]) * (t + w), a0[1] + 0.03 / M, a0[2] + (a1[2] - a0[2]) * (t + w)] as const;
    const l1 = [b0[0] + (b1[0] - b0[0]) * (t + w), b0[1] + 0.03 / M, b0[2] + (b1[2] - b0[2]) * (t + w)] as const;
    ctx.m.face([[h0[0], h0[1], h0[2]], [h1[0], h1[1], h1[2]], [l1[0], l1[1], l1[2]], [l0[0], l0[1], l0[2]]], ISIS_MAT.terracottaDark, 0.88);
  }
}

/** Exterior terracotta roofs over the 4-sided portico, Ekklesiasterion, Sacrarium, Priests' Wing and South Corridor (omitted in cutaway). */
export function drawSanctuaryRoofs(ctx: IsisCtx): void {
  if (ctx.cutaway) return;
  const hiY = 4.62, loY = 4.06;
  // 4-sided inward-sloping portico terracotta roofs (mitered neatly at the 4 corners, leaving central courtyard open to sky)
  drawLeanToRoof(ctx, [-12.22, -10.18], [12.08, -10.18], [7.52, -6.02], [-7.52, -6.02], hiY, loY, 14); // North portico
  drawLeanToRoof(ctx, [12.08, 9.72], [-12.22, 9.72], [-7.52, 6.02], [7.52, 6.02], hiY, loY, 14); // South portico
  drawLeanToRoof(ctx, [-12.22, 9.72], [-12.22, -10.18], [-7.52, -6.02], [-7.52, 6.02], hiY, loY, 11); // West portico
  drawLeanToRoof(ctx, [12.08, -10.18], [12.08, 9.72], [7.52, 6.02], [7.52, -6.02], hiY, loY, 11); // East portico

  // Ekklesiasterion (space-6) pitched terracotta gable roof running N-S (flush along shared Samnite Palaestra party wall)
  const ekkRing: Point2[] = [ctx.pt2(-19.45, -9.56), ctx.pt2(-12.10, -9.56), ctx.pt2(-12.10, 4.02), ctx.pt2(-19.45, 4.02)];
  ancientPedimentRoof(ctx.m, ekkRing, ctx.pt(0, 4.55, 0)[1], 1.35 / M, {
    roof: ISIS_MAT.terracotta, rib: ISIS_MAT.terracottaDark, gable: ISIS_MAT.plaster, tympanum: ISIS_MAT.ochre,
    eaveOverhang: 0.02, gableOverhang: 0.05,
  });

  // Sacrarium (space-5) & Annex (space-14) pitched terracotta roofs
  const sacrRing: Point2[] = [ctx.pt2(-19.45, 3.98), ctx.pt2(-12.10, 3.98), ctx.pt2(-12.10, 10.16), ctx.pt2(-19.45, 10.16)];
  ancientPedimentRoof(ctx.m, sacrRing, ctx.pt(0, 4.25, 0)[1], 1.05 / M, {
    roof: ISIS_MAT.terracotta, rib: ISIS_MAT.terracottaDark, gable: ISIS_MAT.plaster, tympanum: ISIS_MAT.plaster,
    eaveOverhang: 0.02, gableOverhang: 0.05,
  });
  drawLeanToRoof(ctx, [-19.35, 8.10], [-19.35, 10.30], [-21.05, 10.30], [-21.05, 8.10], 4.10, 3.78, 3);

  // Priests' Wing (space-8, 9, 10, 11) terracotta gable roof (clear of Large Theatre curve on SW corner)
  const priestsRing: Point2[] = [ctx.pt2(4.65, 9.58), ctx.pt2(12.00, 9.58), ctx.pt2(12.00, 16.95), ctx.pt2(4.65, 16.95)];
  ancientPedimentRoof(ctx.m, priestsRing, ctx.pt(0, 4.08, 0)[1], 1.15 / M, {
    roof: ISIS_MAT.terracotta, rib: ISIS_MAT.terracottaDark, gable: ISIS_MAT.ochre, tympanum: ISIS_MAT.plaster,
    eaveOverhang: 0.03, gableOverhang: 0.03,
  });
  drawLeanToRoof(ctx, [8.55, 16.90], [12.00, 16.90], [12.00, 17.52], [8.55, 17.52], 4.10, 3.92, 3);
  // Priests' Culina (space-7) tiled lean-to roof sloping south
  drawLeanToRoof(ctx, [1.05, 9.58], [4.68, 9.58], [4.68, 12.82], [1.05, 12.82], 4.18, 3.84, 5);

  // Curved South Service Corridor (space-13) low terracotta shed roof following the exact 3-chord rim north of Large Theatre
  drawLeanToRoof(ctx, [-12.20, 9.58], [-6.32, 9.58], [-6.32, 10.95], [-12.50, 10.10], 4.12, 3.65, 4);
  drawLeanToRoof(ctx, [-6.32, 9.58], [1.12, 9.58], [-0.47, 13.30], [-6.32, 10.95], 4.12, 3.65, 5);
  drawLeanToRoof(ctx, [1.08, 12.74], [4.65, 12.74], [4.65, 16.95], [-0.47, 13.30], 3.92, 3.65, 4);
}
