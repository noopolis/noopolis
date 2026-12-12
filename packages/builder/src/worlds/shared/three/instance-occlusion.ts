import type { InstancedBufferGeometry } from "three";
import type { BodyInstance, Vertices } from "./scene-frame.ts";
import { TREE_CARD, type TreeGroup } from "./tree-field.ts";
import type { Occlusion } from "./occlusion.ts";

interface Extent { card: boolean; radius: number; width: number; low: number; high: number }
const extents = new WeakMap<Vertices, Extent>();
function extent(model: Vertices): Extent {
  const known = extents.get(model);
  if (known) return known;
  let width = 0, low = Infinity, high = -Infinity, radius = 0;
  for (let i = 0; i < model.length; i += 6) {
    const x = model[i]!, y = model[i+1]!, z = model[i+2]!;
    const r = x*x + z*z;
    width = Math.max(width, r);
    radius = Math.max(radius, r + y*y);
    low = Math.min(low, y);
    high = Math.max(high, y);
  }
  const value = { card: model === TREE_CARD, width: Math.sqrt(width), low, high, radius: Math.sqrt(radius) };
  extents.set(model, value);
  return value;
}

// Bound treePoint in shader-chunks.ts, including both extremes of wind,
// the fork stretch, crown widening and lean. Props use the same shader.
function treeHidden(test: Occlusion, size: Extent, data: Float32Array, i: number): boolean {
  const fork = data[i+13]!, stretch = data[i+12]!, split = fork * stretch;
  if (split < 0 || split > 1 || stretch < 0) return false;
  const remap = (y: number): number => y < fork ? y * stretch : split + (y-fork)*(1-split)/Math.max(1-fork,.001);
  const a = remap(size.low), b = remap(size.high), h = Math.max(Math.abs(a), Math.abs(b));
  const scale = data[i+3]!;
  let width = size.width * Math.abs(data[i+11]!) * Math.max(1, Math.abs(data[i+24]!));
  let low = a, high = b;
  if (size.card) {
    // The card turns and tilts about the crown. Enclose both the upright
    // silhouette and the overhead square at its widest diagonal.
    const half = .53 * Math.abs(data[i+6]! * data[i+24]!), center = remap(.65);
    width = Math.SQRT2 * half;
    low = Math.min(low, center - half);
    high = Math.max(high, center + half);
  }
  const lean = Math.abs(data[i+14]!) + Math.abs(data[i+15]!);
  const radius = Math.abs(scale) * (width + lean*h + .013*h*h);
  return test.box(data[i]!, data[i+1]! + scale*(low+high)/2, data[i+2]!, radius, Math.abs(scale*(high-low))/2, radius);
}

function bodyHidden(test: Occlusion, size: Extent, item: BodyInstance): boolean {
  const { at, deformation, pose, bones, frame } = item;
  let r = size.radius;
  if ((deformation?.[2] ?? 0) > 3.5) {
    // The vehicle rotates about a raised pivot, with up to .1 of pedal travel.
    r += 2 * Math.abs(item.gait?.[1] ?? 0) + .11;
  } else if (pose && bones) {
    // Rigid bone matrices followed by a convex blend. Cushion contact has
    // extra clamps outside the skeleton, so leave those poses alone.
    if (pose[0]! > 0) return false;
    let shift = 0;
    for (let i = 12; i < pose.length; i += 12)
      shift = Math.max(shift, pose[i+3]!**2 + pose[i+7]!**2 + pose[i+11]!**2);
    r += Math.sqrt(shift);
  } else {
    // Gaits and idle gestures are authored in a unit body frame. Include
    // reach on either side of the joint, including a raised arm or tail.
    if (Math.abs(item.step) > 3 || Math.abs(item.gait?.[1] ?? 0) > 1) return false;
    const unit = Math.abs(frame?.[0] || 1);
    r += (deformation && deformation[0]! < -.5 ? 2 * unit : 0) + .8 + Math.abs(frame?.[3] ?? 0);
    if (deformation && deformation[0]! >= -.5) r += Math.abs(deformation[0]!) + Math.abs(deformation[1]!) + (deformation[2]! < 0 ? 1.3 : 0);
  }
  r *= Math.abs(item.scale);
  return test.box(at[0]!, at[1]!, at[2]!, r, r, r);
}

// The shadow pass needs every caster, including ones behind the viewer.
// Pack visible instances first (in original order), draw all for the sun,
// then shorten the very same GPU stream for the camera.
export class InstanceOcclusion {
  private readonly counts = new Map<InstancedBufferGeometry, number>();
  active: Occlusion | null = null;

  trees(group: TreeGroup, data: Float32Array, stride: number): [TreeGroup, number] {
    if (!this.active) return [group, group.trees.length];
    const { model, trees } = group, size = extent(model);
    let visible = 0, tail = trees.length, order: Int32Array | undefined, coverage: Uint8Array | undefined;
    for (let i = 0; i < trees.length; i++) {
      const tree = trees[i]!;
      const hidden = treeHidden(this.active, size, data, tree * stride);
      if (hidden && !order) {
        order = trees.slice();
        coverage = group.coverage?.slice();
      }
      const to = hidden ? --tail : visible++;
      if (order) order[to] = tree;
      if (coverage) coverage[to] = group.coverage![i]!;
    }
    return [order ? { model, trees: order, ...(coverage && { coverage }) } : group, visible];
  }

  bodies(items: BodyInstance[]): number {
    if (!this.active) return items.length;
    const size = extent(items[0]!.shape);
    let visible = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      if (bodyHidden(this.active, size, item)) continue;
      items[i] = items[visible]!;
      items[visible++] = item;
    }
    return visible;
  }

  record(geometry: InstancedBufferGeometry, total: number, visible: number): void {
    geometry.instanceCount = total;
    if (visible < total) this.counts.set(geometry, visible);
  }

  visible(geometry: InstancedBufferGeometry): boolean {
    return this.counts.get(geometry) !== 0;
  }

  afterShadows(): void {
    for (const [geometry, count] of this.counts) geometry.instanceCount = count;
    this.counts.clear();
  }
}
