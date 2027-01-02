import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { eyeCamera } from "../layout/index.ts";
import { cityMesh, type RemadeVertices, type SceneFrame, type TileStats } from "../three/index.ts";
import { mergeUploadTileStats } from "./scene-tiles.ts";
import { loadSceneInSteps, scenePainter } from "./scene-painter.ts";

const baseStats = (extra: Partial<TileStats> = {}): TileStats => ({
  resident: 9,
  vertices: 1024,
  pending: 1,
  built: 9,
  slowest: 2,
  ...extra,
});

test("mixed async backdrop work and synchronous renderer upload clears asyncOnly", () => {
  const mixed = mergeUploadTileStats(baseStats({ pending: 1, asyncOnly: true }), true, false);
  assert.deepEqual(mixed, { ...baseStats({ pending: 2 }), asyncOnly: false });
});

test("synchronous backdrop work and async renderer upload stays non-asyncOnly", () => {
  const mixed = mergeUploadTileStats(baseStats({ pending: 1, asyncOnly: false }), true, true);
  assert.deepEqual(mixed, { ...baseStats({ pending: 2 }), asyncOnly: false });
});

test("async-only backdrop and async-only renderer upload keep asyncOnly true", () => {
  assert.equal(mergeUploadTileStats(baseStats({ pending: 1, asyncOnly: true }), true, true)?.asyncOnly, true);
  assert.equal(mergeUploadTileStats(baseStats({ pending: 0 }), true, true)?.asyncOnly, true);
  assert.equal(mergeUploadTileStats(baseStats({ pending: 0 }), true, false)?.asyncOnly, false);
});

test("idle renderer leaves backdrop stats unchanged", () => {
  const stats = baseStats({ pending: 1, asyncOnly: true });
  assert.equal(mergeUploadTileStats(stats, false, false), stats);
  assert.equal(mergeUploadTileStats(null, true, true), null);
});

const upload = vi.fn<(vertices: RemadeVertices) => void>();
const paint = vi.fn<(frame: SceneFrame) => void>();
vi.mock("../three/index.ts", async (original) => ({
  ...await original<typeof import("../three/index.ts")>(),
  sceneRenderer: () => ({ use: () => true, upload, paint, dispose() {} }),
}));

test("opening and painting a scene share packed vertices, including models first seen during a draw", () => {
  const box = () => {
    const mesh = cityMesh();
    mesh.figure("door");
    mesh.box(.123456789, 0, 0, 2, 1, 3, "#937b54");
    return mesh;
  };
  const expected = new Float32Array(box().vertices), mesh = box(), model = box(), edited = box();
  edited.vertices[0] = 12;
  const painter = scenePainter(new EventTarget() as HTMLCanvasElement);
  try {
    const opening = loadSceneInSteps(painter, undefined, mesh);
    while (!opening.next().done) { /* finish the opening */ }
    const scene = upload.mock.calls[0]![0];
    assert.deepEqual(scene.read(), expected);
    assert.equal(mesh.packedVertices, undefined, "the mesh keeps no second copy");
    scene.drop(); // As the renderer does once the GPU has them.
    const camera = eyeCamera([0, 5, 9], 0, .44, 52, 120, 80);
    const standIns = [{ mesh: model, version: 1 }, { mesh: edited, version: 2 }];
    for (let i = 0; i < 2; i++) {
      painter.paint({ mesh, camera, ratio: 1, standIns });
      const frame = paint.mock.lastCall?.[0];
      assert.equal(mesh.packedVertices, undefined);
      assert.equal(frame?.base?.vertices, scene);
      assert.deepEqual(frame?.base?.spans, [[0, mesh.vertexCount]]);
      assert.deepEqual(model.packedVertices, expected);
      assert.equal(frame?.layers[0]?.vertices, model.packedVertices);
      assert.equal((frame?.layers[1]?.vertices as Float32Array)[0], 12);
    }
    assert.deepEqual(scene.read(), expected, "the faces make the same again");
    assert.deepEqual(mesh.figures, box().figures);
    assert.deepEqual(mesh.vertices, box().vertices);
  } finally { painter.dispose(); }
});
