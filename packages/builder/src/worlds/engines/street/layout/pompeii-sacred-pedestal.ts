// [excavated] Cella cult-statue pedestal with record-keyed figures. Replaces the old generic gold-box statues.
import { MAT, type MetreFrame } from "./pompeii-sacred-civic-kit.ts";
import type { Facing } from "./pompeii-sacred-figures.ts";
import { framePen } from "./pompeii-sacred-pens.ts";
import { drawPlacements } from "./pompeii-sacred-placement.ts";
import { sacredLabel } from "./pompeii-sacred-records.ts";

/**
 * Draws a pedestal and one statue per record id across its width. A figure-less record (lost image) leaves the bay empty.
 * Every statue and its label come from the record store: nothing is drawn that no record supports.
 */
export function drawCultPedestal(
  f: MetreFrame, uM: number, vM: number, zM: number, depthM: number, widthM: number, heightM: number,
  ids: readonly string[], facing: Facing, skipBays?: readonly number[],
): void {
  f.box(uM, vM, zM, depthM + 0.35, widthM + 0.4, 0.22, MAT.marbleShade);
  f.box(uM, vM, zM + 0.22, depthM, widthM, heightM, MAT.marble);
  f.box(uM, vM, zM + 0.22 + heightM, depthM + 0.18, widthM + 0.18, 0.16, MAT.marbleShade);
  const topZ = zM + 0.38 + heightM;
  const n = ids.length;
  const placements = ids.flatMap((id, i) => {
    const v = vM + (n === 1 ? 0 : (i / (n - 1) - 0.5) * 0.68) * widthM;
    if (skipBays?.includes(i)) {
      f.label(sacredLabel(id), uM, v, topZ + 3.1);
      return [];
    }
    return [{ id, u: uM, v, z: topZ, facing, baseM: 0.12, footM: 0.9 }];
  });
  drawPlacements(framePen(f), placements, (text, u, v, z) => f.label(text, u, v, z));
}
