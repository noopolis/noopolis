import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { createSurface } from "./surface.ts";

const sizes = vi.hoisted((): number[][] => []);
vi.mock("./webgl-renderer.ts", () => ({
  webglRenderer: () => ({ info: {}, setClearColor: () => {}, setDrawingBufferSize: (...size: number[]) => { sizes.push(size); } }),
}));

test("a gesture never changes the size of a held canvas, and its share tells how much smaller the picture is", () => {
  const surface = createSurface({ getContext: () => null } as unknown as HTMLCanvasElement)!;
  const shares = [2, 1, 1, 2, 1, 2].map((ratio) => { assert.ok(surface.resize(1512, 926, ratio, true)); return surface.share; });
  assert.deepEqual(shares, [1, .5, .5, 1, .5, 1]);
  assert.deepEqual(sizes.splice(0), [[1512, 926, 2]]);
  surface.resize(1200, 926, 1, true);
  assert.deepEqual([sizes.splice(0), surface.share], [[[1200, 926, 1]], 1], "another window");
  surface.resize(1200, 926, 2, true); surface.resize(1200, 926, 1);
  assert.deepEqual([sizes.splice(0), surface.share], [[[1200, 926, 2], [1200, 926, 1]], 1], "a look that draws straight on the canvas gets the size it asks for");
  assert.ok(!surface.resize(0, 926, 1, true));
});
