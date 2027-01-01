import type { BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cityMesh, hideableOwners } from "./city-mesh.ts";
import { meshVertices, RemadeVertices } from "./remade-vertices.ts";
import { ModelRanges, type VertexLayout } from "./vertex-ranges.ts";

const layout: VertexLayout = [["position", 3], ["color", 3]];

/** Holds what three.js would send it: each buffer once, on the first draw after it was made or after a reset. */
class GraphicsCard extends EventTarget {
  private held = new Map<InterleavedBuffer, Float32Array>();
  draw(geometry: BufferGeometry): Float32Array {
    const buffer = (geometry.getAttribute("position") as InterleavedBufferAttribute).data as InterleavedBuffer & { onUploadCallback(): void };
    let copy = this.held.get(buffer);
    if (!copy) {
      this.held.set(buffer, copy = Float32Array.from(buffer.array));
      buffer.onUploadCallback();
    }
    return copy;
  }
  reset(): void {
    this.held.clear();
    this.dispatchEvent(new Event("webglcontextrestored"));
  }
}
const house = () => {
  const mesh = cityMesh();
  mesh.figure("door");
  mesh.box(.123456789, 0, 0, 2, 1, 3, "#937b54");
  return mesh;
};
const drawn = (models: ModelRanges, card: GraphicsCard, vertices: Float32Array | RemadeVertices): Float32Array => {
  models.begin();
  const copy = card.draw(models.get(vertices).range(0, vertices.length / 6));
  models.end();
  return copy;
};

beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }); });
afterEach(() => { vi.useRealTimers(); });

it("the page lets go of a scene's model once the card has it, and the same one is there again after a graphics reset", () => {
  const mesh = house(), expected = new Float32Array(house().vertices), model = meshVertices(mesh);
  const card = new GraphicsCard(), models = new ModelRanges(layout, card), read = vi.spyOn(model, "read");
  const geometry = (): InterleavedBuffer => (models.get(model).range(0, 3).getAttribute("position") as InterleavedBufferAttribute).data;
  expect(drawn(models, card, model)).toEqual(expected);
  expect(geometry().array.length, "no copy is left in the page").toBe(0);
  expect(mesh.packedVertices).toBeUndefined();
  expect(drawn(models, card, model)).toEqual(expected);
  expect(read, "further frames make nothing").toHaveBeenCalledOnce();
  card.reset();
  expect(drawn(models, card, model)).toEqual(expected);
  expect(read).toHaveBeenCalledTimes(2);
  expect(geometry().array.length).toBe(0);
  models.dispose();
});

it("a scene's model waits on the card while nobody sees it, and goes when another takes its place", () => {
  const card = new GraphicsCard(), models = new ModelRanges(layout, card), first = meshVertices(house()), second = meshVertices(house());
  const plain = new Float32Array(18), read = vi.spyOn(first, "read");
  drawn(models, card, first);
  for (let i = 0; i < 40; i++) drawn(models, card, plain); // In a house for a while.
  vi.advanceTimersByTime(30_000);
  drawn(models, card, first);
  expect(read, "coming out makes nothing").toHaveBeenCalledOnce();
  drawn(models, card, second);
  vi.advanceTimersByTime(30_000);
  models.begin();
  expect(models.retain(first)).toBe(false);
  expect(models.retain(second)).toBe(true);
  expect(models.retain(plain)).toBe(false);
  models.dispose();
});

it("a mesh that handed its vertices over still answers as before", () => {
  const mesh = house(), same = house();
  for (const m of [mesh, same]) hideableOwners(m, new Set());
  const { figures } = mesh;
  figures.set("annex", [[0, 3]]); // Spans that others add stay when the vertices are made again.
  const once = mesh.takeVertices!(), again = mesh.takeVertices!();
  expect(again).toEqual(once);
  expect(again).not.toBe(once);
  expect(mesh.figures.get("annex")).toEqual([[0, 3]]);
  figures.delete("annex");
  expect(mesh.figures).toEqual(same.figures);
  mesh.box(5, 0, 0, 1, 1, 1, "#ffffff"); same.box(5, 0, 0, 1, 1, 1, "#ffffff");
  expect(meshVertices(mesh).length).toBe(mesh.vertexCount * 6);
  expect(mesh.figures).toEqual(same.figures);
  expect(mesh.vertices).toEqual(same.vertices);
  mesh.vertices[0] = 12; // An edit stays.
  expect(mesh.takeVertices!()[0]).toBe(12);
});
