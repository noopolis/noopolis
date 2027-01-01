import { InterleavedBufferAttribute, Vector4, BufferAttribute, type BufferGeometry, InstancedBufferGeometry, type Material,
  type RawShaderMaterial } from "three";
import { Atlas, bakeMaterial, type Baker } from "./impostor-atlas.ts";
import { boundsOf, LANDMARK_DIAMETER, MAX_DIAMETER, meshShare, viewMeshShare, type Bounds } from "./impostor-view.ts";
import { instanceStream } from "./tree-draws.ts";
import { trafficInstanceFloats as stride } from "./shader-chunks.ts";
import type { SceneFrame, Span } from "./scene-frame.ts";
import type { MapTile } from "./map-tile.ts";
import type { VertexRanges } from "./vertex-ranges.ts";
import type { SceneMaterials } from "./scene-material.ts";

const quad = new Float32Array([[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].flatMap(p => [...p, 0, 0, 0, 0]));
const still = new Float32Array(stride);
still[3] = still[4] = still[24] = 1;
type Frame = Pick<SceneFrame, "view" | "ratio" | "backdrop">;
type Emit = (geometry: BufferGeometry, material: Material) => void;
type Stream = ReturnType<typeof instanceStream>;
interface SharedCard { card: InstancedBufferGeometry; used: number; scale: number; version: number }
// `scale` is what its rows were written for: of the view, or for a landmark its share.
interface Batch { near?: Stream; far: Stream; used: number; scale?: number; version?: number; viewShare?: number }
const atlasLimit = 12;
const bounds = new WeakMap<Float32Array, Bounds>();
function sphere(model: Float32Array): Bounds {
  let b = bounds.get(model);
  if (!b) bounds.set(model, b = boundsOf(model));
  return b;
}

function reserve(old: Stream | undefined, model: Float32Array, count: number): Stream {
  if (old && old.capacity >= count) return old;
  old?.geometry.dispose();
  return instanceStream(model, 2 ** Math.ceil(Math.log2(count)), true);
}

function append(batch: Stream, data: Float32Array, i: number, share: number): void {
  const dst = batch.stream.array;
  let j = batch.geometry.instanceCount++ * (stride + 1);
  for (let k = 0; k < stride; k++) dst[j++] = data[i + k]!;
  dst[j] = share;
}

function send(batch: Stream, material: Material, emit: Emit): void {
  if (!batch.geometry.instanceCount) return;
  const s = batch.stream;
  s.clearUpdateRanges();
  s.addUpdateRange(0, batch.geometry.instanceCount * s.stride);
  s.needsUpdate = true;
  emit(batch.geometry, material);
}

// A whole group below the fade uses the shadow caster's existing instance
// buffer. Only position and coverage belong to the card. Detach the borrowed
// attributes before disposal so three.js leaves the caster's buffers intact.
function sharedCard(source: InstancedBufferGeometry): InstancedBufferGeometry {
  const card = new InstancedBufferGeometry();
  card.setAttribute("position", new BufferAttribute(quad.filter((_, i) => i % 6 < 3), 3));
  card.setAttribute("particleAlpha", new BufferAttribute(new Float32Array(6).fill(-1), 1));
  for (const [name, attr] of Object.entries(source.attributes)) if (name.startsWith("item")) card.setAttribute(name, attr);
  return card;
}

function releaseCard(card: InstancedBufferGeometry): void {
  for (const name of Object.keys(card.attributes)) if (name.startsWith("item")) card.deleteAttribute(name);
  card.dispose();
}

// An upper bound for a group of planted trees or street fixtures. Stop at
// the first tree that might still need mesh pixels. No transforms or copies.
function allFar(data: Float32Array, count: number, unitDiameter: number): boolean {
  const limit = MAX_DIAMETER * (2 / 3) / unitDiameter;
  for (let i = 0; i < count * stride; i += stride) {
    const stretch = Math.max(1, data[i + 11]! * Math.max(1, data[i + 24]!)) + Math.abs(data[i + 14]!) + Math.abs(data[i + 15]!);
    if (data[i + 10] !== 8 || data[i + 3]! * stretch >= limit) return false;
  }
  return true;
}

// Retain the source geometry for shadows. Only replace the visible pass, so a
// camera turn cannot move a shadow. Limit resident colour, normal and depth
// targets to 12 repeated shapes (about 60 MiB) and bake just one per frame.
export class FarField {
  private readonly cards = new Map<BufferGeometry, SharedCard>();
  private readonly atlases = new Map<Float32Array, Atlas>();
  private readonly batches = new Map<BufferGeometry | Float32Array, Batch>();
  private readonly eye = new Vector4();
  private readonly bake = bakeMaterial();
  private readonly renderer: Baker;
  private readonly materials: SceneMaterials;
  private frame!: Frame;
  private tick = 0;
  private baked = false;
  private viewShare = 1;
  private idle = 0;

  get active(): boolean { return this.viewShare < 1; }

  constructor(renderer: Baker, materials: SceneMaterials) {
    this.renderer = renderer;
    this.materials = materials;
  }

  begin(frame: Frame): void {
    this.frame = frame;
    this.viewShare = frame.backdrop ? viewMeshShare(frame.view.scale, frame.view.front[1]) : 1;
    if (!this.active) {
      // Retire cold buffers once, without walking them on every close frame.
      if (this.idle < 60 && ++this.idle === 60) this.release();
      return;
    }
    this.idle = 0;
    this.tick++;
    this.baked = false;
    const { front, perspective } = frame.view, v = perspective?.eye ?? front;
    this.eye.set(v[0]!, v[1]!, v[2]!, perspective ? 1 : 0);
    for (const [model, atlas] of this.atlases) if (atlas.used < this.tick - 60) {
      atlas.dispose();
      this.atlases.delete(model);
    }
    for (const [key, shared] of this.cards) if (shared.used < this.tick - 60) {
      releaseCard(shared.card);
      this.cards.delete(key);
    }
    for (const [key, batch] of this.batches) if (batch.used < this.tick - 60) {
      batch.near?.geometry.dispose();
      batch.far.geometry.dispose();
      this.batches.delete(key);
    }
  }

  private atlas(model: Float32Array, landmark: boolean, index: BufferAttribute | null = null): Atlas | undefined {
    let a = this.atlases.get(model);
    if (!a) {
      if (this.baked || this.atlases.size >= atlasLimit) return;
      this.baked = true;
      a = new Atlas(sphere(model), landmark, this.materials.model(true, "solid"), this.eye);
      this.atlases.set(model, a);
    }
    a.update(this.renderer, model, this.bake, index, landmark ? this.eye : undefined);
    a.used = this.tick;
    return a;
  }

  private batch(key: BufferGeometry | Float32Array, count: number): Batch {
    let batch = this.batches.get(key);
    if (!batch) this.batches.set(key, batch = { used: this.tick, far: reserve(undefined, quad, count) });
    else batch.far = reserve(batch.far, quad, count);
    batch.used = this.tick;
    batch.far.geometry.instanceCount = 0;
    return batch;
  }

  // Include the nearest point of the sphere and perspective magnification at the edge of the view.
  private diameter(x: number, y: number, z: number, radius: number): number {
    const { view, ratio } = this.frame;
    if (!view.perspective) return view.front[1] < 0 ? Infinity : 2 * radius * ratio * view.scale;
    const { focal, eye } = view.perspective, f = view.front;
    const dx = eye[0]! - x, dy = eye[1]! - y, dz = eye[2]! - z;
    const depth = dx * f[0] + dy * f[1] + dz * f[2];
    if (depth <= radius || dy < 0) return Infinity;
    return 2 * ratio * radius * focal * Math.hypot(dx, dy, dz) / (depth * (depth - radius));
  }

  draw(part: BufferGeometry, material: RawShaderMaterial, emit: Emit): void {
    if (!this.active) return emit(part, material);
    const position = part.getAttribute("position"), instance = part.getAttribute("itemAtScale");
    const mesh = part as InstancedBufferGeometry;
    if (!(position instanceof InterleavedBufferAttribute) || !(instance instanceof InterleavedBufferAttribute)
      || part.hasAttribute("bones") || part.hasAttribute("surface") || part.hasAttribute("normal") || part.userData["cabin"])
      return emit(part, material);
    const model = position.data.array, data = instance.data.array;
    if (!(model instanceof Float32Array) || !(data instanceof Float32Array) || (part.index?.count ?? model.length / 6) > 1800 * 3) return emit(part, material);
    // The far tree model is already two crossed cards (six or eight faces).
    // Splitting it duplicates the visible trees during a fade and takes atlas
    // slots from much larger shapes. Keep its original shadow stream for both passes.
    if (data[10] === 8 && model.length <= 8 * 18) return emit(part, material);
    if ((this.baked || this.atlases.size >= atlasLimit) && !this.atlases.has(model)) return emit(part, material);
    const b = sphere(model), count = mesh.instanceCount;
    if (!b.radius || !count) return emit(part, material);
    // A turn or pan of a parallel camera changes the sampled directions on
    // the GPU, but neither the partition nor the dither weights. The stream
    // version changes when a group gains or loses trees, or the season turns.
    const { view, ratio } = this.frame;
    const scale = view.perspective ? NaN : view.scale * ratio, unitDiameter = 2 * b.radius * scale;
    const cached = this.batches.get(part);
    if (cached?.scale === scale && cached.viewShare === this.viewShare && cached.version === instance.data.version && cached.near) {
      const known = this.atlases.get(model);
      if (known) {
        known.used = cached.used = this.tick;
        if (cached.near.geometry.instanceCount) emit(cached.near.geometry, this.materials.split(material));
        emit(cached.far.geometry, known.pass(material));
        return;
      }
    }
    if (!this.viewShare && scale > 0 && data[10] === 8) {
      let held = this.cards.get(part);
      const version = instance.data.version;
      // The same group stays fully distant for this scale and any smaller one.
      if ((held && held.version === version && held.scale >= scale) || allFar(data, count, unitDiameter)) {
        const atlas = this.atlas(model, false, part.index);
        if (!atlas) return emit(part, material);
        if (!held) this.cards.set(part, held = { card: sharedCard(mesh), used: this.tick, version, scale });
        held.used = this.tick;
        held.scale = held.version === version ? Math.max(scale, held.scale) : scale;
        held.version = version;
        held.card.instanceCount = count;
        return emit(held.card, atlas.pass(material));
      }
    }
    let far: Stream | undefined, near: Stream | undefined, atlas: Atlas | undefined;
    for (let j = 0; j < count; j++) {
      const i = j * stride, s = data[i + 3]!, c = data[i + 4]!, t = data[i + 5]!, room = data[i + 10]!;
      const x = data[i + 14]!, z = data[i + 15]!;
      const stretch = room === 8 ? Math.max(1, data[i + 11]! * Math.max(1, data[i + 24]!)) + Math.sqrt(x * x + z * z) : 1;
      const diameter = scale > 0 ? unitDiameter * s * stretch : this.diameter(data[i]! + s * (c * b.x - t * b.z), data[i + 1]! + s * b.y,
        data[i + 2]! + s * (t * b.x + c * b.z), b.radius * s * stretch);
      const share = (room === 0 || room === 8) && data[i + 13]! <= 4 ? Math.max(this.viewShare, meshShare(diameter)) : 1;
      if (share < 1 && !atlas) {
        atlas = this.atlas(model, false, part.index);
        if (!atlas) return emit(part, material);
        const batch = this.batch(part, count);
        batch.scale = scale;
        batch.viewShare = this.viewShare;
        batch.version = instance.data.version;
        far = batch.far;
        near = batch.near = reserve(batch.near, model, count);
        if (part.index && !near.geometry.index) near.geometry.setIndex(part.index.clone());
        near.geometry.instanceCount = 0;
        for (let k = 0; k < i; k += stride) append(near, data, k, 1);
      }
      if (share > 0 && near) append(near, data, i, share);
      if (share < 1 && far) append(far, data, i, share - 1);
    }
    if (!atlas || !near || !far) return emit(part, material);
    if (near.geometry.instanceCount) send(near, this.materials.split(material), emit);
    send(far, atlas.pass(material), emit);
  }

  landmarks(tile: MapTile, ranges: VertexRanges, emit: Emit): Span[] {
    const holes: Span[] = [];
    if (!this.active) return holes;
    for (const { start, model } of tile.landmarks) {
      const b = sphere(model), diameter = this.diameter(b.x, b.y, b.z, b.radius);
      const share = Math.round(Math.max(this.viewShare, meshShare(diameter, LANDMARK_DIAMETER)) * 16) / 16;
      if (share >= 1 || !b.radius) continue;
      const atlas = this.atlas(model, true);
      if (!atlas) continue;
      const n = model.length / 6, known = this.batches.get(model);
      if (known?.scale === share) { known.used = this.tick; emit(known.far.geometry, atlas.material); } else {
        const batch = this.batch(model, 1);
        batch.scale = share;
        append(batch.far, still, 0, share - 1);
        send(batch.far, atlas.material, emit);
      }
      if (share > 0) emit(ranges.range(start, n), this.materials.faded(this.materials.model(false, "solid"), share));
      holes.push([start, start + n]);
    }
    return holes;
  }

  private release(): void {
    for (const { card } of this.cards.values()) releaseCard(card);
    this.cards.clear();
    for (const atlas of this.atlases.values()) atlas.dispose();
    for (const batch of this.batches.values()) {
      batch.near?.geometry.dispose();
      batch.far.geometry.dispose();
    }
    this.atlases.clear();
    this.batches.clear();
  }

  dispose(): void {
    this.release();
    this.bake.dispose();
  }
}
