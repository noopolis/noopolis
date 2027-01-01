import type { InstanceOcclusion } from "./instance-occlusion.ts";
// Instanced robot bodies and walkers. Every draw of a body shape in a frame gets its own geometry: the
// shape's vertices plus a stream of 28 floats per instance (place and size, heading and stride, paint,
// room light, breathing or idle signals, the look's gait, its palette and its model's idle frame), and the shape's smooth normals when it has them.
// Nothing is shared between geometries, so any of them can be disposed alone. A geometry no draw used is kept for
// `idleFrames` frames before it is disposed, so a body that turns away, or a face that changes expression, and comes
// back does not upload its shape again.
// A posed person (body-acting.ts) also brings its model's bones and its bone matrices: the matrices go in a row of one
// float texture the frame shares (`bodyPoses`), and the instance names its row (`itemPose`, row + 1, negative for cushion contact, 0 unposed).
import {
  BufferAttribute, ClampToEdgeWrapping, DataTexture, DynamicDrawUsage, FloatType, InstancedBufferAttribute, InstancedBufferGeometry,
  InstancedInterleavedBuffer, InterleavedBuffer, InterleavedBufferAttribute, NearestFilter, RGBAFormat,
} from "three";
import { poseFloats } from "../layout/index.ts";
import { trafficInstanceFloats } from "./shader-chunks.ts";
import { indexBody } from "./body-indices.ts";
import type { BodyInstance, Vertices } from "./scene-frame.ts";

interface Entry { geometry: InstancedBufferGeometry; stream: InstancedInterleavedBuffer; poses: InstancedBufferAttribute; capacity: number; smooth: boolean; used: number; usedAt: number }
const poseTexels = poseFloats / 4, IDLE_MS = 12_000;
export const idleFrames = 240;

function poseTexture(data: Float32Array): DataTexture {
  const texture = new DataTexture(data, poseTexels, data.length / poseFloats, RGBAFormat, FloatType);
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
const still = [0, 0, 0] as const, robotWalk = [0, 0] as const, noPalette = [0, 0, 0, 0, 0, 0, 0, 0] as const, ownFrame = [1, 0, 0, 0] as const;

export class BodyDraws {
  private readonly entries = new Map<Vertices, Entry[]>();
  private readonly used = new Map<Vertices, number>();
  private rows = 0;
  private frame = 0;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly poseRows = new Map<Float32Array, number>();
  private poses = new Float32Array(poseFloats * 8);
  // The frame's bone matrices, shared by the scene and shadow materials.
  readonly uniforms = { bodyPoses: { value: poseTexture(this.poses) } };

  visibility?: InstanceOcclusion;

  begin(): void {
    this.frame++;
    this.used.clear();
    this.rows = 0;
    this.poseRows.clear();
  }

  // One geometry per shape, in the order shapes first appear, holding that shape's instances.
  draw(bodies: readonly BodyInstance[], cull = true): InstancedBufferGeometry[] {
    const visibility = cull ? this.visibility : undefined;
    const groups = new Map<Vertices, BodyInstance[]>();
    for (const body of bodies) {
      const group = groups.get(body.shape);
      if (group) group.push(body);
      else groups.set(body.shape, [body]);
    }
    return [...groups].map(([shape, items]) => {
      const visible = visibility?.bodies(items) ?? items.length;
      const geometry = this.fill(shape, items);
      visibility?.record(geometry, items.length, visible);
      return geometry;
    });
  }

  // Disposes the geometries no draw has used for `idleFrames` frames or 12 idle seconds (or at once on overview).
  end(immediate = false): void {
    let hasIdle = false;
    for (const [shape, list] of this.entries) {
      while (list.length && (immediate ? list[list.length - 1]!.used < this.frame : this.frame - list[list.length - 1]!.used > idleFrames)) list.pop()!.geometry.dispose();
      if (!list.length) this.entries.delete(shape);
      else if (list[list.length - 1]!.used < this.frame) hasIdle = true;
    }
    if (!hasIdle) { clearTimeout(this.idleTimer); this.idleTimer = undefined; }
    else this.idleTimer ??= setTimeout(() => this.sweepIdle(), IDLE_MS);
  }

  private sweepIdle(): void {
    this.idleTimer = undefined;
    const now = performance.now();
    let nextWait = Infinity;
    for (const [shape, list] of this.entries) {
      while (list.length && list[list.length - 1]!.used < this.frame) {
        const age = now - list[list.length - 1]!.usedAt;
        if (age < IDLE_MS - 50) { nextWait = Math.min(nextWait, IDLE_MS - age); break; }
        list.pop()!.geometry.dispose();
      }
      if (!list.length) this.entries.delete(shape);
    }
    if (Number.isFinite(nextWait)) this.idleTimer = setTimeout(() => this.sweepIdle(), Math.max(100, nextWait));
  }

  dispose(): void {
    clearTimeout(this.idleTimer); this.idleTimer = undefined;
    for (const list of this.entries.values()) for (const entry of list) entry.geometry.dispose();
    this.entries.clear();
    this.uniforms.bodyPoses.value.dispose();
  }

  // The texture row a pose goes in this frame, plus one; the texture grows by doubling.
  private posed(pose: Float32Array): number {
    const shared = this.poseRows.get(pose);
    if (shared) return shared;
    const row = this.rows++;
    const code = pose[0]! > 0 ? -(row + 1) : row + 1;
    this.poseRows.set(pose, code);
    if ((row + 1) * poseFloats > this.poses.length) {
      const grown = new Float32Array(this.poses.length * 2);
      grown.set(this.poses);
      this.poses = grown;
      this.uniforms.bodyPoses.value.dispose();
      this.uniforms.bodyPoses.value = poseTexture(grown);
    }
    this.poses.set(pose.subarray(0, poseFloats), row * poseFloats);
    this.uniforms.bodyPoses.value.needsUpdate = true;
    return code;
  }

  private fill(shape: Vertices, items: readonly BodyInstance[]): InstancedBufferGeometry {
    const list = this.entries.get(shape) ?? [];
    this.entries.set(shape, list);
    const slot = this.used.get(shape) ?? 0;
    this.used.set(shape, slot + 1);
    let entry = list[slot];
    if (!entry || entry.capacity < items.length) {
      entry?.geometry.dispose();
      const { normals, surface, triangleIndices } = items[0]!, bones = items.find(item => item.bones)?.bones;
      const shared = triangleIndices ? null : bones && normals ? indexBody(shape, normals, bones, surface)
        : items.length >= 6 && !normals && !bones && !surface ? indexBody(shape) : null;
      entry = create(shared?.vertices ?? shape, 2 ** Math.ceil(Math.log2(Math.max(4, items.length))),
        shared?.normals ?? normals, shared?.bones ?? bones, shared?.surface ?? surface);
      const indices = triangleIndices ?? shared?.indices;
      if (indices) entry.geometry.setIndex(new BufferAttribute(indices, 1));
      list[slot] = entry;
    }
    entry.used = this.frame;
    entry.usedAt = performance.now();
    const data = entry.stream.array, smooth = entry.smooth ? 2 : 0, rows = entry.poses.array;
    // A group shared with an outdoor pedestrian must still cast its shadow.
    entry.geometry.userData["cabin"] = !!items[0]?.cabin && items.every(item => item.cabin);
    let i = 0, posed = false;
    // Written float by float: a typed array's set() from a short plain array costs more than the copy itself.
    for (let n = 0; n < items.length; n++) {
      const item = items[n]!, row = item.pose && item.bones ? this.posed(item.pose) : 0;
      if (row || rows[n]) { rows[n] = row; posed = true; }
      const { at, turn, ink } = item, deformation = item.deformation ?? still, gait = item.gait ?? robotWalk;
      const palette = item.palette ?? noPalette, frame = item.frame ?? ownFrame;
      data[i] = at[0] ?? 0; data[i + 1] = at[1] ?? 0; data[i + 2] = at[2] ?? 0; data[i + 3] = item.scale;
      data[i + 4] = turn[0] ?? 1; data[i + 5] = turn[1] ?? 0; data[i + 6] = item.step;
      data[i + 7] = ink[0] ?? 0; data[i + 8] = ink[1] ?? 0; data[i + 9] = ink[2] ?? 0; data[i + 10] = (item.roomLight ?? 0) + smooth;
      data[i + 11] = deformation[0] ?? 0; data[i + 12] = deformation[1] ?? 0; data[i + 13] = deformation[2] ?? 0;
      data[i + 14] = gait[0]; data[i + 15] = gait[1];
      for (let k = 0; k < 8; k++) data[i + 16 + k] = palette[k] ?? 0;
      data[i + 24] = frame[0] ?? 1; data[i + 25] = frame[1] ?? 0; data[i + 26] = frame[2] ?? 0; data[i + 27] = frame[3] ?? 0;
      i += trafficInstanceFloats;
    }
    entry.stream.clearUpdateRanges();
    entry.stream.addUpdateRange(0, i);
    entry.stream.needsUpdate = true;
    if (posed) {
      entry.poses.clearUpdateRanges();
      entry.poses.addUpdateRange(0, items.length);
      entry.poses.needsUpdate = true;
    }
    entry.geometry.instanceCount = items.length;
    return entry.geometry;
  }
}

// A model with smooth normals (a close-up body) carries them as a third attribute and flags its instances to use them;
// a skinned one its bones.
function create(shape: Vertices, capacity: number, normals?: Float32Array, bones?: Float32Array, surface?: Float32Array): Entry {
  const geometry = new InstancedBufferGeometry(), vertices = new InterleavedBuffer(shape, 6);
  geometry.setAttribute("position", new InterleavedBufferAttribute(vertices, 3, 0));
  geometry.setAttribute("color", new InterleavedBufferAttribute(vertices, 3, 3));
  if (surface) geometry.setAttribute("surface", new BufferAttribute(surface, 4));
  const smooth = !!normals && normals.length * 2 === shape.length;
  if (smooth) geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  if (bones && bones.length * 3 === shape.length) geometry.setAttribute("bones", new BufferAttribute(bones, 2));
  const poses = new InstancedBufferAttribute(new Float32Array(capacity), 1);
  poses.setUsage(DynamicDrawUsage);
  geometry.setAttribute("itemPose", poses);
  const stream = new InstancedInterleavedBuffer(new Float32Array(capacity * trafficInstanceFloats), trafficInstanceFloats, 1);
  stream.setUsage(DynamicDrawUsage);
  for (const [name, size, offset] of [["itemAtScale", 4, 0], ["itemTurnStep", 3, 4], ["itemInk", 3, 7], ["itemRoom", 1, 10], ["itemDeformation", 3, 11], ["itemGait", 2, 14],
    ["itemPaletteA", 4, 16], ["itemPaletteB", 4, 20], ["itemIdle", 4, 24]] as const)
    geometry.setAttribute(name, new InterleavedBufferAttribute(stream, size, offset));
  return { geometry, stream, poses, capacity, smooth, used: 0, usedAt: 0 };
}
