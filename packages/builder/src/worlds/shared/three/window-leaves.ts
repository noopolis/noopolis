// A window's leaf, swung or slid open while someone leans out (the street engine's applause): a painted frame round its
// glass with a middle rail, hinged at the origin and running along +x one unit wide, as tall as its model's aspect.
// Drawn as a parked traffic body scaled to the window's half width, so a few aspects fit every window the facades draw.
import type { MeshSink } from "./city-mesh.ts";

const ASPECTS = [200, 225, 250, 275, 300, 325, 350, 375, 400, 425, 450] as const;
/** A leaf model: its height over its width, in hundredths. */
export type WindowLeafModel = `window-leaf-${typeof ASPECTS[number]}`;

// The frame's width and the leaf's thickness, in leaf widths; the frame's paint and the glass.
const FRAME = .16, THICK = .12, PAINT = "#ece4d2", GLASS = "#4a5866";

function windowLeaf(m: MeshSink, high: number): void {
  for (const x of [FRAME / 2, 1 - FRAME / 2]) m.box(x, 0, 0, FRAME, high, THICK, PAINT);
  for (const y of [0, high * .56, high - FRAME]) m.box(.5, y, 0, 1 - 2 * FRAME, y && y < high - FRAME ? FRAME * .6 : FRAME, THICK, PAINT);
  m.box(.5, FRAME, 0, 1 - 2 * FRAME, high - 2 * FRAME, THICK * .4, GLASS);
}

/** Every leaf model, by name. */
export const windowLeafModels = Object.fromEntries(ASPECTS.map((a) => [`window-leaf-${a}`, (m: MeshSink) => { windowLeaf(m, a / 100); }])) as
  Record<WindowLeafModel, (m: MeshSink) => void>;

/** The leaf model for a pane `high` tall and `wide` across (one leaf of a pair is half the window), and its height drawn. */
export function windowLeafModel(wide: number, high: number): { model: WindowLeafModel; high: number } {
  const aspect = ASPECTS.reduce((best, a) => Math.abs(a / 100 - high / wide) < Math.abs(best / 100 - high / wide) ? a : best);
  return { model: `window-leaf-${aspect}`, high: aspect / 100 * wide };
}
