// The map's trees share a camera-facing card. Only the closest visible trees need a GLB.
// The same 4x4 coverage mask fades the two levels in opposite directions, including at the mesh cap.
import { screenToPlane, type AxisView } from "../layout/index.ts";
import { renderLook } from "../../core/index.ts";
import { treeAssetVersion } from "./tree-assets.ts";
import { eyeScale, eyeTileDistance, parallelDistance, type TileBox } from "./map-tiles-view.ts";

type Vertices = Float32Array;

export interface TreeCell {
  readonly box: TileBox;
  readonly floor: number;
  readonly ceiling: number;
  readonly trees: readonly number[];
  /** What the cell holds has no card (a hedge, a bush): its own models stand at every distance. Pixels a unit must span
   *  for the near ones, and for any at all. */
  readonly own?: readonly [near: number, far: number];
  /** Plants under a higher crown: nobody sees them from high above. */
  readonly underCrowns?: boolean;
}

export const TREE_NEAR = 0, TREE_FAR = 1, TREE_LIMIT = 128;
// Canvas pixels per world unit: start loading a little ahead of the transition. And HIGH in units: 60 m. A parallel view stands as high
// as the lens of 14 degrees that takes its place (street-camera-modes.ts): SKY_REACH picture heights.
const CROWD_START = 100, FROM_ABOVE = .7, HIGH = 25, SKY_REACH = 4.07, LOAD_SCALE = 6, FADE_START = 7, FADE_END = 12, FAR_SCALE = .55;
export const TREE_CARD = new Float32Array([-.5, 0, 0, 0, 0, -1, .5, 0, 0, 0, 0, -1, .5, 1, 0, 0, 0, -1,
  -.5, 0, 0, 0, 0, -1, .5, 1, 0, 0, 0, -1, -.5, 1, 0, 0, 0, -1]);

export interface TreeSource {
  readonly cells: readonly TreeCell[];
  readonly count: number;
  model(tree: number, lod: number, day: number): Vertices;
  // x, y, z and height lead each instance, in tree order.
  instances(day: number): Float32Array;
  /** Changes whenever trees stand elsewhere than before. */
  places?(): unknown;
  /** More meshes than TREE_LIMIT where the view looks down on gardens: a card seen from above is a flat blot there. */
  readonly limitFromAbove?: number;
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
  const [near, far] = cell.own ?? [LOAD_SCALE, FAR_SCALE];
  if (cell.underCrowns && view.front[1] > FROM_ABOVE && (view.perspective ? view.perspective.eye[1]! - cell.floor : view.h * SKY_REACH / view.scale) > HIGH) return -1;
  if (view.perspective) {
    const distance = eyeTileDistance(view, cell.box, cell.floor, cell.ceiling);
    if (distance === undefined) return -1;
    scale = eyeScale(view, distance);
  } else {
    scale = view.scale;
    if (scale < far || parallelDistance(view, cell.box, cell.floor, cell.ceiling, false) === undefined) return -1;
  }
  return scale >= near ? TREE_NEAR : scale >= far ? TREE_FAR : -1;
}

interface Candidate { tree: number; distance: number; scale: number }

// A parallel projection has no eye. Rank from the centre of its footprint at crown height.
function nearest(source: TreeSource, data: Float32Array, bands: Int8Array, view: AxisView, hidden: ReadonlySet<number>): Candidate[] {
  const { perspective, right, down, front } = view;
  const [ex = 0, ey = 0, ez = 0] = perspective?.eye ?? screenToPlane(view, view.w / 2, view.h / 2, 3);
  const candidates: Candidate[] = [];
  for (let c = 0; c < bands.length; c++) {
    if (bands[c] !== TREE_NEAR || source.cells[c]!.own) continue;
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

const picks = new WeakMap<TreeFrame, { places: unknown; bands: Int8Array; state: string; look: string; selection: string }>();
const firstSeen = new WeakMap<Vertices, number>();

export function pickTrees(source: TreeSource, view: AxisView, hidden: ReadonlySet<number>, day: number, last: TreeFrame | null, now = performance.now()): TreeFrame {
  const p = view.perspective, hide = [...hidden].sort((a, b) => a - b).join(",");
  const state = "|" + day + "|" + hide + "|" + treeAssetVersion() + "|" + renderLook(), places = source.places?.();
  const look = [...view.right, ...view.down, ...view.front, view.scale, view.ox, view.oy, view.w, view.h,
    ...p ? [...p.eye, p.focal, p.near, p.far] : []].join(",") + state;
  const kept = last?.source === source ? picks.get(last) : undefined, prior = last && kept?.places === places && kept;
  if (prior && !last.fading && prior.look === look) return last;
  // Do not turn thousands of bands into a string on each pan. Compare
  // directly against the last pick and only copy if a cell changes.
  const length = !p && view.scale < FAR_SCALE ? 0 : source.cells.length;
  let bands = prior && prior.state === state && prior.bands.length === length ? prior.bands : new Int8Array(length);
  for (let i = 0; i < length; i++) {
    const band = cellBand(view, source.cells[i]!);
    if (bands[i] === band) continue;
    if (prior && bands === prior.bands) bands = bands.slice();
    bands[i] = band;
  }
  const instances = source.instances(day);
  const close = nearest(source, instances, bands, view, hidden);
  // Ease the outer ring back in as a crowded view empties. Dropping the 129th tree
  // must not switch every tree at the edge from card to full mesh in the same frame.
  const limit = view.front[1] > FROM_ABOVE ? source.limitFromAbove ?? TREE_LIMIT : TREE_LIMIT, start = limit - TREE_LIMIT + CROWD_START;
  const crowd = Math.min(1, Math.max(0, (close.length - start) / (limit - start)));
  let radius = Infinity;
  if (crowd) {
    close.sort((a, b) => a.distance - b.distance);
    radius = Math.max(.001, (close[limit] ?? close.at(-1)!).distance);
    close.length = Math.min(close.length, limit);
    // Keep the frame key independent of distance order when the same trees stay in view.
    close.sort((a, b) => a.tree - b.tree);
  }
  const selected = new Map<number, { model: Vertices; share: number }>();
  let fading = false, selection = "";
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
      selection += "|" + tree + ":" + share;
    }
  }
  if (prior && bands === prior.bands && prior.selection === selection && last.fading === fading) {
    prior.look = look;
    return last;
  }
  const byModel = new Map<Vertices, { trees: number[]; shares: number[] }>();
  const add = (model: Vertices, tree: number, share: number): void => {
    let group = byModel.get(model);
    if (!group) byModel.set(model, group = { trees: [], shares: [] });
    group.trees.push(tree);
    group.shares.push(share);
  };
  if (length) source.cells.forEach((cell, c) => {
    if (bands[c]! < 0) return;
    for (const tree of cell.trees) {
      if (hidden.has(tree)) continue;
      if (cell.own) { add(source.model(tree, bands[c]!, day), tree, 16); continue; }
      const near = selected.get(tree);
      if (near) add(near.model, tree, near.share);
      if (near?.share !== 16) add(TREE_CARD, tree, near?.share ?? 0);
    }
  });
  const groups = [...byModel].map(([model, group]) => ({ model, trees: Int32Array.from(group.trees), coverage: Uint8Array.from(group.shares) }));
  const frame: TreeFrame = { source, day, instances, groups, fading };
  picks.set(frame, { places, bands, state, look, selection });
  return frame;
}
