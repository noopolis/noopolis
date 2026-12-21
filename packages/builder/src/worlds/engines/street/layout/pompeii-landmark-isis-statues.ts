// Temple of Isis statuary from the sacred records. Findspot equals display place for the portico pair (Mau 1899 ch. XXV).
// Cella: the rear masonry base carries two attested ~0.40 m square tufa pedestals. The northern pedestal carries an
// explicit best-guess cult statue of Isis (Capitoline type, marked [reconstructed] and distinct from portico find MANN 976);
// the southern companion pedestal remains empty for the lost Osiris-Serapis image.
import { ISIS_MAT, type IsisCtx } from "./pompeii-landmark-isis-parts.ts";
import { isisPen } from "./pompeii-sacred-pens.ts";
import { drawPlacements, type Placement } from "./pompeii-sacred-placement.ts";
import { sacredLabel, sacredRecord } from "./pompeii-sacred-records.ts";
import type { StatueSink } from "./pompeii-statue-geometry.ts";
import { drawStatue, facingToYaw } from "./pompeii-statues.ts";

export interface IsisStatueLabel { name: string; uM: number; vM: number; yM: number }

/** Height of the cella rear base: about six feet (Mau 1899). */
export const ISIS_CELLA_BASE_M = 1.83;
const CELLA_FLOOR_M = 2.15;

/**
 * Statue placements in Isis-local metres. West portico wall face is at u = -11.96, north wall v = -10.05, south wall v = 9.60.
 * The Sacrarium doorway cuts the west wall at v 6.75..7.65, so the SW pedestal sits south of it.
 */
export const ISIS_PLACEMENTS: readonly Placement[] = [
  { id: "isis-portico-isis-mann976", u: -11.5, v: -9.35, facing: "+u" },
  { id: "isis-portico-venus-mann6298", u: -11.5, v: 8.5, facing: "+u" },
  { id: "isis-portico-herm-sorex", u: -10.2, v: 9.15, facing: "-v", footM: 0.5 },
  { id: "isis-harpocrates-shrine", u: 11.55, v: 0, z: 0.72, facing: "-u", baseM: 0, footM: 0.01 },
  { id: "isis-bacchus-niche", u: -5.68, v: 0, z: CELLA_FLOOR_M + 0.55, facing: "-u", baseM: 0, footM: 0.01 },
  { id: "isis-cella-isis-reconstructed", u: -4.52, v: -0.9, z: CELLA_FLOOR_M + ISIS_CELLA_BASE_M, facing: "+u", baseM: 0.35, footM: 0.4 },
  { id: "isis-cella-images", u: -4.52, v: 0.9, z: CELLA_FLOOR_M + ISIS_CELLA_BASE_M, facing: "+u", baseM: 0.35, footM: 0.4 },
];

const SCULPTED_IDS = new Set(["isis-cella-isis-reconstructed", "isis-portico-isis-mann976"]);

const isisSink = (ctx: IsisCtx): StatueSink => ({
  face: (points, paint, light, shade) =>
    ctx.m.face(points.map(([u, y, v]) => ctx.pt(u, y, v)), paint, light, shade),
});

/** Draws every Isis statue (sculpted models for cella & portico Isis, record silhouettes for others) and returns labels. */
export function drawIsisStatues(ctx: IsisCtx): IsisStatueLabel[] {
  const labels: IsisStatueLabel[] = [];
  const boxPlacements = ISIS_PLACEMENTS.filter((p) => !SCULPTED_IDS.has(p.id));
  drawPlacements(isisPen(ctx), boxPlacements, (name, uM, vM, yM) => labels.push({ name, uM, vM, yM }));

  const sink = isisSink(ctx);
  const detail = ctx.cutaway ? "close" : "far";
  for (const p of ISIS_PLACEMENTS) {
    if (!SCULPTED_IDS.has(p.id)) continue;
    const rec = sacredRecord(p.id);
    const z0 = p.z ?? 0;
    const baseM = rec.figure?.pedestalM ?? p.baseM ?? 0.9;
    const foot = p.footM ?? 0.82;
    const baseMat = p.id === "isis-cella-isis-reconstructed" ? ISIS_MAT.tuff : ISIS_MAT.marbleShade;
    const capMat = p.id === "isis-cella-isis-reconstructed" ? ISIS_MAT.limestone : ISIS_MAT.marble;
    if (baseM > 0) {
      ctx.box(p.u, z0, p.v, foot, baseM - 0.06, foot, baseMat);
      ctx.box(p.u, z0 + baseM - 0.06, p.v, foot + 0.08, 0.06, foot + 0.08, capMat);
    }
    drawStatue(sink, p.id, { x: p.u, y: z0 + baseM, z: p.v, yaw: facingToYaw(p.facing) }, { detail });
    labels.push({ name: sacredLabel(p.id), uM: p.u, vM: p.v, yM: z0 + baseM + (rec.figure?.heightM ?? 1.0) + 0.35 });
  }
  return labels;
}
