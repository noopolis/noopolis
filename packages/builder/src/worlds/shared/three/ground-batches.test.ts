import { BufferGeometry, Camera, Group, MeshBasicMaterial, Scene, WebGLRenderer } from "three";
import { expect, it, vi } from "vitest";
import { GroundBatches, type GroundRun } from "./ground-batches.ts";
import { MapTile } from "./map-tile.ts";

const tile = (n: number): MapTile => new MapTile(0, 0, 0, { flats: new Float32Array(), ground: new Float32Array(n * 7) });

it.each([true, false])("preserves layer order through the water pass and overflow, multi-draw %s", (multi) => {
  const calls: number[][] = [], runs: GroundRun[] = [];
  const draw = (_mode: number, start: number, count: number): void => { calls.push([start, count]); };
  const extension = { multiDrawArraysWEBGL: vi.fn((mode: number, starts: Int32Array, a: number, counts: Int32Array, b: number, size: number) => {
    for (let i = 0; i < size; i++) draw(mode, starts[a + i]!, counts[b + i]!);
  }) };
  const gl = { getExtension: () => multi ? extension : null, drawArrays: draw, TRIANGLES: 4 } as unknown as WebGLRenderingContext;
  const batches = new GroundBatches(gl, 12), land = new MeshBasicMaterial(), hole = new MeshBasicMaterial();
  const a = tile(6), b = tile(6), c = tile(3);
  for (const t of [a, b, c]) expect(batches.store(t, new Float32Array(t.ground * 7))).toBe(t !== c);
  batches.begin();
  const emit = (mesh: GroundRun): void => { runs.push(mesh); };
  batches.add(b, 3, 3, land, 0, emit);
  batches.add(a, 3, 3, land, 0, emit);
  batches.add(b, 0, 3, hole, 2, emit);
  batches.add(a, 0, 3, land, 0, emit);
  expect(batches.add(c, 0, 3, land, 0, emit)).toBe(false);
  batches.add(b, 0, 3, land, 0, emit);
  expect(runs.map(m => m.matrix.elements[13])).toEqual([0, 2, 0, 0]);
  for (const mesh of runs) {
    const args = [Object.create(WebGLRenderer.prototype) as WebGLRenderer, new Scene(), new Camera(), mesh.geometry, mesh.material, new Group()] as const;
    mesh.onBeforeRender(...args);
    draw(4, mesh.geometry.drawRange.start, mesh.geometry.drawRange.count);
    mesh.onAfterRender(...args);
  }
  expect(calls).toEqual([[9, 3], [3, 3], [6, 3], [0, 3], [6, 3]]);
  expect(extension.multiDrawArraysWEBGL).toHaveBeenCalledTimes(multi ? 1 : 0);
  batches.drop(b); batches.drop(a);
  expect(batches.store(tile(12), new Float32Array(84))).toBe(true);
  const disposed = vi.spyOn(BufferGeometry.prototype, "dispose");
  batches.dispose();
  expect(disposed).toHaveBeenCalledOnce();
  disposed.mockRestore();
});
