import { expect, it, vi } from "vitest";
import type { Mesh, RawShaderMaterial, Scene, WebGLRenderer } from "three";
import type { SkyFrame } from "../layout/index.ts";
import type { AxisView } from "./axis-camera.ts";
import { CloudPasses } from "./city-weather-passes.ts";

const level = { detail: true, octaves: 4, refresh: 6, buffer: .5, steps: 8, sunlight: true } as never;
const view = { w: 800, h: 600, scale: 1, ox: 0, oy: 0, right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0] } as unknown as AxisView;
const sky = (evolve: number): SkyFrame => ({
  revision: 1, cloudBase: 40, cloudDepth: 20, domain: new Float32Array([0, 0, 100, 100]), tile: 200, tileCells: 9, drift: new Float32Array([3, 4]), evolve,
  map: { air, wet, size: 2, revision: 1 }, shadowFrame: new Float32Array([0, 0, 100, 100]), shadowSlope: new Float32Array([.3, .2]), glow: 0, ground: 0,
}) as unknown as SkyFrame;
const air = new Uint8Array(16), wet = new Uint8Array(8);

it("draws the same clouds and their shade once more after the graphics card came back, also while the city is paused", () => {
  const canvas = new EventTarget(), passes = new CloudPasses(canvas), moments: number[][] = [];
  const renderer = {
    getRenderTarget: () => null, setRenderTarget: vi.fn(),
    render: (scene: Scene) => {
      const time = ((scene.children[0] as Mesh).material as RawShaderMaterial).uniforms["noiseTime"];
      if (time) moments.push([...time.value as number[]]);
    },
  } as unknown as WebGLRenderer;
  const picture = (evolve: number): void => { passes.update(renderer, sky(evolve), view, level, 0); };
  for (const evolve of [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6]) picture(evolve);
  const paused = (): void => { for (let i = 0; i < 9; i++) picture(1.6); };
  paused();
  const before = { ...passes.counts }, last = moments.at(-1);
  paused();
  expect(passes.counts, "a paused city draws nothing again").toEqual(before);
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  paused();
  expect(passes.counts).toEqual({ ...before, noise: before.noise + 1, shadows: before.shadows + 1 });
  expect(moments.at(-1), "the clouds stand where they stood").toEqual(last);
  passes.dispose();
});
