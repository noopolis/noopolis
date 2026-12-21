// A kitchen up close: base cabinets with doors, handles and a plinth, the worktop, a sink and its tap, a hob with its
// burners, the things a kitchen is used with (a kettle, a mate and its yerba, jars, a board, a fruit bowl), and a
// fridge with its doors and the notes on it. Same coordinates as furniture.ts: a run stands against the back wall at
// `back` and faces +z. Looks only.
import type { MeshSink } from "./city-solids.ts";
import { frustum, tint } from "./furniture-detail.ts";
import { kitFridge, kitKitchenRun } from "./kit-furnish.ts";
import { MODEL_PER_METRE as M } from "./vehicle-sizes.ts";

const FLOOR = .14, STEEL = "#8d9f9d", HOB = "#2b2a29", BURNER = "#5a5654";

export interface KitchenRun {
  // Where the run stands: its middle along x, the back wall it stands on, its length and depth.
  x: number; back: number; length: number; depth?: number;
  carcass: string; worktop: string;
  // Whether to set a sink and a hob into the worktop, and the things on it.
  sink?: boolean; hob?: boolean; things?: boolean;
  // Which end the hob keeps to (+1 toward +x).
  side?: number;
}

/** A run of base cabinets along the back wall, its worktop's top at 0.90 m in model units. */
export function kitchenRun(m: MeshSink, run: KitchenRun): void {
  const { x, back, length, carcass, worktop } = run, depth = run.depth ?? .62, side = run.side ?? 1, z = back + depth / 2, face = back + depth;
  if (kitKitchenRun(m, { x, back, length, depth, side, ...(run.sink && { sink: true }), ...(run.hob && { hob: true }) })) return;
  m.box(x, FLOOR, z - .02, length, .1 * M, depth - .06, tint(carcass, .55));
  m.box(x, FLOOR + .1 * M, z, length, .76 * M, depth, carcass);
  // Doors in pairs about .6 wide: the seams between them, a drawer line under the top and a handle on each.
  const doors = Math.max(1, Math.round(length / .6)), door = length / doors, seam = tint(carcass, .68);
  for (let i = 0; i < doors; i++) {
    const dx = x - length / 2 + door * (i + .5);
    if (i) m.box(dx - door / 2, FLOOR + .12 * M, face + .002, .012, .72 * M, .006, seam);
    m.box(dx, FLOOR + .68 * M, face + .002, door - .02, .01, .006, seam);
    m.box(dx, FLOOR + .74 * M, face + .012, door * .4, .02, .02, STEEL);
    m.box(dx + (i % 2 ? -1 : 1) * (door / 2 - .07), FLOOR + .36 * M, face + .012, .02, .18 * M, .02, STEEL);
  }
  m.box(x, FLOOR + .86 * M, z + .02, length + .04, .04 * M, depth + .04, worktop);
  const top = FLOOR + .9 * M;
  if (run.hob) hob(m, x + side * (length / 2 - .4), back + .3, top);
  if (run.sink) sink(m, x - side * Math.min(length / 2 - .4, .5), back + .32, top);
  if (run.things !== false && length >= 1.2) things(m, x + side * .05, back + .22, top, length);
}

function hob(m: MeshSink, x: number, z: number, y: number): void {
  m.box(x, y, z, .56, .012, .5, HOB);
  for (const [dx, dz, r] of [[-.13, -.11, .07], [.13, -.11, .055], [-.13, .11, .055], [.13, .11, .07]] as const) {
    m.oval(x + dx, y + .014, z + dz, r, r, BURNER, 12);
    m.oval(x + dx, y + .016, z + dz, r * .45, r * .45, HOB, 10);
  }
}

function sink(m: MeshSink, x: number, z: number, y: number): void {
  m.box(x, y, z, .56, .008, .44, STEEL);
  m.ground(x, z + .01, .44, .32, y + .01, tint(STEEL, .62));
  m.box(x, y, z - .19, .04, .26, .04, STEEL);
  m.box(x, y + .24, z - .12, .03, .03, .16, STEEL);
}

// The things in use on the worktop: a kettle, a mate gourd with its straw and the yerba packet, jars and a board.
function things(m: MeshSink, x: number, z: number, y: number, length: number): void {
  frustum(m, x - .22, y, z, .09, .075, .2, "#c9c6bf", 10);
  m.box(x - .22 + .1, y + .08, z, .03, .1, .02, "#2f2d2b");
  frustum(m, x + .02, y, z + .06, .045, .055, .08, "#8a5a32", 8);
  m.box(x + .03, y + .07, z + .06, .008, .1, .008, "#c9b27a");
  m.box(x + .14, y, z - .02, .1, .2, .06, "#e3c54a");
  if (length < 1.8) return;
  for (const [i, dx] of [.42, .52, .62].entries()) frustum(m, x + dx, y, z - .08, .04, .04, .13 + i * .03, ["#d8cfb8", "#b9d3d6", "#d9b98c"][i]!, 8);
  m.box(x - .55, y, z + .04, .38, .02, .26, "#b98a5a");
}

/** A fridge against the back wall: its doors, their handles and the notes held on it. */
export function fridge(m: MeshSink, x: number, back: number, w: number, h: number, d: number, color = "#dfe3dc"): void {
  if (kitFridge(m, x, back, w, d)) return;
  const mh = h * M, z = back + d / 2, face = back + d;
  m.box(x, FLOOR, z, w, mh, d, color);
  m.box(x, FLOOR + mh * .66, face + .002, w - .02, .012, .006, tint(color, .7));
  for (const y of [mh * .3, mh * .76]) m.box(x + w / 2 - .07, FLOOR + y, face + .015, .025, mh * .2, .025, STEEL);
  m.box(x - w * .12, FLOOR + mh * .42, face + .004, .17, .22 * M, .004, "#f4efe2");
  m.box(x + w * .08, FLOOR + mh * .5, face + .006, .1, .1 * M, .004, "#e0b13a");
}

/** A fruit bowl, two cups and a folded paper on a table whose top is at y. */
export function tableThings(m: MeshSink, x: number, z: number, y: number, seed = 0): void {
  frustum(m, x, y, z, .07, .13, .06, "#d8cfb8", 12);
  for (const [dx, dz, c] of [[-.04, .02, "#e07a3e"], [.04, -.02, "#e0b13a"], [0, .05, "#b8475f"]] as const) m.crown(x + dx, y + .04, z + dz, .045, .06, c);
  for (const s of [-1, 1]) frustum(m, x + s * (.32 + (seed % 2) * .05), y, z + s * .12, .035, .04, .08, s > 0 ? "#efe9dc" : "#5b7a8c", 8);
  m.box(x - .28, y, z - .16, .22, .006, .3, "#f4efe2");
}
