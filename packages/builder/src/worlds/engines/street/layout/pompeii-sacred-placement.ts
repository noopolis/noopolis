// Draws record-keyed statues on small bases and reports the label text, so every god statue links to a record.
import { drawSacredFigure, type Facing, type FigurePen } from "./pompeii-sacred-figures.ts";
import { sacredLabel, sacredRecord } from "./pompeii-sacred-records.ts";

export interface Placement {
  /** Record id from the sacred record store. */
  id: string;
  u: number;
  v: number;
  /** Floor height of the base underside, metres. */
  z?: number;
  facing: Facing;
  /** Base height in metres when the record has no recorded one (an empty base). */
  baseM?: number;
  /** Base footprint in metres. */
  footM?: number;
}

export type LabelSink = (text: string, u: number, v: number, z: number) => void;

/** Draws the base and figure for each placement. A record with no figure draws an empty base and a lost-image label. */
export function drawPlacements(pen: FigurePen, list: readonly Placement[], label?: LabelSink): void {
  for (const p of list) {
    const rec = sacredRecord(p.id);
    const z0 = p.z ?? 0;
    const baseM = rec.figure?.pedestalM ?? p.baseM ?? 0.9;
    const foot = p.footM ?? (rec.figure?.type === "herm" ? 0.5 : 0.82);
    if (baseM > 0) {
      pen.box(p.u, p.v, z0, foot, foot, baseM, "marbleShade");
      pen.box(p.u, p.v, z0 + baseM - 0.06, foot + 0.1, foot + 0.1, 0.06, "marble");
    }
    if (rec.figure) drawSacredFigure(pen, rec.figure, p.u, p.v, z0 + baseM, p.facing);
    const top = z0 + baseM + (rec.figure?.heightM ?? 0) + 0.45;
    if (label) label(sacredLabel(p.id), p.u, p.v, top);
  }
}
