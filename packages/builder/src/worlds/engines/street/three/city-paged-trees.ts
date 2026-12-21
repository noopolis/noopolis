import type { TreeCell, TreeSource } from "../../../shared/three/index.ts";

export function joinedTrees(sources: TreeSource[]): TreeSource | null {
  if (sources.length < 2) return sources[0] ?? null;
  const cells: TreeCell[] = [], offsets: number[] = [];
  const stride = sources[0]!.stride;
  let count = 0;
  for (const source of sources) {
    const start = count;
    offsets.push(start);
    for (const cell of source.cells) cells.push(start ? { ...cell, trees: cell.trees.map(index => index + start) } : cell);
    count += source.count;
  }
  const owner = new Uint16Array(count);
  offsets.forEach((start, index) => owner.fill(index, start, offsets[index + 1] ?? count));
  let current = NaN, data: Float32Array;
  return {
    cells, stride, count,
    model(index, lod, day) {
      const page = owner[index]!;
      return sources[page]!.model(index - offsets[page]!, lod, day);
    },
    instances(day) {
      if (day !== current) {
        data = new Float32Array(count * stride);
        sources.forEach((source, index) => data.set(source.instances(day), offsets[index]! * stride));
        current = day;
      }
      return data;
    },
  };
}
