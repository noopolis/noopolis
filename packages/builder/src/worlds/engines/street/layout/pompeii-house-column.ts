// The columns of a Pompeian house: which order a court wears (by house and room) and how one column is drawn.
// Orders follow Mau 1899 for the House of the Faun (ch. XXXVI: first peristyle Ionic, second peristyle Doric of brick
// with tufa capitals and edged shafts, tetrastyle atrium with four Corinthian tufa columns about 20 ft high) and are
// RECONSTRUCTED for every other house (Doric peristyle, ch. LII "the Doric column lengthened in many private houses";
// Tuscan supports for a tetrastyle atrium). The lower third of stuccoed shafts was painted dark red or yellow after the
// earthquake (Mau ch. XXXVIII, LII).
import type { CitySolids } from "../../../shared/layout/index.ts";
import { drawStyledColumn } from "./ancient-column-draw.ts";
import { FLUTES, VITRUVIAN_RATIO, type ColumnLook } from "./ancient-column-style.ts";
import type { AncientOrder } from "./ancient-orders.ts";

const STONE = "#c9b191", IVORY = "#f4e3bf", RED = "#9e3824";

/** The order of a court's columns. `special` is the house's PompeiiHouse.special; `label` the room's P-LOD space number. */
export function houseColumnOrder(special: string | undefined, label: string, use: string, tetrastyle: boolean): AncientOrder {
  if (special === "faun") return use === "atrium" ? "corinthian" : label === "36" ? "ionic" : "doric";
  return use === "atrium" || tetrastyle ? "tuscan" : "doric";
}

/** A column on its plinth, in metres. The shaft keeps the caller's height; its radius follows the order's Vitruvian ratio. */
export function houseColumn(m: CitySolids, u: number, t: number, topY: number, order: AncientOrder, redDado: boolean): void {
  m.box(u, 0, t, .48, .23, .48, STONE);
  const look: ColumnLook = {
    flutes: order === "ionic" || order === "corinthian" ? FLUTES[order] : 0, plain: redDado ? 1 / 3 : 0, ratio: VITRUVIAN_RATIO[order],
    base: order !== "doric", stucco: IVORY, ...(redDado && { lower: RED }),
  };
  drawStyledColumn(m, u, .23, t, .2, Math.max(1.2, topY - .46), order, look, IVORY, IVORY, 0, 1);
}
