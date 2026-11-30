// Weather in the building view: wet ground, lamps, clouds and rain streams. Solid particles draw first
// with depth, then blended ground and lamp films, then cloud and rain particles back to front in the
// batches the frame sorted, without writing depth.
import type { BufferGeometry, Material } from "three";
import type { AirSlot, Atmosphere } from "./building-frame.ts";
import type { SceneMaterials } from "./scene-material.ts";
import { VertexRanges } from "./vertex-ranges.ts";

const layout = [["position", 3], ["color", 3], ["particleAlpha", 1]] as const;
export type Emit = (geometry: BufferGeometry, material: Material, lines: boolean) => void;
interface Stream { ranges: VertexRanges; version: number; order: unknown; indices: Uint32Array }

export class AtmosphereDraws {
  private readonly streams = new Map<AirSlot, Stream>();

  emit({ slots, batches }: Atmosphere, materials: SceneMaterials, emit: Emit): void {
    if (!slots.some((slot) => slot.solid || slot.transparent)) return;
    // Uploads and index rewrites may replace buffers, so they all happen before the first range is handed out.
    for (const slot of new Set(batches.map((batch) => batch.slot))) this.order(slot, batches);
    for (const slot of slots) this.stream(slot)?.ranges.begin();
    for (const slot of slots) {
      const stream = slot.solid && this.stream(slot);
      if (stream) emit(stream.ranges.range(0, slot.count), materials.weather(1, !!slot.closed), slot.step === 2);
    }
    for (const slot of slots) {
      const stream = !slot.air && slot.transparent && this.stream(slot);
      if (stream) emit(stream.ranges.range(0, slot.count), materials.weather(2), false);
    }
    for (const { slot, index, count } of batches) {
      const stream = this.stream(slot);
      if (stream) emit(stream.ranges.range(index, count, true), materials.weather(2), slot.step === 2);
    }
  }

  dispose(): void {
    for (const { ranges } of this.streams.values()) ranges.release();
    this.streams.clear();
  }

  private stream(slot: AirSlot): Stream | null {
    if (!slot.data || !slot.count) return null;
    let stream = this.streams.get(slot);
    if (!stream) this.streams.set(slot, (stream = { ranges: new VertexRanges(layout), version: -1, order: null, indices: new Uint32Array(0) }));
    if (stream.version !== slot.version) {
      stream.ranges.load(slot.data, true, slot.count * 7);
      stream.version = slot.version;
    }
    return stream;
  }

  // The frame's back-to-front order as absolute vertex indices, written once per sort.
  private order(slot: AirSlot, batches: Atmosphere["batches"]): void {
    const stream = this.stream(slot);
    if (!stream || stream.order === batches) return;
    stream.order = batches;
    let used = 0;
    for (const batch of batches) if (batch.slot === slot) used = Math.max(used, batch.index + batch.count);
    const grow = stream.indices.length < used;
    if (grow) stream.indices = new Uint32Array(2 ** Math.ceil(Math.log2(used)));
    for (const { slot: owner, base, index, count } of batches)
      if (owner === slot) for (let i = index; i < index + count; i++) stream.indices[i] = (slot.indices[i] ?? 0) + base;
    stream.ranges.loadIndex(stream.indices, !grow);
  }
}
