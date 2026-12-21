// Temple of Isis statuary from the sacred records. Findspot equals display place for the portico pair (Mau 1899 ch. XXV).
// Cella: the base and two empty tufa pedestals only. No image was found there, so none is drawn.
import type { IsisCtx } from "./pompeii-landmark-isis-parts.ts";
import { isisPen } from "./pompeii-sacred-pens.ts";
import { drawPlacements, type Placement } from "./pompeii-sacred-placement.ts";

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
  { id: "isis-cella-images", u: -4.52, v: -0.9, z: CELLA_FLOOR_M + ISIS_CELLA_BASE_M, facing: "+u", baseM: 0.35, footM: 0.4 },
  { id: "isis-cella-images", u: -4.52, v: 0.9, z: CELLA_FLOOR_M + ISIS_CELLA_BASE_M, facing: "+u", baseM: 0.35, footM: 0.4 },
];

/** Draws every Isis statue and returns the label spec for the cutaway. */
export function drawIsisStatues(ctx: IsisCtx): IsisStatueLabel[] {
  const labels: IsisStatueLabel[] = [];
  drawPlacements(isisPen(ctx), ISIS_PLACEMENTS, (name, uM, vM, yM) => labels.push({ name, uM, vM, yM }));
  return labels;
}
