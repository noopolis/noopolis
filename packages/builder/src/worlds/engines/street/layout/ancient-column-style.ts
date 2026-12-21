// A dynamic scope that dresses every ancientColumn drawn inside it with a period look (fluting, stucco, painted lower
// third, Vitruvian proportions). Outside a scope ancientColumn is unchanged, so only the cities that open one
// (Pompeii) change; Rome and Athens draw as before. A recorder lets a test list the orders a building really draws.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import type { AncientOrder } from "./ancient-order-type.ts";

/** How one column is dressed. Every field has a default from the order (see columnLook). */
export interface ColumnLook {
  // Flutes on the upper shaft (0 = edged or smooth shaft).
  flutes: number;
  // Share of the shaft kept plain at the foot (Mau: the lower third of fluted shafts was left flat).
  plain: number;
  // Total height over the lower diameter, base and capital included (Vitruvius).
  ratio: number;
  // A coat of stucco over the shaft, and paint on its lower third.
  stucco?: Material;
  lower?: Material;
  // A capital recast in stucco: its paint, and the order whose form it was moulded to resemble (Apollo court, Mau X).
  capital?: Material;
  capitalOrder?: AncientOrder;
  // A foot: the Attic base (Ionic, Corinthian) or the Tuscan base. The Greek Doric has none.
  base: boolean;
}

export type ColumnStyle = (order: AncientOrder) => Partial<ColumnLook> | undefined;

/**
 * Proportions as height over lower diameter. Tuscan 7 (Vitruvius IV.7.2), Doric 7 (IV.3.4: 14 modules of half a
 * diameter), Ionic 9 (IV.1.8; III.3.10 gives 8 to 10 by spacing), Corinthian 10 (the Ionic column with a capital as high
 * as the diameter, IV.1.11). Reconstructed where a building has none of its own.
 */
export const VITRUVIAN_RATIO: Readonly<Record<AncientOrder, number>> = { tuscan: 7, doric: 7, ionic: 9, corinthian: 10 };
/** Flutes by order: 20 for the Doric (IV.3.9), 24 for the Ionic and Corinthian (III.5.14). The Tuscan shaft is smooth. */
export const FLUTES: Readonly<Record<AncientOrder, number>> = { tuscan: 0, doric: 20, ionic: 24, corinthian: 24 };

const ROMAN_FOOT_M = .296;
/** Top over bottom diameter by shaft height (Vitruvius III.3.12, heights in Roman feet; Tuscan: three quarters, IV.7.2). */
export function taper(order: AncientOrder, heightM: number): number {
  if (order === "tuscan") return .75;
  const feet = heightM / ROMAN_FOOT_M;
  return feet <= 15 ? 5 / 6 : feet <= 20 ? 5.5 / 6.5 : feet <= 30 ? 6 / 7 : feet <= 40 ? 6.5 / 7.5 : 7 / 8;
}

let active: ColumnStyle | undefined;
let recorder: ((order: AncientOrder) => void) | undefined;

/** Run `draw` with every column in it dressed by `style` (nesting restores the outer style). */
export function withColumnStyle<T>(style: ColumnStyle, draw: () => T): T {
  const outer = active;
  active = style;
  try { return draw(); } finally { active = outer; }
}

/** Run `draw` and list the order of every column it draws, whatever the style. For tests. */
export function recordColumnOrders<T>(draw: () => T): { result: T; orders: AncientOrder[] } {
  const orders: AncientOrder[] = [], outer = recorder;
  recorder = (order) => { orders.push(order); outer?.(order); };
  try { return { result: draw(), orders }; } finally { recorder = outer; }
}

export const noteColumn = (order: AncientOrder): void => recorder?.(order);

// Level of detail. A landmark's model is built once for every zoom, so its columns are drawn plain (a stand-in as light as
// the old column) and the fine column (flutes, base, carved capital) is collected on the side, to be drawn over the
// plain one only on the street-detail tiles. The plain column stands inside the fine one, so nothing shows through.
let coarse = false;
/** One column the collector took: where it stands and which faces of the collector's solids are its fine drawing. */
export interface CollectedColumn { x: number; z: number; from: number; to: number }
let collector: { m: CitySolids; columns: CollectedColumn[] } | undefined;

/** Run `draw` with every styled column drawn plain. */
export function withPlainColumns<T>(draw: () => T): T {
  const outer = coarse;
  coarse = true;
  try { return draw(); } finally { coarse = outer; }
}

/** Run `draw` and draw the fine form of every styled column into `into`, not into what `draw` builds. Lists the columns. */
export function collectFineColumns(into: CitySolids, draw: () => void): CollectedColumn[] {
  const outer = collector, columns: CollectedColumn[] = [];
  collector = { m: into, columns };
  try { draw(); } finally { collector = outer; }
  return columns;
}

export const plainColumns = (): boolean => coarse;
export const fineCollector = (): typeof collector => collector;

/** The look of a column of `order` in the active scope; undefined outside one. */
export function columnLook(order: AncientOrder): ColumnLook | undefined {
  if (!active) return undefined;
  const given = active(order) ?? {};
  return { flutes: FLUTES[order], plain: 0, ratio: VITRUVIAN_RATIO[order], base: order !== "doric", ...given };
}
