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
  const batches = new GroundBatches(gl, 12, 1), land = new MeshBasicMaterial(), hole = new MeshBasicMaterial();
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

it("reverses triangles only inside each tile layer at its allocated offset", () => {
  const batches = new GroundBatches({ getExtension: () => null } as unknown as WebGLRenderingContext, 12);
  const first = tile(3), vertices = Float32Array.from({ length: 63 }, (_, i) => i + 1);
  const second = new MapTile(0, 0, 0, { flats: new Float32Array(), ground: vertices, layers: [0, 6, 9] });
  batches.store(first, new Float32Array(21).fill(100));
  batches.store(second, vertices);
  batches.begin();
  const material = new MeshBasicMaterial();
  expect(batches.add(second, 0, 6, material, 0, mesh => {
    const data = mesh.geometry.getAttribute("position");
    expect([0, 3, 6, 9].map(i => data.getX(i))).toEqual([100, 22, 1, 43]);
  })).toBe(true);
  batches.dispose();
  material.dispose();
});

it("breaks a run at page boundaries and rebinds pooled runs to the next frame's data", () => {
  const batches = new GroundBatches({ getExtension: () => null } as unknown as WebGLRenderingContext, 6, 2);
  const a = tile(6), b = tile(6), material = new MeshBasicMaterial();
  expect(batches.store(a, new Float32Array(42).fill(1))).toBe(true);
  expect(batches.store(b, new Float32Array(42).fill(2))).toBe(true);
  const order: number[] = [];
  for (const tiles of [[a, b, a], [b, a]]) {
    batches.begin();
    for (const t of tiles) batches.add(t, 0, 3, material, 0, mesh => {
      order.push(mesh.geometry.getAttribute("position").getX(0));
    });
  }
  expect(order).toEqual([1, 2, 1, 2, 1]);
  batches.dispose();
  material.dispose();
});

it("batches 10-float terrain ground tiles with normals into one multi-draw run", () => {
  const calls: number[][] = [], runs: GroundRun[] = [];
  const draw = (_mode: number, start: number, count: number): void => { calls.push([start, count]); };
  const extension = { multiDrawArraysWEBGL: vi.fn((mode: number, starts: Int32Array, a: number, counts: Int32Array, b: number, size: number) => {
    for (let i = 0; i < size; i++) draw(mode, starts[a + i]!, counts[b + i]!);
  }) };
  const gl = { getExtension: () => extension, drawArrays: draw, TRIANGLES: 4 } as unknown as WebGLRenderingContext;
  const batches = new GroundBatches(gl, 12, 2), terrainMat = new MeshBasicMaterial();
  const aVerts = Float32Array.from({ length: 60 }, (_, i) => i + 1);
  const bVerts = Float32Array.from({ length: 60 }, (_, i) => i + 101);
  const a = new MapTile(0, 0, 0, { flats: new Float32Array(), ground: aVerts, layers: [0, 3, 6] }, 10, 10);
  const b = new MapTile(0, 1, 0, { flats: new Float32Array(), ground: bVerts, layers: [0, 3, 6] }, 10, 10);
  expect(batches.store(a, aVerts)).toBe(true);
  expect(batches.store(b, bVerts)).toBe(true);
  batches.begin();
  const emit = (mesh: GroundRun): void => { runs.push(mesh); };
  expect(batches.add(a, 3, 3, terrainMat, 0, emit)).toBe(true);
  expect(batches.add(b, 3, 3, terrainMat, 0, emit)).toBe(true);
  expect(batches.add(a, 0, 3, terrainMat, 0, emit)).toBe(true);
  expect(batches.add(b, 0, 3, terrainMat, 0, emit)).toBe(true);
  expect(runs).toHaveLength(1);
  expect(runs[0]!.geometry.getAttribute("normal").itemSize).toBe(3);
  const args = [Object.create(WebGLRenderer.prototype) as WebGLRenderer, new Scene(), new Camera(), runs[0]!.geometry, runs[0]!.material, new Group()] as const;
  runs[0]!.onBeforeRender(...args);
  draw(4, runs[0]!.geometry.drawRange.start, runs[0]!.geometry.drawRange.count);
  runs[0]!.onAfterRender(...args);
  expect(calls).toEqual([[3, 3], [9, 3], [0, 3], [6, 3]]);
  expect(extension.multiDrawArraysWEBGL).toHaveBeenCalledOnce();
  batches.dispose();
  terrainMat.dispose();
});

it("disposes an empty batch page immediately when all its tiles are dropped", () => {
  const batches = new GroundBatches({ getExtension: () => null } as unknown as WebGLRenderingContext, 6, 2);
  const a = tile(6), b = tile(6);
  expect(batches.store(a, new Float32Array(42))).toBe(true);
  expect(batches.store(b, new Float32Array(42))).toBe(true);
  const disposed = vi.spyOn(BufferGeometry.prototype, "dispose");
  batches.drop(a);
  expect(disposed).toHaveBeenCalledTimes(1);
  batches.drop(b);
  expect(disposed).toHaveBeenCalledTimes(2);
  batches.dispose();
  disposed.mockRestore();
});
