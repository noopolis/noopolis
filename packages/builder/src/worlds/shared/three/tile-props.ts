import type { InstancedBufferGeometry } from "three";
import type { AxisView } from "../layout/index.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";
import type { TileDraw, Vertices } from "./scene-frame.ts";
import { trafficInstanceFloats } from "./shader-chunks.ts";
import { phoneTier } from "./quality.ts";
import { TreeDraws, type InstanceFrame } from "./tree-draws.ts";

const NEAR_SCALE = 28;
const MID_SCALE = 11;
// When a metre spans less than four pixels, paving and the existing sidewalk
// already convey the full street. Drop even the cheap masonry silhouettes.
const MASONRY_SCALE = 9.6;
// Street furniture, bicycles (rigid) and boats (bob) are small and many: pixels a unit must span for their near and
// middle models and to be drawn at all. A houseboat is a house and keeps its shape much farther. A phone keeps the
// light ones up to a nearer point and leaves out boats of a few pixels.
const RIGID_SCALES = [210, 62, 9.6] as const, BOB_SCALES = [85, 27, 0] as const, PHONE_BOAT_SCALE = 10, HOUSEBOAT_SCALES = [34, 14, 0] as const, SEAT_SCALES = [62, 62, 24] as const, LOW_TIER = 2;
// Pixels a unit spans where a slim post takes its `distant` shape: about 80 m away.
const SLIM_SCALE = 24;
// They leave the picture by steps of a sixteenth turn, with room for a step and for shadows that fall into view.
const TURN_STEP = Math.PI / 8, BESIDE = 6;
// In the canal's mirror, in units from the eye: where a hull takes its far model, and where a small boat is left out.
const MIRROR_MID = 14, MIRROR_BOAT = 25;
/** When a frame shows its city: the day of the year and the minute after midnight. */
export interface Evening { readonly day?: number | undefined; readonly minute?: number | undefined }
// Tables come in on an evening from the first of November to the end of March. A new day begins at five, and a step is
// a quarter of an hour, so that the props are not looked through each minute.
const WINTER = [90, 305] as const, DAWN = 300, STEP = 15;
function lateMinute({ day, minute }: Evening): number | null {
  if (day === undefined || minute === undefined || day > WINTER[0] && day < WINTER[1]) return null;
  const now = Math.floor(minute / STEP) * STEP;
  return now < DAWN ? now + 1440 : now;
}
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
    if (prop.ink) {
      instances!.set(prop.ink, offset + 7);
      // One model of an awning is as wide as each shop.
      if (prop.rigid && prop.widthScale) instances!.set([24, prop.widthScale, 1, 1], offset + 10);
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
      // The quarter marks plants, which take the night light of the trees.
      instances![offset + 10] = prop.plant ? 24.25 : 24;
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
  private readonly mirrored = new TreeDraws();
  private mirrorOf: InstanceFrame | null = null;
  private mirrorAt = "";
  private mirrorBatch: InstanceFrame | null = null;

  visible(tiles: readonly TileDraw[], view: AxisView, hidden?: ReadonlySet<number>, cars?: { readonly drawn: ReadonlySet<StreetCarPlacement>; readonly change: number } | null, detailed = false, evening: Evening = {}) {
    const perspective = view.perspective, near = view.scale >= NEAR_SCALE, mid = view.scale >= MID_SCALE;
    const hideKey = (hidden?.size ? "|" + [...hidden].join(",") : "") + (cars?.change ? "c" + String(cars.change) : "");
    const late = detailed ? lateMinute(evening) : null;
    const [fx, fy, fz] = view.front, turn = perspective && Math.abs(fy) < 0.7 ? Math.round(Math.atan2(-fz, -fx) / TURN_STEP) : null;
    const low = phoneTier() ? LOW_TIER : 1;
    const eye = (detailed ? "detailed|" + (late === null ? "" : late + "|") : "") + (perspective ? [...perspective.eye, perspective.focal, turn, low].join(",") : String(near) + "/" + String(mid) + "/" + String(view.scale >= MASONRY_SCALE) + "/" + [...RIGID_SCALES, ...BOB_SCALES, ...HOUSEBOAT_SCALES].filter((s) => view.scale >= s * low).length) + hideKey;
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
    const wide = perspective ? Math.cos(Math.min(Math.PI, Math.atan(Math.hypot(view.w, view.h) / 2 / perspective.focal) + TURN_STEP / 2 + 0.1)) : -1;
    const ax = Math.cos((turn ?? 0) * TURN_STEP), az = Math.sin((turn ?? 0) * TURN_STEP);
    let changed = !same, index = 0;
    for (const { tile } of tiles) for (const prop of tile.props) {
      if (prop.look && (prop.look === "detailed") !== detailed || late !== null && prop.closes && late >= prop.closes || prop.building !== undefined && hidden?.has(prop.building) || prop.car && cars?.drawn.has(prop.car)) {
        if (this.selected[index] !== null) changed = true;
        this.selected[index++] = null;
        continue;
      }
      if (prop.rigid || prop.bob) {
        const [nearAt, midAt, last] = prop.lengthScale !== undefined ? HOUSEBOAT_SCALES : prop.bob ? BOB_SCALES : prop.closes !== undefined ? SEAT_SCALES : RIGID_SCALES;
        let scale = view.scale, beside = false;
        if (perspective) {
          const [ex = 0, ey = 0, ez = 0] = perspective.eye, x = prop.at[0] - ex, z = prop.at[2] - ez, flat = Math.hypot(x, z);
          scale = perspective.focal / Math.hypot(flat, prop.at[1] - ey);
          beside = turn !== null && flat > BESIDE && x * ax + z * az < flat * wide;
        }
        const model = beside || scale < (low > 1 && prop.bob && prop.lengthScale === undefined ? PHONE_BOAT_SCALE : last * low) ? null : scale >= nearAt * low ? prop.near : scale >= midAt * low && prop.mid ? prop.mid : scale < SLIM_SCALE * low && prop.distant ? prop.distant : prop.far;
        if (model !== this.selected[index]) changed = true;
        this.selected[index++] = model;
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

  /** What floats within `reach` of a place, for the mirror: also what a wall hides from the eye, in lighter models. */
  floating(x: number, z: number, reach: number): readonly InstancedBufferGeometry[] {
    const at = [Math.round(x / 2), Math.round(z / 2), reach].join();
    if (this.batch === this.mirrorOf && at === this.mirrorAt) return this.mirrored.draw(this.mirrorBatch);
    this.mirrorOf = this.batch;
    this.mirrorAt = at;
    const groups = new Map<Vertices, number[]>();
    let index = -1;
    for (const { tile } of this.prior) for (const prop of tile.props) {
      if (!this.selected[++index] || !prop.bob) continue;
      const away = Math.hypot(prop.at[0] - x, prop.at[2] - z);
      if (away > (prop.lengthScale === undefined ? MIRROR_BOAT : reach)) continue;
      const model = away < MIRROR_MID && prop.mid ? prop.mid : prop.far, group = groups.get(model);
      if (group) group.push(index); else groups.set(model, [index]);
    }
    this.mirrorBatch = this.batch && groups.size ? { instances: this.batch.instances, source, groups: [...groups].map(([model, ids]) => ({ model, trees: Int32Array.from(ids) })) } : null;
    return this.mirrored.draw(this.mirrorBatch);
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
    this.mirrored.dispose();
    this.mirrorOf = this.mirrorBatch = null;
    this.prior = [];
    this.selected = [];
    this.batch = null;
    super.dispose();
  }
}
