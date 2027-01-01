import { CompressedTexture, type WebGLRenderer } from "three";
import { afterEach, expect, test, vi } from "vitest";
import { pinLook, pinQuality } from "../../core/index.ts";
import { loadFoliage, loadTreeAtlas } from "./tree-atlas.ts";

const loader = vi.hoisted(() => ({ loadAsync: vi.fn(), dispose: vi.fn() }));
vi.mock("three/examples/jsm/loaders/KTX2Loader.js", () => ({
  KTX2Loader: class {
    setWorkerLimit(): this { return this; }
    detectSupport(): typeof loader { return loader; }
  },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  pinLook(null);
  pinQuality(null);
});

test("only automatic phones ask for the smaller tree files, and still load the original on failure", async () => {
  const renderer = {} as WebGLRenderer;
  vi.stubEnv("PROD", true);
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  loader.loadAsync.mockResolvedValue(new CompressedTexture([], 1, 1)).mockRejectedValueOnce(Error("missing"));
  await loadFoliage(renderer);
  await loadTreeAtlas(renderer);
  pinLook("detailed");
  await loadFoliage(renderer);
  pinLook(null);
  pinQuality("high");
  await loadTreeAtlas(renderer);
  pinQuality(null);
  vi.stubGlobal("innerWidth", 1440);
  await loadFoliage(renderer);
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("navigator", { maxTouchPoints: 0 });
  await loadTreeAtlas(renderer);
  expect(loader.loadAsync.mock.calls.map(([url]) => String(url).split("/").pop())).toEqual([
    "foliage.small.ktx2", "foliage.ktx2", "crowns.small.ktx2", "foliage.ktx2", "crowns.ktx2", "foliage.ktx2", "crowns.ktx2",
  ]);
});
