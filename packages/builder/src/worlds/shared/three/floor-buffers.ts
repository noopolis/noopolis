import type { DrawnVertices, Span, Vertices } from "./scene-frame.ts";

// Six floats per vertex. Every buffer ends on a triangle, even when a figure crosses the boundary.
const stride = 6, verticesPerBuffer = 16_384 * 3;

/** Prepare a large floor one GPU transfer per paint and draw its original vertex spans over those buffers. */
export class FloorBuffers {
  private readonly divided = new WeakMap<DrawnVertices, Vertices[]>();

  prepare(vertices: Vertices, retained: (part: Vertices) => boolean, upload: (part: Vertices) => void): boolean {
    let chunks = this.divided.get(vertices);
    if (!chunks) {
      chunks = [];
      const size = verticesPerBuffer * stride;
      for (let at = 0; at < vertices.length; at += size) chunks.push(vertices.subarray(at, at + size));
      this.divided.set(vertices, chunks);
    }
    let missing: Vertices | undefined;
    for (const chunk of chunks) if (!retained(chunk)) missing ??= chunk;
    if (!missing) return true;
    upload(missing);
    return false;
  }

  ranges<T>(vertices: DrawnVertices, spans: readonly Span[], range: (buffer: DrawnVertices, from: number, count: number) => T): T[] {
    const chunks = this.divided.get(vertices), parts: T[] = [];
    for (const [from, to] of spans) {
      if (!chunks) {
        if (to > from) parts.push(range(vertices, from, to - from));
        continue;
      }
      for (let at = from; at < to;) {
        const index = Math.floor(at / verticesPerBuffer), first = at % verticesPerBuffer;
        const end = Math.min(to, (index + 1) * verticesPerBuffer);
        parts.push(range(chunks[index]!, first, end - at));
        at = end;
      }
    }
    return parts;
  }
}
