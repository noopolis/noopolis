import assert from "node:assert/strict";
import { RawShaderMaterial, Texture, type WebGLRenderer } from "three";
import { test, vi } from "vitest";
import { crownLightChunk } from "./tree-crown-chunks.ts";
import { TreeLayer, treeFragmentShader } from "./tree-material.ts";
import { TREE_CARD, type TreeFrame } from "./tree-field.ts";

const loadFoliage = vi.hoisted(() => vi.fn());
vi.mock("./tree-atlas.ts", () => ({
  loadTreeAtlas: async () => new Texture(),
  loadFoliage,
}));

test("overhead Amsterdam cards use world-locked fine leaf grain and calibrated reach without affecting other cities", () => {
  assert.ok(crownLightChunk.includes("crownGrain"), "crownLightChunk should define band-limited fine leaf grain");
  assert.ok(crownLightChunk.includes("amsterdamWater"), "overhead card calibration must be gated to Amsterdam");
  assert.ok(crownLightChunk.includes("crownReach(bool card,float fine)"), "crownReach should blend smoothly with fine factor");
});

test("a leaf's slope is read before any point is cut out: some graphics cards know none beside a cut point", () => {
  const main = treeFragmentShader.slice(treeFragmentShader.indexOf("void main"));
  assert.ok(main.includes("dFdy(world)") && main.lastIndexOf("dFdy(world)") < Math.min(main.indexOf("discard"), main.indexOf("foliageAt")));
});

test("TreeLayer defers grown foliage texture at city overview and disposes it when returning to overview", async () => {
  loadFoliage.mockReset();
  const dispose = vi.fn();
  const tex = Object.assign(new Texture(), { dispose });
  loadFoliage.mockResolvedValue(tex);
  const sceneMat = new RawShaderMaterial();
  const layer = new TreeLayer(sceneMat);
  const renderer = { domElement: new EventTarget() } as unknown as WebGLRenderer;
  const frame: TreeFrame = {
    source: { cells: [], count: 0, stride: 28, model: () => TREE_CARD, instances: () => new Float32Array() },
    day: 180, instances: new Float32Array(), fading: false, groups: [],
  };
  layer.emit(renderer, frame, () => {}, [], "detailed", true);
  await vi.dynamicImportSettled();
  assert.equal(loadFoliage.mock.calls.length, 0);
  layer.emit(renderer, frame, () => {}, [], "detailed", false);
  await vi.dynamicImportSettled();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(loadFoliage.mock.calls.length, 1);
  assert.equal(layer.colour.uniforms["grown"]?.value, true);
  layer.emit(renderer, frame, () => {}, [], "detailed", true);
  assert.equal(dispose.mock.calls.length, 1);
  assert.equal(layer.colour.uniforms["grown"]?.value, false);
  layer.dispose();
  sceneMat.dispose();
});

test("after a graphics reset the trees show plain crowns until their pictures are in again", async () => {
  loadFoliage.mockReset();
  loadFoliage.mockImplementation(async () => new Texture());
  const scene = new RawShaderMaterial(), layer = new TreeLayer(scene), canvas = new EventTarget(), { crowns, baked, foliage, grown } = layer.colour.uniforms;
  const frame: TreeFrame = {
    source: { cells: [], count: 0, stride: 28, model: () => TREE_CARD, instances: () => new Float32Array() },
    day: 180, instances: new Float32Array(), fading: false, groups: [],
  };
  const loaded = async (): Promise<void> => {
    // One look after the other: of two imports of a mocked module at once, Vitest gives the second the real one.
    for (const [look, there] of [["current", baked], ["detailed", grown]] as const) {
      layer.emit({ domElement: canvas } as unknown as WebGLRenderer, frame, () => {}, [], look);
      await vi.waitFor(() => assert.ok(there!.value));
    }
  };
  await loaded();
  const before: unknown[] = [crowns!.value, foliage!.value], { generation } = layer;
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  assert.deepEqual([crowns!.value, baked!.value, foliage!.value, grown!.value], [null, false, null, false]);
  assert.ok(layer.generation > generation, "the shadows are drawn again");
  await loaded();
  assert.ok(crowns!.value && foliage!.value && !before.includes(crowns!.value) && !before.includes(foliage!.value));
  layer.dispose();
  scene.dispose();
});
