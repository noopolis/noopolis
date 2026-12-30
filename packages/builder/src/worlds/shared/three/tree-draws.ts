// Shared by trees and street props. Each model has its own instance stream in the body format.
// Reuse that stream while the selected instances, their data and their coverage stay unchanged.
import type { InstanceOcclusion } from "./instance-occlusion.ts";
import { DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBuffer, InterleavedBufferAttribute } from "three";
import { trafficInstanceFloats } from "./shader-chunks.ts";
import type { TreeGroup } from "./tree-field.ts";
import type { Vertices } from "./scene-frame.ts";

interface Entry { geometry: InstancedBufferGeometry; stream: InstancedInterleavedBuffer; capacity: number; trees: Int32Array; coverage: Uint8Array | undefined; instances: Float32Array | null }

const same = (a?: Int32Array | Uint8Array, b?: Int32Array | Uint8Array): boolean => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

const sameShadow = (a: InstanceFrame | null, b: InstanceFrame | null): boolean => {
  if (a === b) return true;
  if (!a || !b || a.instances !== b.instances || a.groups.length !== b.groups.length) return false;
  for (let i = 0; i < a.groups.length; i++) {
    const ga = a.groups[i]!, gb = b.groups[i]!;
    if (ga.model !== gb.model || !same(ga.trees, gb.trees)) return false;
  }
  return true;
};

export interface InstanceFrame {
  instances: Float32Array;
  groups: readonly TreeGroup[];
  source: { stride: number };
}

export class TreeDraws {
  private readonly entries = new Map<Vertices, Entry>();
  private frame: InstanceFrame | null = null;
  private drawn: InstancedBufferGeometry[] = [];
  // Counts the frames whose pick changed what is drawn, for the shadow pass's key.
  generation = 0;

  visibility?: InstanceOcclusion;
  private restricted = false;

  draw(frame: InstanceFrame | null): readonly InstancedBufferGeometry[] {
    if (frame === this.frame && !this.restricted && !this.visibility?.active) return this.drawn;
    this.restricted = !!this.visibility?.active;
    if (!sameShadow(frame, this.frame)) this.generation++;
    this.frame = frame;
    const used = new Set<Vertices>();
    this.drawn = (frame?.groups ?? []).map((group) => {
      used.add(group.model);
      const { instances, source } = frame!;
      if (!this.visibility) return this.fill(group, instances, source.stride);
      const [ordered, visible] = this.visibility.trees(group, instances, source.stride);
      const geometry = this.fill(ordered, instances, source.stride);
      this.visibility.record(geometry, group.trees.length, visible);
      return geometry;
    });
    for (const [model, entry] of this.entries) if (!used.has(model)) {
      entry.geometry.dispose();
      this.entries.delete(model);
    }
    return this.drawn;
  }

  dispose(): void {
    for (const entry of this.entries.values()) entry.geometry.dispose();
    this.entries.clear();
    this.frame = null;
    this.drawn = [];
  }

  private fill(group: TreeGroup, instances: Float32Array, stride: number): InstancedBufferGeometry {
    let entry = this.entries.get(group.model);
    if (entry && entry.instances === instances && same(entry.trees, group.trees) && same(entry.coverage, group.coverage)) return entry.geometry;
    if (!entry || entry.capacity < group.trees.length) {
      entry?.geometry.dispose();
      entry = instanceStream(group.model, 2 ** Math.ceil(Math.log2(Math.max(16, group.trees.length))));
      this.entries.set(group.model, entry);
    }
    const data = entry.stream.array;
    let at = 0, index = 0;
    // A plain copy: a view per instance would make tens of thousands of short-lived objects a frame.
    for (const tree of group.trees) {
      for (let from = tree * stride, end = from + trafficInstanceFloats; from < end; ) data[at++] = instances[from++]!;
      if (group.coverage) data[at - 1] = group.coverage[index++]! / 16;
    }
    entry.coverage = group.coverage;
    entry.trees = group.trees;
    entry.instances = instances;
    entry.stream.clearUpdateRanges();
    entry.stream.addUpdateRange(0, at);
    entry.stream.needsUpdate = true;
    entry.geometry.instanceCount = group.trees.length;
    return entry.geometry;
  }
}

export function instanceStream(model: Vertices, capacity: number, fade = false): Entry {
  const geometry = new InstancedBufferGeometry(), vertices = new InterleavedBuffer(model, 6);
  geometry.setAttribute("position", new InterleavedBufferAttribute(vertices, 3, 0));
  geometry.setAttribute("color", new InterleavedBufferAttribute(vertices, 3, 3));
  const stride = trafficInstanceFloats + Number(fade);
  const stream = new InstancedInterleavedBuffer(new Float32Array(capacity * stride), stride, 1);
  if (fade) geometry.setAttribute("particleAlpha", new InterleavedBufferAttribute(stream, 1, trafficInstanceFloats));
  stream.setUsage(DynamicDrawUsage);
  for (const [name, size, offset] of [["itemAtScale", 4, 0], ["itemTurnStep", 3, 4], ["itemInk", 3, 7], ["itemRoom", 1, 10], ["itemDeformation", 3, 11],
    ["itemGait", 2, 14], ["itemPaletteA", 4, 16], ["itemPaletteB", 4, 20], ["itemIdle", 4, 24]] as const)
    geometry.setAttribute(name, new InterleavedBufferAttribute(stream, size, offset));
  return { geometry, stream, capacity, trees: new Int32Array(0), coverage: undefined, instances: null };
}
