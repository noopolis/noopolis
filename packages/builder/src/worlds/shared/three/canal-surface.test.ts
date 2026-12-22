import {
  Camera, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, Vector3, WebGLRenderTarget,
  type Material, type Object3D, type Scene, type Vector2, type WebGLRenderer,
} from "three";
import { expect, test } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { MapTile } from "./map-tile.ts";
import type { Occlusion } from "./occlusion.ts";
import type { SceneFrame } from "./scene-frame.ts";
import { TREE_CARD, type TreeFrame } from "./tree-field.ts";
import { trafficInstanceFloats } from "./shader-chunks.ts";
import { eyeCamera } from "../layout/index.ts";
import { AxisCamera } from "./axis-camera.ts";
import { CanalSurface, mirrorProjection, waterPlaneInView } from "./canal-surface.ts";
import { TileOcclusion } from "./tile-occlusion.ts";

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

test("detailed planar water activates only for opted-in cities, caps half-width, throttles low tier to every 2nd frame, and culls past 150 m", t => {
  const tile = new MapTile(1, 0, 0, { flats: new Float32Array(), ground: new Float32Array(21) });
  const emptyTile = new MapTile(1, 0, 0, { flats: new Float32Array() });
  const canal = new CanalSurface(), camera = new Camera();
  t.onTestFinished(() => { canal.dispose(); pinQuality(null); });
  const renderer = {
    getRenderTarget: () => null, setRenderTarget: () => {}, clear: () => {}, render: () => {},
    getDrawingBufferSize: (out: Vector2) => out.set(1920, 1080),
  } as unknown as WebGLRenderer;

  const baseFrame = (planarWater: boolean, withWater = true): SceneFrame => ({
    view: eyeCamera([10, 1, 10], 0, 0, 50, 2400, 1350), reach: 100, ratio: 1,
    lighting: { gain: [1, 1, 1], glow: 0 }, base: null, traffic: [], layers: [], atmosphere: null, districts: null,
    backdrop: {
      tiles: [{ tile: withWater ? tile : emptyTile, flats: [], facades: [] }],
      released: [], ghosts: null, sunken: { layer: 0, lift: .83 },
      streetSurface: { waterY: -.53, waterLayer: 0, quayGreen: .2, dutchBrick: true, ...(planarWater && { planarWater: true }) },
    },
  });

  pinQuality("high");
  // Non-opted-in city stays off in Detailed look (0 changed pixels).
  expect(canal.begin(baseFrame(false), "detailed")).toBe(false);
  expect(canal.uniforms.planarWater.value).toBe(false);
  expect(canal.uniforms.streetFinish.value).toBe(false);

  // Opted-in city skips mirror when no water tile is visible.
  expect(canal.begin(baseFrame(true, false), "detailed")).toBe(false);
  expect(canal.uniforms.mirrorStrength.value).toBe(0);

  // Desktop half-width caps at 960 px, allocates depth texture, and keeps streetFinish off.
  expect(canal.begin(baseFrame(true), "detailed")).toBe(true);
  expect(canal.uniforms.planarWater.value).toBe(true);
  expect(canal.uniforms.streetFinish.value).toBe(false);
  expect(canal.uniforms.waterNormal.value).not.toBeNull();
  canal.render(renderer, camera, [new Mesh()]);
  expect(canal.uniforms.mirrorDepth.value?.image).toMatchObject({ width: 960, height: 540 });

  // 150 m (62.5 u) tile & level<3 culling.
  expect(canal.withinReflectRange({ x: 20, y: 0, z: 20, dx: 10, dy: 1, dz: 10 }, 2)).toBe(true);
  expect(canal.withinReflectRange({ x: 20, y: 0, z: 20, dx: 10, dy: 1, dz: 10 }, 3)).toBe(false);
  expect(canal.withinReflectRange({ x: 100, y: 0, z: 100, dx: 10, dy: 1, dz: 10 }, 2)).toBe(false);

  // Moored hulls of one model go in together once one of them lies in range; what stands on the quay stays out.
  const moored = (room: number, ...xs: number[]): InstancedBufferGeometry => {
    const places = new InstancedBufferAttribute(Float32Array.from(xs.flatMap((x) => [x, -.53, 20, 1])), 4), rooms = new InstancedBufferAttribute(new Float32Array(xs.length).fill(room), 1);
    return Object.assign(new InstancedBufferGeometry().setAttribute("itemAtScale", places).setAttribute("itemRoom", rooms), { instanceCount: xs.length });
  };
  expect([moored(32, 200, 20), moored(32, 200), moored(24, 20)].map((hulls) => canal.reflectsMoored(hulls))).toEqual([true, false, false]);

  // Tree cards stay cached across frames (no CPU/GPU rebuild while moving).
  const instances = new Float32Array(2 * trafficInstanceFloats);
  instances[0] = 20; instances[2] = 20;
  instances[trafficInstanceFloats] = 120; instances[trafficInstanceFloats + 2] = 120;
  const treeFrame: TreeFrame = {
    day: 195, instances, fading: false,
    source: { cells: [], count: 2, stride: trafficInstanceFloats, instances: () => instances, model: () => new Float32Array(18) },
    groups: [{ model: TREE_CARD, trees: Int32Array.of(0, 1), coverage: Uint8Array.of(16, 16) }],
  };
  const cards = canal.treeCards(treeFrame);
  expect(cards).toHaveLength(1);
  expect(cards[0]!.instanceCount).toBe(2);
  expect(canal.treeCards(treeFrame)).toBe(cards);

  // Low/phone tier caps at quarter width (max 320 px), skips alternate frames without queuing banks/trees,
  // and keeps the previous render's mirrorProject intact so reflections never flash or swim.
  pinQuality("low");
  const persp = new AxisCamera();
  persp.set(baseFrame(true).view, 100);
  expect(canal.begin(baseFrame(true), "detailed", { nowMs: 100 })).toBe(true);
  expect(canal.reflectsBanks).toBe(true);
  canal.render(renderer, persp, [new Mesh()]);
  const renderedProj = canal.uniforms.mirrorProject.value.clone();
  expect(canal.uniforms.mirrorDepth.value?.image).toMatchObject({ width: 320, height: 180 });
  expect(canal.begin(baseFrame(true), "detailed", { nowMs: 116 })).toBe(false);
  expect(canal.reflectsBanks).toBe(false);
  expect(canal.uniforms.mirrorStrength.value).toBe(1);
  expect(canal.uniforms.canalMirror.value).not.toBeNull();
  expect(canal.uniforms.mirrorProject.value).toEqual(renderedProj);
  expect(canal.begin(baseFrame(true), "detailed", { nowMs: 133 })).toBe(true);
  expect(canal.reflectsBanks).toBe(true);
});

test("planar mirror culls water-free views (looking up, facing away) and draws a new one at every step", t => {
  // Single water triangle centered at (10, -0.53, -15) so eye at (10, 1, 10) facing -Z sees it, facing +Z or looking up does not.
  const waterGround = Float32Array.of(
    5, -0.53, -20, 0.2, 0.3, 0.4, 0,
    15, -0.53, -20, 0.2, 0.3, 0.4, 0,
    10, -0.53, -10, 0.2, 0.3, 0.4, 0,
  );
  const waterTile = new MapTile(1, 0, 0, { flats: new Float32Array(), ground: waterGround });
  const visibility = new TileOcclusion();
  const taken = waterTile.take()!;
  visibility.capture(waterTile, taken, 0);

  const canal = new CanalSurface();
  const camera = new AxisCamera();
  t.onTestFinished(() => { canal.dispose(); pinQuality(null); });
  pinQuality("high");
  const renderer = {
    getRenderTarget: () => null, setRenderTarget: () => {}, clear: () => {}, render: () => {},
    getDrawingBufferSize: (out: Vector2) => out.set(1440, 900),
  } as unknown as WebGLRenderer;

  const makeFrame = (eye: [number, number, number], yaw: number, tilt: number): SceneFrame => ({
    view: eyeCamera(eye, yaw, tilt, 50, 1440, 900), reach: 200, ratio: 1,
    lighting: { gain: [1, 1, 1], glow: 0 }, base: null, traffic: [], layers: [], atmosphere: null, districts: null,
    backdrop: {
      tiles: [{ tile: waterTile, flats: [], facades: [] }],
      released: [], ghosts: null, sunken: { layer: 0, lift: .83 },
      streetSurface: { waterY: -.53, waterLayer: 0, quayGreen: .2, dutchBrick: true, planarWater: true },
    },
  });

  // Looking up (+0.65 rad > 25 deg half-FOV): water plane is outside frustum -> 0 draws.
  const lookUp = makeFrame([10, 1, 10], 0, -0.65);
  camera.set(lookUp.view, 200);
  expect(waterPlaneInView(lookUp.view, -0.53)).toBe(false);
  expect(canal.begin(lookUp, "detailed", { waterInView: () => visibility.waterInView(lookUp, camera.projectionMatrix) })).toBe(false);

  // Facing away from canal (yaw = Math.PI looks toward +Z while water is at z = -15): frustum culls water tile -> 0 draws.
  const facingAway = makeFrame([10, 1, 10], Math.PI, 0);
  camera.set(facingAway.view, 200);
  expect(canal.begin(facingAway, "detailed", { waterInView: () => visibility.waterInView(facingAway, camera.projectionMatrix) })).toBe(false);

  // Facing the canal (yaw = 0 looks toward -Z): water tile is visible -> draws mirror.
  const facingWater = makeFrame([10, 1, 10], 0, 0);
  camera.set(facingWater.view, 200);
  expect(waterPlaneInView(facingWater.view, -0.53)).toBe(true);
  expect(canal.begin(facingWater, "detailed", { waterInView: () => visibility.waterInView(facingWater, camera.projectionMatrix), nowMs: 1000 })).toBe(true);
  expect(canal.withinReflectRange({ x: 55, y: 0, z: 10, dx: 5, dy: 1, dz: 5 }, 2)).toBe(true); // 40 u to its near side
  canal.render(renderer, camera, [new Mesh()]);

  // The nearest water shifts when the eye steps aside, so an old mirror would shake: every step draws a new one,
  // on a phone as well, even at 1 cm a frame and while a tile uploads.
  let z = 10;
  for (const tier of ["high", "low"] as const) {
    pinQuality(tier);
    for (let i = 0; i < 4; i++) {
      const step = makeFrame([10, 1, z -= .004], 0, 0);
      camera.set(step.view, 200);
      expect(canal.begin(step, "detailed", { defer: i === 2, nowMs: 1016 + i * 16 })).toBe(true);
      canal.render(renderer, camera, [new Mesh()]);
    }
  }
  // An eye that only turns keeps its place: the old mirror stays right, so a turn draws every second one.
  pinQuality("high");
  const turned: boolean[] = [];
  for (let i = 0; i < 6; i++) {
    const turn = makeFrame([10, 1, z], i * .01, 0);
    camera.set(turn.view, 200);
    turned.push(canal.begin(turn, "detailed", { nowMs: 1200 + i * 16 }));
    if (turned.at(-1)) canal.render(renderer, camera, [new Mesh()]);
    expect(canal.uniforms.mirrorStrength.value).toBe(1);
  }
  expect(turned.slice(2).filter(Boolean)).toHaveLength(2);
  expect(canal.withinReflectRange({ x: 55, y: 0, z: 10, dx: 5, dy: 1, dz: 5 }, 2)).toBe(true);
  // Bounds hold the centre and half the size: the viewer stands inside this large tile, so its quay wall must reflect.
  expect(canal.withinReflectRange({ x: 10, y: 0, z: 100, dx: 100, dy: 1, dz: 95 }, 2)).toBe(true);

  // At rest, a tile upload reuses the mirror without queuing banks.
  const rest = makeFrame([10, 1, z], .05, 0);
  camera.set(rest.view, 200);
  for (let i = 0; i < 2; i++) expect(canal.begin(rest, "detailed", { defer: true, nowMs: 1300 + i * 16 })).toBe(false);
  expect(canal.reflectsBanks).toBe(false);
});

test("water that no pixel shows costs no mirror, and its reflection fades in when it comes out", t => {
  const canal = new CanalSurface(), camera = new AxisCamera();
  t.onTestFinished(() => { canal.dispose(); pinQuality(null); });
  pinQuality("high");
  const tile = new MapTile(1, 0, 0, { flats: new Float32Array(), ground: new Float32Array(21) });
  const view = eyeCamera([10, 1, 10], 0, 0, 50, 1440, 900);
  const frame: SceneFrame = {
    view, reach: 200, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0 }, base: null, traffic: [], layers: [], atmosphere: null, districts: null,
    backdrop: { tiles: [{ tile, flats: [], facades: [] }], released: [], ghosts: null, sunken: { layer: 0, lift: .83 },
      streetSurface: { waterY: -.53, waterLayer: 0, quayGreen: .2, dutchBrick: true, planarWater: true } },
  };
  camera.set(view, 200);
  // The card reports if a pixel of the water passed the finished depth, one frame later.
  let shows = false, asked = 0, inside = 0, answered = false;
  const gl = {
    ANY_SAMPLES_PASSED: 1, QUERY_RESULT_AVAILABLE: 2, QUERY_RESULT: 3,
    createQuery: () => ({}), deleteQuery: () => {}, beginQuery: () => { asked++; inside = 1; }, endQuery: () => { inside = 0; answered = shows; },
    getQueryParameter: (_: unknown, what: number) => what === 2 || answered,
  };
  const drawn: { colour: boolean; counted: number }[] = [];
  const water = new Mesh(), house = new Mesh();
  const renderer = {
    getRenderTarget: () => null, setRenderTarget: () => {}, clear: () => {}, getContext: () => gl,
    getDrawingBufferSize: (out: Vector2) => out.set(1440, 900),
    render: (scene: Scene) => { if (scene.children.includes(water)) drawn.push({ colour: (water.material as Material).colorWrite, counted: inside }); },
  } as unknown as WebGLRenderer;
  let now = 1000;
  function paint(): { mirror: boolean; early: boolean; strength: number } {
    const mirror = canal.begin(frame, "detailed", { waterInView: () => true, nowMs: now += 16 }), list: Object3D[] = [house];
    drawn.length = 0;
    canal.water.hold(list, () => list.push(water));
    canal.render(renderer, camera, mirror ? [house] : []);
    canal.water.count(renderer, camera);
    return { mirror, early: list.includes(water), strength: canal.uniforms.mirrorStrength.value };
  }
  // A new view counts as seen until its answer is in. The count paints nothing over the water.
  expect(paint()).toEqual({ mirror: true, early: true, strength: 1 });
  expect(drawn).toEqual([{ colour: false, counted: 1 }]);
  // Hidden: no mirror. The water draws once, last, and that draw is the count.
  for (let i = 0; i < 12; i++) {
    expect(paint()).toEqual({ mirror: false, early: false, strength: 0 });
    expect(drawn).toEqual([{ colour: true, counted: 1 }]);
  }
  expect(asked).toBe(13);
  // It comes out from behind a tree: small even steps up to the full reflection.
  shows = true;
  paint();
  const strengths = Array.from({ length: 12 }, () => paint().strength);
  expect(strengths[0]).toBeGreaterThan(0);
  strengths.reduce((a, b) => { expect(b - a).toBeGreaterThanOrEqual(0); expect(b - a).toBeLessThan(.34); return b; }, 0);
  expect(strengths.at(-1)).toBe(1);
});

test("wide water mirrors the far tiles the eye sees, and a high view keeps to 150 m", () => {
  const canal = new CanalSurface();
  const far = { x: 100, y: 5, z: 0, dx: 10, dy: 5, dz: 10 }, eye = (hidden: boolean): Occlusion => ({ hidden: () => hidden }) as unknown as Occlusion;
  const at = (y: number): void => {
    canal.begin({ view: eyeCamera([0, y, 0], 0, 0, 50, 1440, 900), backdrop: { tiles: [], streetSurface: { waterY: -.53, waterLayer: 0, planarWater: true } } } as unknown as SceneFrame, "detailed");
  };
  at(1);
  expect(canal.withinReflectRange(far, 3)).toBe(false);
  expect(canal.withinReflectRange(far, 3, eye(true))).toBe(false);
  expect(canal.withinReflectRange(far, 3, eye(false))).toBe(true);
  expect(canal.withinReflectRange({ ...far, x: 300 }, 3, eye(false))).toBe(false);
  at(25);
  expect(canal.withinReflectRange(far, 3, eye(false))).toBe(false);
  canal.dispose();
});

test("a long diagonal canal counts as water only where it really lies", () => {
  const canal = new MapTile(1, 0, 0, { flats: new Float32Array(), ground: Float32Array.of(
    -40, -.53, -40, .2, .3, .4, 0,
    40, -.53, 40, .2, .3, .4, 0,
    43, -.53, 40, .2, .3, .4, 0,
  ) });
  const visibility = new TileOcclusion(), camera = new AxisCamera();
  visibility.capture(canal, canal.take()!, 0);
  const sees = (yaw: number): boolean => {
    const view = eyeCamera([14, 1, -14], yaw, 0, 50, 1440, 900);
    camera.set(view, 200);
    return visibility.waterInView({ view, backdrop: { tiles: [{ tile: canal, flats: [], facades: [] }], released: [], ghosts: null } } as unknown as SceneFrame, camera.projectionMatrix);
  };
  expect(sees(-Math.PI / 4)).toBe(false); // Away from the canal, still inside the bounds of its triangle.
  expect(sees(Math.PI * 3 / 4)).toBe(true); // Toward the canal.
});
