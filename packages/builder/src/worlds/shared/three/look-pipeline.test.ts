import { Camera, DataArrayTexture, Scene, WebGLRenderTarget, type WebGLRenderer } from "three";
import { expect, it, vi } from "vitest";
import { pinLook, pinQuality } from "../../core/index.ts";
import type { AxisView } from "./axis-camera.ts";
import { LookPipeline } from "./look-pipeline.ts";
import { wearsLibrary } from "./library/index.ts";
import { StreetPeople } from "./library/gate.ts";

const loadDetails = vi.hoisted(() => vi.fn());
vi.mock("./basis-details.ts", () => ({ loadDetails }));

it("a first map asks for neither relief nor people, then a completed pair fades in once", async t => {
  const renderer = { domElement: {} } as WebGLRenderer;
  const pipeline = new LookPipeline(renderer);
  vi.stubGlobal("location", { search: "" });
  pinQuality("high");
  t.onTestFinished(() => { pinQuality(null); pinLook(null); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  const now = vi.spyOn(performance, "now").mockReturnValue(100);
  const maps = { albedo: new DataArrayTexture(), normal: new DataArrayTexture(), dispose: vi.fn() };
  let finish!: () => void;
  const pair = new Promise<typeof maps>(resolve => { finish = () => resolve(maps); });
  loadDetails.mockReturnValue(pair);
  await pipeline.warmTextures("detailed");
  expect(pipeline.texturesFor("detailed", 2)).toBeNull();
  expect(pipeline.streaming).toBe(false);
  expect(wearsLibrary("berlin", renderer.domElement, 2)).toBe(false);
  expect(loadDetails).not.toHaveBeenCalled();
  expect(pipeline.texturesFor("detailed", 6)).toBeNull();
  expect(pipeline.streaming).toBe(true);
  expect(pipeline.texturesFor("detailed", 9)).toBeNull();
  expect(wearsLibrary("berlin", renderer.domElement, 9)).toBe(true);
  await vi.dynamicImportSettled();
  expect(loadDetails).toHaveBeenCalledTimes(1);
  finish();
  await pair;
  expect(pipeline.texturesFor("detailed", 9)).toBe(maps);
  expect(pipeline.surfaceAmount).toBe(0);
  now.mockReturnValue(210);
  expect(pipeline.texturesFor("detailed", 9)).toBe(maps);
  expect(pipeline.surfaceAmount).toBe(.5);
  now.mockReturnValue(320);
  expect(pipeline.texturesFor("detailed", 4)).toBe(maps);
  expect(pipeline.surfaceAmount).toBe(1);
  expect(pipeline.streaming).toBe(false);
  expect(pipeline.texturesFor("detailed", 10)).toBe(maps);
  expect(loadDetails).toHaveBeenCalledTimes(1);
  pinLook("pixel");
  expect(wearsLibrary("berlin", renderer.domElement, 20)).toBe(false);
  expect(pipeline.texturesFor("pixel", 20)).toBeNull();
  pipeline.dispose();
  expect(maps.dispose).toHaveBeenCalledTimes(1);
});

const fallback = vi.hoisted(() => vi.fn());
vi.mock("./detailed-textures.ts", () => ({ generateDetailedTextures: fallback }));

it("a failed compressed pair loads the fallback only once, even when the camera crosses the threshold again", async t => {
  const renderer = { domElement: {} } as WebGLRenderer;
  const pipeline = new LookPipeline(renderer);
  pinLook("detailed");
  t.onTestFinished(() => { pinLook(null); pipeline.dispose(); });
  const maps = { dispose: vi.fn() };
  fallback.mockReturnValue(maps);
  loadDetails.mockRejectedValue(new Error("offline"));
  await pipeline.warmTextures("detailed");
  expect(fallback).toHaveBeenCalledTimes(1);
  expect(pipeline.texturesFor("detailed", 2)).toBe(maps);
  expect(pipeline.texturesFor("detailed", 20)).toBe(maps);
  expect(fallback).toHaveBeenCalledTimes(1);
});

it("releases streamed detail textures after settling back at city overview in automatic mode", async t => {
  const renderer = { domElement: {} } as WebGLRenderer;
  const pipeline = new LookPipeline(renderer);
  vi.stubGlobal("location", { search: "" });
  pinQuality("high");
  t.onTestFinished(() => { pinQuality(null); pinLook(null); vi.restoreAllMocks(); vi.unstubAllGlobals(); pipeline.dispose(); });
  let clock = 100;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  const maps = { albedo: new DataArrayTexture(), normal: new DataArrayTexture(), dispose: vi.fn() };
  loadDetails.mockResolvedValueOnce(maps);
  expect(pipeline.texturesFor("detailed", 9)).toBeNull();
  await vi.dynamicImportSettled();
  await Promise.resolve();
  expect(pipeline.texturesFor("detailed", 9)).toBe(maps);
  clock += 2000;
  expect(pipeline.texturesFor("detailed", 1)).toBeNull();
  expect(maps.dispose).toHaveBeenCalledTimes(1);
});

it("disposes StreetPeople immediately when returning to city overview while keeping the 12s timer otherwise", () => {
  const people = new StreetPeople();
  const dispose = vi.fn();
  people.use(() => ({ emit: () => false, dispose }));
  people.away(true, false);
  expect(dispose).not.toHaveBeenCalled();
  people.away(true, true);
  expect(dispose).toHaveBeenCalledTimes(1);
});

it("links characters for the last scene target and restores the canvas before linking finishes", async () => {
  const target = new WebGLRenderTarget(1, 1);
  let bound: WebGLRenderTarget | null = target;
  const object = new Scene(), camera = new Camera(), lights = new Scene();
  const compileAsync = vi.fn(() => {
    expect(bound).toBe(target);
    return Promise.resolve(object);
  });
  const pipeline = new LookPipeline({
    getRenderTarget: () => bound, setRenderTarget: (next: WebGLRenderTarget | null) => { bound = next; }, compileAsync,
  } as unknown as WebGLRenderer);
  pipeline.finishScene({ look: "detailed", cel: false, cinematic: false, ratio: 1, snapped: null }, { w: 1, h: 1 } as AxisView, 1, 0);
  bound = null;
  const linking = pipeline.compileCharacter(object, camera, lights);
  expect(bound).toBeNull();
  expect(compileAsync).toHaveBeenCalledWith(object, camera, lights);
  await linking;
  compileAsync.mockImplementationOnce(() => { throw new Error("context lost"); });
  expect(() => pipeline.compileCharacter(object, camera, lights)).toThrow("context lost");
  expect(bound).toBeNull();
  target.dispose();
  pipeline.dispose();
});
