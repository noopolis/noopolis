// Instanced robot bodies and walkers. Every draw of a body shape in a frame gets its own geometry: the
// shape's vertices plus a stream of 28 floats per instance (place and size, heading and stride, paint,
// room light, breathing or idle signals, the look's gait, its palette and its model's idle frame), and the shape's smooth normals when it has them.
// Nothing is shared between geometries, so any of them can be disposed alone.
import { BufferAttribute, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBuffer, InterleavedBufferAttribute } from "three";
import { trafficInstanceFloats } from "./shader-chunks.ts";
import type { BodyInstance, Vertices } from "./scene-frame.ts";

interface Entry { geometry: InstancedBufferGeometry; stream: InstancedInterleavedBuffer; capacity: number; smooth: boolean }
const still = [0, 0, 0] as const, robotWalk = [0, 0] as const, noPalette = [0, 0, 0, 0, 0, 0, 0, 0] as const, ownFrame = [1, 0, 0, 0] as const;

export class BodyDraws {
  private readonly entries = new Map<Vertices, Entry[]>();
  private readonly used = new Map<Vertices, number>();

  begin(): void {
    this.used.clear();
  }

  // One geometry per shape, in the order shapes first appear, holding that shape's instances.
  draw(bodies: readonly BodyInstance[]): InstancedBufferGeometry[] {
    const groups = new Map<Vertices, BodyInstance[]>();
    for (const body of bodies) {
      const group = groups.get(body.shape);
      if (group) group.push(body);
      else groups.set(body.shape, [body]);
    }
    return [...groups].map(([shape, items]) => this.fill(shape, items));
  }

  // Disposes the geometries no draw used this frame.
  end(): void {
    for (const [shape, list] of this.entries) {
      const keep = this.used.get(shape) ?? 0;
      for (const entry of list.splice(keep)) entry.geometry.dispose();
      if (!keep) this.entries.delete(shape);
    }
  }

  dispose(): void {
    for (const list of this.entries.values()) for (const entry of list) entry.geometry.dispose();
    this.entries.clear();
  }

  private fill(shape: Vertices, items: readonly BodyInstance[]): InstancedBufferGeometry {
    const list = this.entries.get(shape) ?? [];
    this.entries.set(shape, list);
    const slot = this.used.get(shape) ?? 0;
    this.used.set(shape, slot + 1);
    let entry = list[slot];
    if (!entry || entry.capacity < items.length) {
      entry?.geometry.dispose();
      entry = create(shape, 2 ** Math.ceil(Math.log2(Math.max(4, items.length))), items[0]?.normals);
      list[slot] = entry;
    }
    const data = entry.stream.array, smooth = entry.smooth ? 2 : 0;
    let i = 0;
    for (const item of items) {
      data.set(item.at, i);
      data[i + 3] = item.scale;
      data.set(item.turn, i + 4);
      data[i + 6] = item.step;
      data.set(item.ink, i + 7);
      data[i + 10] = (item.roomLight ?? 0) + smooth;
      data.set(item.deformation ?? still, i + 11);
      data.set(item.gait ?? robotWalk, i + 14);
      data.set(item.palette ?? noPalette, i + 16);
      data.set(item.frame ?? ownFrame, i + 24);
      i += trafficInstanceFloats;
    }
    entry.stream.clearUpdateRanges();
    entry.stream.addUpdateRange(0, i);
    entry.stream.needsUpdate = true;
    entry.geometry.instanceCount = items.length;
    return entry.geometry;
  }
}

// A model with smooth normals (a close-up body) carries them as a third attribute and flags its instances to use them.
function create(shape: Vertices, capacity: number, normals: Float32Array | undefined): Entry {
  const geometry = new InstancedBufferGeometry(), vertices = new InterleavedBuffer(shape, 6);
  geometry.setAttribute("position", new InterleavedBufferAttribute(vertices, 3, 0));
  geometry.setAttribute("color", new InterleavedBufferAttribute(vertices, 3, 3));
  const smooth = !!normals && normals.length * 2 === shape.length;
  if (smooth) geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  const stream = new InstancedInterleavedBuffer(new Float32Array(capacity * trafficInstanceFloats), trafficInstanceFloats, 1);
  stream.setUsage(DynamicDrawUsage);
  for (const [name, size, offset] of [["itemAtScale", 4, 0], ["itemTurnStep", 3, 4], ["itemInk", 3, 7], ["itemRoom", 1, 10], ["itemDeformation", 3, 11], ["itemGait", 2, 14],
    ["itemPaletteA", 4, 16], ["itemPaletteB", 4, 20], ["itemIdle", 4, 24]] as const)
    geometry.setAttribute(name, new InterleavedBufferAttribute(stream, size, offset));
  return { geometry, stream, capacity, smooth };
}
