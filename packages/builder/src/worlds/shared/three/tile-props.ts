import type { AxisView } from "../layout/index.ts";
import type { TileDraw, Vertices } from "./scene-frame.ts";
import { trafficInstanceFloats } from "./shader-chunks.ts";
import { TreeDraws, type InstanceFrame } from "./tree-draws.ts";

const NEAR_SCALE = 28;
const MID_SCALE = 11;
// When a metre spans less than four pixels, paving and the existing sidewalk
// already convey the full street. Drop even the cheap masonry silhouettes.
const MASONRY_SCALE = 9.6;
const source = { stride: trafficInstanceFloats };

// Each tile's props as instance floats, worked out once: the set of tiles in view changes as the camera moves, the
// props on a tile never do.
const transformsOf = new WeakMap<TileDraw["tile"], Float32Array>();
function tileTransforms(tile: TileDraw["tile"]): Float32Array {
  let instances = transformsOf.get(tile);
  if (instances) return instances;
  instances = new Float32Array(tile.props.length * trafficInstanceFloats);
  tile.props.forEach((prop, index) => {
    const offset = index * trafficInstanceFloats;
    instances!.set(prop.at, offset);
    instances![offset + 3] = prop.scale;
    instances![offset + 4] = Math.cos(prop.yaw);
    instances![offset + 5] = Math.sin(prop.yaw);
    if (prop.masonry) {
      const { length, riseX, riseZ } = prop.masonry;
      instances!.set([16, length, riseX, riseZ, prop.masonry.heightScale ?? 1], offset + 10);
      return;
    }
    if (prop.bob) {
      // Floating boat/houseboat: itemRoom 32 applies gentle water bobbing and independent length/width fit.
      instances![offset + 10] = 32;
      instances![offset + 11] = prop.lengthScale ?? 1;
      instances![offset + 12] = 1;
      instances![offset + 13] = prop.widthScale ?? 1;
      return;
    }
    if (prop.rigid) {
      // Rigid street prop/vehicle: itemRoom 24 scales cleanly without tree wind sway; itemGait.x carries lean roll.
      instances![offset + 10] = 24;
      instances![offset + 11] = prop.widthScale ?? 1;
      instances![offset + 12] = 1;
      instances![offset + 13] = 1;
      instances![offset + 14] = prop.roll ?? 0;
      return;
    }
    instances![offset + 10] = 8;
    instances![offset + 11] = prop.widthScale ?? 1;
    instances![offset + 12] = 1;
    // treePoint widens a crown by itemIdle.x from just over the ground (the fork at 0 above): 1 keeps a prop's own width.
    instances![offset + 24] = 1;
  });
  transformsOf.set(tile, instances);
  return instances;
}

export class TileProps extends TreeDraws {
  private prior: readonly TileDraw[] = [];
  private selected: (Vertices | null)[] = [];
  private batch: InstanceFrame | null = null;
  private eye = "";

  visible(tiles: readonly TileDraw[], view: AxisView, hidden?: ReadonlySet<number>) {
    const perspective = view.perspective, near = view.scale >= NEAR_SCALE, mid = view.scale >= MID_SCALE;
    const hideKey = hidden?.size ? "|" + [...hidden].join(",") : "";
    const eye = (perspective ? [...perspective.eye, perspective.focal].join(",") : String(near) + "/" + String(mid) + "/" + String(view.scale >= MASONRY_SCALE)) + hideKey;
    const same = tiles.length === this.prior.length && tiles.every(({ tile }, i) => tile === this.prior[i]!.tile);
    if (same && eye === this.eye) return this.draw(this.batch);
    this.eye = eye;
    this.prior = tiles;
    const instances = same ? this.batch?.instances : this.transforms(tiles);
    if (!instances?.length) {
      this.selected = [];
      this.batch = null;
      return this.draw(null);
    }
    const nearDist = perspective ? (perspective.focal / NEAR_SCALE) ** 2 : 0;
    const midDist = perspective ? (perspective.focal / MID_SCALE) ** 2 : 0;
    const limit = perspective ? (perspective.focal / MASONRY_SCALE) ** 2 : 0;
    let changed = !same, index = 0;
    for (const { tile } of tiles) for (const prop of tile.props) {
      if (prop.building !== undefined && hidden?.has(prop.building)) {
        if (this.selected[index] !== null) changed = true;
        this.selected[index++] = null;
        continue;
      }
      let close = near, middle = mid, distant = view.scale < MASONRY_SCALE;
      if (perspective) {
        const [x, y, z] = prop.at, origin = perspective.eye;
        const square = (x - origin[0]!) ** 2 + (y - origin[1]!) ** 2 + (z - origin[2]!) ** 2;
        close = square < nearDist;
        middle = square < midDist;
        distant = square > limit;
      }
      const model = close ? prop.near : middle && prop.mid ? prop.mid : distant && prop.masonry && !prop.masonry.keepFar ? null : prop.far;
      if (model !== this.selected[index]) changed = true;
      this.selected[index++] = model;
    }
    if (!changed) return this.draw(this.batch);
    this.selected.length = index;
    const groups = new Map<Vertices, number[]>();
    this.selected.forEach((model, i) => {
      if (!model) return;
      let group = groups.get(model);
      if (!group) groups.set(model, group = []);
      group.push(i);
    });
    this.batch = { instances, source, groups: [...groups].map(([model, ids]) => ({ model, trees: Int32Array.from(ids) })) };
    return this.draw(this.batch);
  }

  private transforms(tiles: readonly TileDraw[]): Float32Array {
    let count = 0;
    for (const { tile } of tiles) count += tile.props.length;
    const instances = new Float32Array(count * trafficInstanceFloats);
    let offset = 0;
    for (const { tile } of tiles) {
      const own = tileTransforms(tile);
      instances.set(own, offset);
      offset += own.length;
    }
    return instances;
  }

  override dispose(): void {
    this.prior = [];
    this.selected = [];
    this.batch = null;
    super.dispose();
  }
}
