// The map's trees share a camera-facing card. Only the closest visible trees need a GLB.
// The same 4x4 coverage mask fades the two levels in opposite directions, including at the mesh cap.
import { screenToPlane, type AxisView } from "../layout/index.ts";
import { treeAssetVersion } from "./tree-assets.ts";
import { eyeScale, eyeTileDistance, type TileBox } from "./map-tiles-view.ts";

type Vertices = Float32Array;

export interface TreeCell {
  readonly box: TileBox;
  readonly floor: number;
  readonly ceiling: number;
  readonly trees: readonly number[];
}

export const TREE_NEAR = 0, TREE_FAR = 1, TREE_LIMIT = 128;
// Canvas pixels per world unit. Start loading a little ahead of the transition.
const CROWD_START = 100, LOAD_SCALE = 6, FADE_START = 7, FADE_END = 12, FAR_SCALE = .55;
export const TREE_CARD = new Float32Array([-.5, 0, 0, 0, 0, -1, .5, 0, 0, 0, 0, -1, .5, 1, 0, 0, 0, -1,
  -.5, 0, 0, 0, 0, -1, .5, 1, 0, 0, 0, -1, -.5, 1, 0, 0, 0, -1]);

export interface TreeSource {
  readonly cells: readonly TreeCell[];
  readonly count: number;
  model(tree: number, lod: number, day: number): Vertices;
  // x, y, z and height lead each instance, in tree order.
  instances(day: number): Float32Array;
  readonly stride: number;
}

export interface TreeGroup {
  readonly model: Vertices;
  readonly trees: Int32Array;
  readonly coverage?: Uint8Array;
}

export interface TreeFrame {
  readonly source: TreeSource;
  readonly day: number;
  readonly instances: Float32Array;
  readonly groups: readonly TreeGroup[];
  readonly fading: boolean;
}

/** A cell outside the canvas or too far to see has no band. */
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
  return scale >= LOAD_SCALE ? TREE_NEAR : scale >= FAR_SCALE ? TREE_FAR : -1;
}

interface Candidate { tree: number; distance: number; scale: number }

// A parallel projection has no eye. Rank from the centre of its footprint at crown height.
function nearest(source: TreeSource, data: Float32Array, bands: number[], view: AxisView, hidden: ReadonlySet<number>): Candidate[] {
  const { perspective, right, down, front } = view;
  const [ex = 0, ey = 0, ez = 0] = perspective?.eye ?? screenToPlane(view, view.w / 2, view.h / 2, 3);
  const candidates: Candidate[] = [];
  for (let c = 0; c < bands.length; c++) {
    if (bands[c] !== TREE_NEAR) continue;
    for (const tree of source.cells[c]!.trees) {
      if (hidden.has(tree)) continue;
      const i = tree * source.stride, height = data[i + 3]!;
      const x = data[i]! - ex, y = data[i + 1]! + height * .5 - ey, z = data[i + 2]! - ez;
      const depth = -(x * front[0] + y * front[1] + z * front[2]);
      if (perspective && (depth < -height || depth > perspective.far + height)) continue;
      const span = perspective ? (depth + height) / perspective.focal : 1 / view.scale;
      if (Math.abs(x * right[0] + y * right[1] + z * right[2]) > view.w * span * .5 + height ||
          Math.abs(x * down[0] + y * down[1] + z * down[2]) > view.h * span * .5 + height) continue;
      const distance = Math.sqrt(x * x + y * y + z * z);
      const scale = perspective ? eyeScale(view, distance) : view.scale;
      if (scale >= LOAD_SCALE) candidates.push({ tree, distance, scale });
    }
  }
  return candidates;
}

const keys = new WeakMap<TreeFrame, string>(), looks = new WeakMap<TreeFrame, string>();
const firstSeen = new WeakMap<Vertices, number>();

export function pickTrees(source: TreeSource, view: AxisView, hidden: ReadonlySet<number>, day: number, last: TreeFrame | null, now = performance.now()): TreeFrame {
  const p = view.perspective, hide = [...hidden].sort((a, b) => a - b).join(",");
  const state = "|" + day + "|" + hide + "|" + treeAssetVersion();
  const look = [...view.right, ...view.down, ...view.front, view.scale, view.ox, view.oy, view.w, view.h, ...p ? [...p.eye, p.focal] : []].join(",") + state;
  if (last && last.source === source && !last.fading && looks.get(last) === look) return last;
  const bands = source.cells.map(cell => cellBand(view, cell)), instances = source.instances(day);
  const close = nearest(source, instances, bands, view, hidden);
  // Ease the outer ring back in as a crowded view empties. Dropping the 129th tree
  // must not switch every tree at the edge from card to full mesh in the same frame.
  const crowd = Math.min(1, Math.max(0, (close.length - CROWD_START) / (TREE_LIMIT - CROWD_START)));
  let radius = Infinity;
  if (crowd) {
    close.sort((a, b) => a.distance - b.distance);
    radius = Math.max(.001, (close[TREE_LIMIT] ?? close.at(-1)!).distance);
    close.length = Math.min(close.length, TREE_LIMIT);
    // Keep the frame key independent of distance order when the same trees stay in view.
    close.sort((a, b) => a.tree - b.tree);
  }
  const selected = new Map<number, { model: Vertices; share: number }>();
  let fading = false, key = bands.join("") + state;
  for (const { tree, scale, distance } of close) {
    const model = source.model(tree, TREE_NEAR, day);
    if (model === TREE_CARD) continue;
    if (!firstSeen.has(model)) firstSeen.set(model, now);
    const age = (now - firstSeen.get(model)!) / 220;
    const edge = Math.max(0, 4 * distance / radius - 3);
    const target = Math.min((scale - FADE_START) / (FADE_END - FADE_START), 1 - crowd * edge);
    if (target > 0 && age < 1) fading = true;
    const share = Math.round(16 * Math.max(0, target) * Math.min(1, age));
    if (share > 0) {
      selected.set(tree, { model, share });
      key += "|" + tree + ":" + share;
    }
  }
  if (last && last.source === source && last.fading === fading && keys.get(last) === key) {
    looks.set(last, look);
    return last;
  }
  const byModel = new Map<Vertices, { trees: number[]; shares: number[] }>();
  const add = (model: Vertices, tree: number, share: number): void => {
    let group = byModel.get(model);
    if (!group) byModel.set(model, group = { trees: [], shares: [] });
    group.trees.push(tree);
    group.shares.push(share);
  };
  source.cells.forEach((cell, c) => {
    if (bands[c]! < 0) return;
    for (const tree of cell.trees) {
      if (hidden.has(tree)) continue;
      const near = selected.get(tree);
      if (near) add(near.model, tree, near.share);
      if (near?.share !== 16) add(TREE_CARD, tree, near?.share ?? 0);
    }
  });
  const groups = [...byModel].map(([model, group]) => ({ model, trees: Int32Array.from(group.trees), coverage: Uint8Array.from(group.shares) }));
  const frame: TreeFrame = { source, day, instances, groups, fading };
  keys.set(frame, key);
  looks.set(frame, look);
  return frame;
}
