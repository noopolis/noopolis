import assert from "node:assert/strict";
import { test } from "vitest";
import { FloorBuffers } from "./floor-buffers.ts";
import { cityMesh } from "./city-mesh.ts";

test("a prepared floor packs the same triangles and figure spans as an editable mesh", () => {
  const built = () => {
    const mesh = cityMesh();
    mesh.figure("occupant");
    mesh.box(.123456789, 0, 0, 2, 1, 3, "#937b54");
    mesh.figure(null);
    mesh.box(3, 0, 2, 1, 3, 1, "#659888");
    return mesh;
  };
  const expected = built(), floor = built();
  assert.equal(floor.deriveVertices(1, true), false);
  assert.equal(floor.packedVertices, undefined);
  while (!floor.deriveVertices(2, true)) { /* one preparation slice */ }
  assert.deepEqual(floor.packedVertices, new Float32Array(expected.vertices));
  assert.deepEqual(floor.figures, expected.figures);
  assert.deepEqual(floor.vertices, expected.vertices);
  floor.box(0, 1, 1, 1, 1, 1, "#123456");
  assert.equal(floor.vertices.length, floor.vertexCount * 6);
});

test("floor uploads keep triangles in order and restore evicted buffers one paint at a time", () => {
  const source = new Float32Array(100_002 * 6), buffers = new FloorBuffers();
  const resident = new Set<Float32Array>();
  const prepare = () => buffers.prepare(source, part => resident.has(part), part => resident.add(part));
  assert.equal(prepare(), false);
  assert.equal(resident.size, 1);
  while (!prepare()) { /* transfer a buffer */ }
  const chunks = [...resident];
  assert.ok(chunks.length > 1);
  const boundary = chunks[0]!.length / 6;
  assert.equal(boundary % 3, 0);
  const kept = buffers.ranges(source, [[0, 3], [boundary - 3, boundary + 6]], (chunk, from, count) => [chunks.indexOf(chunk as Float32Array), from, count]);
  assert.deepEqual(kept, [[0, 0, 3], [0, boundary - 3, 3], [1, 0, 6]]);
  for (const chunk of chunks) assert.equal(chunk.buffer, source.buffer);
  resident.delete(chunks[0]!);
  assert.equal(prepare(), false);
  assert.equal(prepare(), true);
});
