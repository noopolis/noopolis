// A map's trees drawn as instances (tree-draws.ts) rather than inside its tiles: the source gives them in square cells
// and, for any tree, the model it takes at each distance on a day and its instance floats. Each frame picks the cells
// in view and, by how many canvas pixels a unit spans at each (the same measure the tiles use, map-tiles-view.ts), the
// distance it is drawn at: the full model near, a simple crown in the middle distance, crossed cards far off, nothing beyond.
// Trees the view leaves out (under an opened station, in front of a followed body) are left out. A frame that picks
// what the last one did returns the same groups, so the renderer uploads nothing. No DOM and no three.js.
import type { AxisView } from "../layout/index.ts";
import { treeAssetVersion } from "./tree-assets.ts";
import { eyeScale, eyeTileDistance, type TileBox } from "./map-tiles-view.ts";
// One model's vertices (scene-frame.ts Vertices).
type Vertices = Float32Array;

export interface TreeCell {
  readonly box: TileBox;
  readonly floor: number;
  readonly ceiling: number;
  readonly trees: readonly number[];
}

export const TREE_NEAR = 0, TREE_MID = 1, TREE_FAR = 2;
// Canvas pixels per unit from which a tree draws near, in the middle distance and far; below the last, not at all.
export const TREE_BANDS: readonly [near: number, mid: number, far: number] = [7, 2.2, .55];

export interface TreeSource {
  readonly cells: readonly TreeCell[];
  readonly count: number;
  // The model a tree takes at a distance (TREE_NEAR, TREE_MID, TREE_FAR) on a day of the year: the same array for the
  // same model.
  model(tree: number, lod: number, day: number): Vertices;
  // Every tree's instance floats on a day, `stride` floats a tree, in tree order.
  instances(day: number): Float32Array;
  readonly stride: number;
}

export interface TreeGroup {
  readonly model: Vertices;
  // The trees drawn with it, in order.
  readonly trees: Int32Array;
}

export interface TreeFrame {
  readonly source: TreeSource;
  readonly day: number;
  readonly instances: Float32Array;
  readonly groups: readonly TreeGroup[];
}

/** The distance band a cell draws at in a view, or -1 when it is off the canvas or too far for any. */
export function cellBand(view: AxisView, cell: TreeCell): number {
  let scale: number;
  if (view.perspective) {
    const distance = eyeTileDistance(view, cell.box, cell.floor, cell.ceiling);
    if (distance === undefined) return -1;
    scale = eyeScale(view, distance);
  } else {
    const { right, down, ox, oy, w, h } = view;
    scale = view.scale;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const x of [cell.box[0], cell.box[1]]) for (const z of [cell.box[2], cell.box[3]]) for (const y of [cell.floor, cell.ceiling]) {
      const sx = ox + (x * right[0] + y * right[1] + z * right[2]) * scale, sy = oy + (x * down[0] + y * down[1] + z * down[2]) * scale;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    if (x1 < 0 || x0 > w || y1 < 0 || y0 > h) return -1;
  }
  return scale >= TREE_BANDS[0] ? TREE_NEAR : scale >= TREE_BANDS[1] ? TREE_MID : scale >= TREE_BANDS[2] ? TREE_FAR : -1;
}

/** Picks the trees a frame draws; `last` is the previous frame's pick, returned as it is when nothing changed. */
export function pickTrees(source: TreeSource, view: AxisView, hidden: ReadonlySet<number>, day: number, last: TreeFrame | null): TreeFrame | null {
  // A still camera on the same day with the same trees hidden picks what it picked: skip the cells altogether.
  const p = view.perspective, hide = [...hidden].sort((a, b) => a - b).join(",");
  const state = "|" + day + "|" + hide + "|" + treeAssetVersion();
  const look = [...view.right, ...view.down, ...view.front, view.scale, view.ox, view.oy, view.w, view.h, ...p ? [...p.eye, p.focal] : []].join(",") + state;
  if (last && last.source === source && looks.get(last) === look) return last;
  const bands = source.cells.map((cell) => cellBand(view, cell));
  const key = bands.join("") + state;
  if (last && last.source === source && keys.get(last) === key) {
    looks.set(last, look);
    return last;
  }
  const byModel = new Map<Vertices, number[]>();
  source.cells.forEach((cell, c) => {
    const band = bands[c]!;
    if (band < 0) return;
    for (const [model, trees] of cellGroups(source, cell, band, day)) {
      let list = byModel.get(model);
      for (const tree of trees) {
        if (hidden.has(tree)) continue;
        if (list) list.push(tree);
        else byModel.set(model, list = [tree]);
      }
    }
  });
  const frame: TreeFrame = { source, day, instances: source.instances(day), groups: [...byModel].map(([model, trees]) => ({ model, trees: Int32Array.from(trees) })) };
  keys.set(frame, key);
  looks.set(frame, look);
  return frame;
}

const keys = new WeakMap<TreeFrame, string>(), looks = new WeakMap<TreeFrame, string>();

// A cell's trees by the model each takes at a distance on a day, in tree order, kept for the band the cell last drew
// at: a moving camera changes the band of a few cells a frame, not of all.
const cells = new WeakMap<TreeCell, { key: string; groups: Map<Vertices, number[]> }>();
function cellGroups(source: TreeSource, cell: TreeCell, band: number, day: number): Map<Vertices, number[]> {
  const key = band + "|" + day + "|" + treeAssetVersion();
  let held = cells.get(cell);
  if (held?.key !== key) {
    const groups = new Map<Vertices, number[]>();
    for (const tree of cell.trees) {
      const model = source.model(tree, band, day), list = groups.get(model);
      if (list) list.push(tree);
      else groups.set(model, [tree]);
    }
    cells.set(cell, held = { key, groups });
  }
  return held.groups;
}
