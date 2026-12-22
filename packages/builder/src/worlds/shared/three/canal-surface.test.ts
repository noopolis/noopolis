import {
  Camera, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, Vector3, WebGLRenderTarget, type Vector2, type WebGLRenderer,
} from "three";
import { expect, test } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { MapTile } from "./map-tile.ts";
import type { SceneFrame } from "./scene-frame.ts";
import { TREE_CARD, type TreeFrame } from "./tree-field.ts";
import { trafficInstanceFloats } from "./shader-chunks.ts";
import { eyeCamera } from "../layout/index.ts";
import { AxisCamera } from "./axis-camera.ts";
import { CanalSurface, mirrorProjection } from "./canal-surface.ts";

test("mirrored walls meet the real waterline under perspective and parallel projection", () => {
  const camera = new AxisCamera();
  camera.set(eyeCamera([12, 1, 14], .31, .12, 60, 1280, 800), 1000);
  const level = -.53;
  for (const projection of [camera.projectionMatrix, new Matrix4().makeOrthographic(-20, 20, 15, -15, .1, 100)]) {
    const original = projection.clone(), mirror = mirrorProjection(projection, level, new Matrix4());
    for (const height of [0, 1.65, 7]) {
      const wall = new Vector3(3, level + height, -2).applyMatrix4(mirror);
      const below = new Vector3(3, level - height, -2).applyMatrix4(projection);
      expect(wall.x).toBeCloseTo(below.x);
      expect(-wall.y).toBeCloseTo(below.y);
      expect(wall.z).toBeCloseTo(below.z);
    }
    expect(projection).toEqual(original);
  }
});

test("mirror coordinates span the active scene target, including supersampling and the native canvas", () => {
  const canal = new CanalSurface();
  for (const scene of [new WebGLRenderTarget(3840, 2160), new WebGLRenderTarget(960, 540), null]) {
    let current = scene;
    const renderer = {
      getRenderTarget: () => current,
      setRenderTarget: (target: WebGLRenderTarget | null) => { current = target; },
      getDrawingBufferSize: (out: Vector2) => out.set(1920, 1080),
      render: () => {},
      clear: () => {},
    } as unknown as WebGLRenderer;
    canal.render(renderer, new Camera(), [new Mesh()]);
    expect(current).toBe(scene);
    expect(canal.uniforms.mirrorSize.value.toArray()).toEqual([scene?.width ?? 1920, scene?.height ?? 1080]);
    scene?.dispose();
  }
  canal.dispose();
});

test("only dropped canals allocate depth, with a fixed budget across render ratios and a clean low-tier fallback", t => {
  const tile = new MapTile(0, 0, 0, { flats: new Float32Array(), ground: new Float32Array(21) });
  const canal = new CanalSurface(), camera = new Camera();
  t.onTestFinished(() => { canal.dispose(); pinQuality(null); });
  const frame: SceneFrame = {
    view: eyeCamera([12, 1, 14], .31, .12, 60, 1920, 1080), reach: 100, ratio: 1,
    lighting: { gain: [1, 1, 1], glow: 0 }, base: null, traffic: [], layers: [], atmosphere: null, districts: null,
    backdrop: { tiles: [{ tile, flats: [], facades: [] }], released: [], ghosts: null, sunken: { layer: 0, lift: .83 },
      streetSurface: { waterY: -.53, waterLayer: 0, quayGreen: .2, dutchBrick: true } },
  };
  const renderer = {
    getRenderTarget: () => null, setRenderTarget: () => {}, clear: () => {}, render: () => {},
    getDrawingBufferSize: (out: Vector2) => out.set(1920 * frame.ratio, 1080 * frame.ratio),
  } as unknown as WebGLRenderer;
  const { mirrorDepth, mirrorStrength, canalMirror } = canal.uniforms;
  function paint() {
    if (canal.begin(frame, "current")) canal.render(renderer, camera, [new Mesh()]);
  }
  pinQuality("high");
  paint();
  const at = new InstancedBufferAttribute(Float32Array.of(0, -.53, 0, 1), 4);
  const traffic = new InstancedBufferGeometry().setAttribute("itemAtScale", at);
  expect(canal.reflectsHull(traffic)).toBe(true);
  at.setY(0, .3);
  expect(canal.reflectsHull(traffic)).toBe(false);
  traffic.dispose();
  const depth = mirrorDepth.value;
  expect(depth?.image).toMatchObject({ width: 960, height: 540 });
  frame.ratio = .6;
  paint();
  expect(mirrorDepth.value).toBe(depth);
  expect(mirrorStrength.value).toBe(1);
  pinQuality("medium");
  paint();
  expect(mirrorDepth.value?.image).toMatchObject({ width: 384, height: 216 });
  pinQuality("low");
  paint();
  expect(canal.reflectsBanks).toBe(false);
  expect(mirrorStrength.value).toBe(0);
  expect(canalMirror.value).toBeNull();
  expect(mirrorDepth.value).toBeNull();
  pinQuality("high");
  delete frame.backdrop!.sunken;
  paint();
  expect(canal.reflectsBanks).toBe(false);
  expect(mirrorDepth.value).toBeNull();
  expect(canalMirror.value?.image).toMatchObject({ width: 384, height: 240 });
});

test("the mirror draws each tree once as two triangles, even midway through the mesh transition", () => {
  const mesh = new Float32Array(1800), instances = new Float32Array(3 * trafficInstanceFloats);
  const frame: TreeFrame = {
    day: 150, instances, fading: true,
    source: { cells: [], count: 3, stride: trafficInstanceFloats, instances: () => instances, model: () => mesh },
    groups: [{ model: mesh, trees: Int32Array.of(0, 1), coverage: Uint8Array.of(16, 8) },
      { model: TREE_CARD, trees: Int32Array.of(1, 2), coverage: Uint8Array.of(8, 0) }],
  };
  const canal = new CanalSurface();
  const trees = canal.treeCards(frame);
  expect(trees).toHaveLength(1);
  expect(trees[0]!.instanceCount).toBe(3);
  expect(trees[0]!.getAttribute("position").count).toBe(6);
  expect(canal.treeCards(frame)).toBe(trees);
  expect(canal.treeCards(null)).toHaveLength(0);
  canal.dispose();
});

test("orthographic mirror passes snap clip translation to whole mirror texels and record the UV shift", () => {
  const canal = new CanalSurface();
  let renderedProjection: Matrix4 | null = null;
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    getDrawingBufferSize: (out: Vector2) => out.set(1440, 844),
    render: (_scene: unknown, cam: Camera) => { renderedProjection = cam.projectionMatrix.clone(); },
    clear: () => {},
  } as unknown as WebGLRenderer;
  const camera = new Camera();
  camera.projectionMatrix.makeOrthographic(-20, 20, 15, -15, .1, 100);
  camera.projectionMatrix.elements[12] = 0.0042;
  camera.projectionMatrix.elements[13] = -0.0073;
  canal.render(renderer, camera, [new Mesh()]);
  const shift = canal.uniforms.mirrorShift.value;
  expect(Math.abs(shift.x)).toBeLessThanOrEqual(0.5 / 384 + 1e-9);
  expect(Math.abs(shift.y)).toBeLessThanOrEqual(0.5 / 240 + 1e-9);
  expect(renderedProjection!.elements[12]! * 192).toBeCloseTo(Math.round(renderedProjection!.elements[12]! * 192), 6);
  expect(renderedProjection!.elements[13]! * 120).toBeCloseTo(Math.round(renderedProjection!.elements[13]! * 120), 6);
  const persp = new AxisCamera();
  persp.set(eyeCamera([12, 1, 14], .31, .12, 60, 1280, 800), 1000);
  canal.render(renderer, persp, [new Mesh()]);
  expect(canal.uniforms.mirrorShift.value.toArray()).toEqual([0, 0]);
  canal.dispose();
});
