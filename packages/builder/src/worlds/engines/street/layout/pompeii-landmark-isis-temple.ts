// Temple of Isis (VIII.7.28) sacred focal structures: raised podium temple (Pronaos + Cella + Cult Statue of Isis +
// twin winged aediculae + south side stair + rear Bacchus niche), Purgatorium with sunken Nile basin, and courtyard altars.
import type { Point2 } from "../../../shared/layout/index.ts";
import { ancientPedimentRoof } from "./ancient-orders.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ISIS_MAT, type IsisCtx } from "./pompeii-landmark-isis-parts.ts";

/** Raised Temple of Isis (space-2 Pronaos + space-3 Cella): podium, 7 marble steps, 6 Corinthian columns, twin niches, Isis statue, rear Bacchus niche. */
export function drawRaisedTemple(ctx: IsisCtx): void {
  const podH = 2.15;
  // 1. High white ashlar-scored stuccoed podium (u = -5.60..+1.55, v = -4.05..+4.05)
  ctx.box(-2.025, 0, 0, 7.15, 0.35, 8.10, ISIS_MAT.tuff);
  ctx.box(-2.025, 0.35, 0, 7.05, podH - 0.55, 8.00, ISIS_MAT.stuccoWhite);
  ctx.box(-2.025, 1.12, 0, 7.10, 0.06, 8.05, ISIS_MAT.marbleShade);
  ctx.box(-2.025, podH - 0.20, 0, 7.22, 0.20, 8.18, ISIS_MAT.marble);

  // 2. Seven-step white marble frontal stair (u = +1.55..+3.55, v = -1.48..+1.48) with stepped cheek walls
  const steps = 7;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const stepU = 3.55 - (2.00 * (i + 0.5)) / steps;
    const stepH = (podH * (i + 1)) / steps;
    ctx.box(stepU, 0, 0, 2.00 / steps + 0.02, stepH, 2.94, i % 2 === 0 ? ISIS_MAT.marble : ISIS_MAT.marbleShade);
    for (const side of [-1, 1] as const) {
      ctx.box(stepU, 0, side * 1.62, 2.00 / steps + 0.02, Math.min(podH + 0.16, 0.58 + podH * t * 0.85), 0.32, ISIS_MAT.stuccoWhite);
    }
  }
  for (const side of [-1, 1] as const) ctx.box(3.62, 0, side * 1.62, 0.42, 0.92, 0.42, ISIS_MAT.marble);

  // 3. Pronaos 6 Corinthian columns (4 front + 2 return) & twin cella corner pilasters
  const colH = ctx.cutaway ? 1.15 : 3.55;
  for (const v of [-2.82, -0.94, 0.94, 2.82]) ctx.col(1.18, podH, v, 0.21, colH, "corinthian", ISIS_MAT.stuccoWhite, ISIS_MAT.marble);
  for (const v of [-2.82, 2.82]) {
    ctx.col(-0.55, podH, v, 0.21, colH, "corinthian", ISIS_MAT.stuccoWhite, ISIS_MAT.marble);
    ctx.box(-2.05, podH, v * 0.84, 0.28, colH, 0.34, ISIS_MAT.stuccoWhite);
  }
  for (const side of [-1, 1] as const) {
    ctx.box(-1.55, podH, side * 1.48, 0.28, 0.95, 0.28, ISIS_MAT.bronze);
    ctx.lamp(-1.55, podH + 1.02, side * 1.48);
  }

  // 4. Flanking winged pronaos statue niches (aediculae) on north & south sides (u = -2.15..-0.55, v = +/-3.52)
  const aedH = ctx.cutaway ? 1.15 : 2.45;
  for (const side of [-1, 1] as const) {
    const cv = side * 3.52;
    ctx.box(-1.95, podH, cv, 0.32, aedH, 1.04, ISIS_MAT.stuccoWhite);
    ctx.box(-1.35, podH, side * 3.96, 1.42, aedH, 0.24, ISIS_MAT.stuccoWhite);
    ctx.box(-1.35, podH, side * 3.06, 1.42, aedH, 0.24, ISIS_MAT.stuccoWhite);
    ctx.box(-1.35, podH, cv, 0.65, 0.68, 0.56, ISIS_MAT.marble);
    ctx.lathe(-1.35, cv, [[0.14, podH + 0.68], [0.11, podH + 1.32], [0.08, podH + 1.52], [0.02, podH + 1.58]], 8, ISIS_MAT.gold);
    if (!ctx.cutaway) {
      ctx.box(-1.35, podH + aedH, cv, 1.58, 0.16, 1.24, ISIS_MAT.marble);
      const aedRing: Point2[] = [ctx.pt2(-2.12, cv - 0.60), ctx.pt2(-0.58, cv - 0.60), ctx.pt2(-0.58, cv + 0.60), ctx.pt2(-2.12, cv + 0.60)];
      ancientPedimentRoof(ctx.m, aedRing, ctx.pt(0, podH + aedH + 0.16, 0)[1], 0.45 / M, {
        roof: ISIS_MAT.terracotta, rib: ISIS_MAT.terracottaDark, gable: ISIS_MAT.stuccoWhite, tympanum: ISIS_MAT.marble,
      });
    }
  }

  // 5. Open cella double timber doors folded back inside east wall (u = -2.25)
  const doorH = ctx.cutaway ? 1.10 : 2.95;
  for (const side of [-1, 1] as const) ctx.box(-2.72, podH + 0.04, side * 1.16, 0.88, doorH, 0.10, ISIS_MAT.timber);

  // 6. Hollow rear cult statue plinth (2 arched vaults underneath) & marble/gold Cult Statue of Isis (MANN inv. 976)
  const py = podH;
  ctx.box(-4.52, py, -1.55, 1.28, 1.05, 0.56, ISIS_MAT.marble);
  ctx.box(-4.52, py, 0, 1.28, 1.05, 0.44, ISIS_MAT.marble);
  ctx.box(-4.52, py, 1.55, 1.28, 1.05, 0.56, ISIS_MAT.marble);
  ctx.box(-4.52, py + 1.05, 0, 1.34, 0.28, 3.74, ISIS_MAT.marble);
  ctx.box(-4.52, py + 1.33, 0, 1.40, 0.10, 3.82, ISIS_MAT.marbleShade);
  // Sculpted Cult Statue of Isis (MANN inv. 976): draped marble chiton, connected raised right arm with bronze sistrum, solar-disk diadem
  const sy = py + 1.43;
  ctx.box(-4.48, sy, 0, 0.62, 0.16, 0.62, ISIS_MAT.marble);
  ctx.lathe(-4.48, 0, [
    [0.24, sy + 0.16], [0.22, sy + 0.64], [0.19, sy + 0.94], [0.23, sy + 1.18], [0.13, sy + 1.28], [0.09, sy + 1.36],
    [0.125, sy + 1.48], [0.10, sy + 1.58], [0.02, sy + 1.63],
  ], 12, ISIS_MAT.stuccoWhite);
  // Draped Isis-knot collar band & gilded waist girdle flush against the draped marble mantle
  ctx.lathe(-4.48, 0, [[0.236, sy + 1.04], [0.236, sy + 1.15]], 12, ISIS_MAT.gold);
  // Connected right shoulder, upper arm, raised forearm & bronze sistrum rattle (MANN inv. 976 pose)
  ctx.box(-4.42, sy + 1.06, 0.21, 0.13, 0.14, 0.18, ISIS_MAT.stuccoWhite);
  ctx.box(-4.34, sy + 1.08, 0.28, 0.14, 0.24, 0.11, ISIS_MAT.stuccoWhite);
  ctx.box(-4.32, sy + 1.30, 0.28, 0.05, 0.18, 0.05, ISIS_MAT.bronze);
  ctx.box(-4.32, sy + 1.44, 0.28, 0.09, 0.14, 0.08, ISIS_MAT.gold);
  // Left forearm holding gilded ankh beside hip
  ctx.box(-4.38, sy + 0.86, -0.21, 0.12, 0.22, 0.11, ISIS_MAT.stuccoWhite);
  ctx.box(-4.34, sy + 0.72, -0.22, 0.06, 0.16, 0.08, ISIS_MAT.gold);
  // Slender gilded Isis lunar-disk & horns crown
  ctx.lathe(-4.48, 0, [[0.06, sy + 1.62], [0.08, sy + 1.70], [0.05, sy + 1.76]], 8, ISIS_MAT.gold);

  // 7. South side exterior priest stair (6 limestone steps climbing west-to-east to south cella doorway)
  for (let i = 0; i < 6; i++) {
    const su = -4.60 + (2.05 * (i + 0.5)) / 6;
    const sh = (podH * (i + 1)) / 6;
    ctx.box(su, 0, 2.95, 2.05 / 6 + 0.02, sh, 0.78, ISIS_MAT.limestone);
  }
  ctx.box(-3.58, 0, 3.42, 2.15, 0.95, 0.20, ISIS_MAT.stuccoWhite);

  // 8. Rear exterior arched Bacchus niche (h) facing West courtyard (space-3c)
  const bh = ctx.cutaway ? 1.10 : 2.35;
  ctx.box(-5.68, podH, 0, 0.42, 0.55, 1.52, ISIS_MAT.marble);
  for (const side of [-1, 1] as const) ctx.box(-5.66, podH + 0.55, side * 0.66, 0.36, bh - 0.55, 0.24, ISIS_MAT.stuccoWhite);
  ctx.lathe(-5.66, 0, [[0.14, podH + 0.55], [0.11, podH + 1.15], [0.08, podH + 1.35], [0.02, podH + 1.42]], 8, ISIS_MAT.gold);
  if (!ctx.cutaway) ctx.box(-5.66, podH + bh, 0, 0.54, 0.22, 1.78, ISIS_MAT.marble);

  // 9. Temple entablature, classical pediment & terracotta gable roof (exterior only)
  if (!ctx.cutaway) {
    const ey = podH + colH;
    ctx.box(-2.00, ey, 0, 7.12, 0.58, 6.42, ISIS_MAT.stuccoWhite);
    ctx.box(-2.00, ey + 0.52, 0, 7.36, 0.14, 6.66, ISIS_MAT.marble);
    const roofRing: Point2[] = [ctx.pt2(-5.58, -3.26), ctx.pt2(1.58, -3.26), ctx.pt2(1.58, 3.26), ctx.pt2(-5.58, 3.26)];
    ancientPedimentRoof(ctx.m, roofRing, ctx.pt(0, ey + 0.66, 0)[1], 1.46 / M, {
      roof: ISIS_MAT.terracotta, rib: ISIS_MAT.terracottaDark, gable: ISIS_MAT.stuccoWhite,
      tympanum: ISIS_MAT.marble, acroteria: false,
    });
    // Refined marble palmette acroteria at front/rear pediment apex and corners
    for (const u of [-5.58, 1.58]) {
      ctx.box(u, ey + 2.10, 0, 0.24, 0.34, 0.34, ISIS_MAT.marble);
      for (const s of [-1, 1] as const) ctx.box(u, ey + 0.66, s * 3.28, 0.22, 0.26, 0.22, ISIS_MAT.marble);
    }
  }
}

/** Purgatorium (space-4): pedimented stucco enclosure, north doorway, internal 6-step stair & sunken turquoise Nile basin. */
export function drawPurgatorium(ctx: IsisCtx): void {
  // Marble perimeter plinth under the 4 walls (leaving stair & subterranean Nile water basin open below).
  ctx.box(5.70, 0, 3.00, 3.44, 0.18, 0.42, ISIS_MAT.marble);
  ctx.box(5.70, 0, 5.40, 3.44, 0.18, 0.42, ISIS_MAT.marble);
  ctx.box(4.05, 0, 4.20, 0.42, 0.18, 2.52, ISIS_MAT.marble);
  ctx.box(7.35, 0, 4.20, 0.42, 0.18, 2.52, ISIS_MAT.marble);
  // Open timber door leaf swung inward on east jamb of north doorway
  ctx.box(6.22, 0.20, 3.42, 0.08, ctx.cutaway ? 1.05 : 2.05, 0.68, ISIS_MAT.timber);
  // Internal 6-step descent along south wall leading west down to subterranean sacred Nile water basin
  const basinBase = ctx.cutaway ? -0.10 : -0.30;
  const topY = 0.20;
  for (let i = 0; i < 6; i++) {
    const su = 6.95 - i * 0.28;
    const sy = topY - ((topY - (basinBase + 0.08)) * (i + 1)) / 6;
    ctx.box(su, basinBase, 4.72, 0.28, Math.max(0.06, sy - basinBase), 0.86, ISIS_MAT.limestone);
  }
  // Subterranean sacred Nile water basin (turquoise water clearly visible in cutaway & through open doorway)
  ctx.box(4.78, basinBase, 4.20, 1.12, 0.08, 1.92, ISIS_MAT.marbleShade);
  ctx.box(4.78, basinBase + 0.08, 4.20, 0.98, 0.05, 1.74, ISIS_MAT.water);
  // Bronze tripod lampstand seated on the Purgatorium landing beside the stair
  ctx.box(5.32, 0.18, 3.48, 0.22, 0.44, 0.22, ISIS_MAT.bronze);
  ctx.lamp(5.32, 0.64, 3.48);
  // Exterior stucco pilasters, pedimented north entry gable & miniature terracotta roof (lifted in cutaway)
  if (ctx.cutaway) return;
  for (const u of [4.18, 5.22, 6.32, 7.22]) ctx.box(u, 0.18, 2.86, 0.22, 2.85, 0.14, ISIS_MAT.marble);
  ctx.box(5.78, 2.40, 2.84, 1.56, 0.14, 0.24, ISIS_MAT.marble);
  ctx.m.face([ctx.pt(5.05, 2.54, 2.80), ctx.pt(6.51, 2.54, 2.80), ctx.pt(5.78, 2.98, 2.80)], ISIS_MAT.stuccoWhite, 0.96);
  const pRing: Point2[] = [ctx.pt2(3.96, 2.92), ctx.pt2(7.44, 2.92), ctx.pt2(7.44, 5.48), ctx.pt2(3.96, 5.48)];
  ancientPedimentRoof(ctx.m, pRing, ctx.pt(0, 3.03, 0)[1], 0.82 / M, {
    roof: ISIS_MAT.terracotta, rib: ISIS_MAT.terracottaDark, gable: ISIS_MAT.stuccoWhite,
    tympanum: ISIS_MAT.marble, acroteria: false,
  });
}

/** Courtyard altars (main altar k, twin flank altars l) and NE square ritual ash pit / favissa (m). */
export function drawCourtyardAltars(ctx: IsisCtx): void {
  // Main sacrificial altar (k) at (u = +2.70, v = +3.05) SE of temple steps (exact Mau 1899 placement)
  ctx.box(2.70, 0, 3.05, 2.25, 0.22, 1.52, ISIS_MAT.tuff);
  ctx.box(2.70, 0.22, 3.05, 1.95, 0.98, 1.24, ISIS_MAT.stuccoWhite);
  ctx.box(2.70, 1.20, 3.05, 2.12, 0.14, 1.40, ISIS_MAT.marble);
  for (const side of [-1, 1] as const) ctx.box(2.70 + side * 0.88, 1.34, 3.05, 0.24, 0.18, 1.28, ISIS_MAT.marbleShade);
  ctx.box(2.70, 1.34, 3.05, 1.32, 0.08, 0.88, ISIS_MAT.ash);
  ctx.lamp(2.70, 1.46, 3.05);

  // Two smaller stuccoed flank altars (l) north & south of the temple pronaos
  for (const side of [-1, 1] as const) {
    ctx.box(0.45, 0, side * 4.45, 0.96, 0.18, 0.80, ISIS_MAT.tuff);
    ctx.box(0.45, 0.18, side * 4.45, 0.78, 0.74, 0.64, ISIS_MAT.stuccoWhite);
    ctx.box(0.45, 0.92, side * 4.45, 0.92, 0.12, 0.76, ISIS_MAT.marble);
  }

  // Square ritual ash pit / favissa (m) in the NE courtyard corner (u = +5.45, v = -4.30)
  ctx.box(5.45, 0, -4.30, 1.55, 0.68, 0.24, ISIS_MAT.brick);
  ctx.box(5.45, 0, -3.00, 1.55, 0.68, 0.24, ISIS_MAT.brick);
  ctx.box(4.79, 0, -3.65, 0.24, 0.68, 1.54, ISIS_MAT.brick);
  ctx.box(6.11, 0, -3.65, 0.24, 0.68, 1.54, ISIS_MAT.brick);
  ctx.box(5.45, 0.02, -3.65, 1.12, 0.24, 1.12, ISIS_MAT.ash);
}
