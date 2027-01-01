import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import { BufferGeometry, InstancedBufferGeometry, RawShaderMaterial, Texture, Vector4, type Mesh, type Scene, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { pinQuality } from "../../core/index.ts";
import { eyeCamera, screenToPlane, type AxisView, cityLighting, dayOfYear } from "../layout/index.ts";
import { SunShadowPass, type ShadowCaster } from "./sun-shadow-pass.ts";
import { TreeLayer } from "./tree-material.ts";
import { TREE_CARD, type TreeFrame } from "./tree-field.ts";
import { trafficInstanceFloats } from "./shader-chunks.ts";
import { InstanceOcclusion } from "./instance-occlusion.ts";
import { Occlusion } from "./occlusion.ts";

vi.mock("./tree-atlas.ts", () => ({ loadTreeAtlas: async () => new Texture() }));

interface StubRenderer {
  renderer: WebGLRenderer;
  renders: number;
  clears: number;
  lastTarget: WebGLRenderTarget | null;
  lastScene: Scene | null;
}

function makeStubRenderer(): StubRenderer {
  let current: WebGLRenderTarget | null = null;
  const stub: StubRenderer = {
    renders: 0,
    clears: 0,
    lastTarget: null,
    lastScene: null,
    renderer: null as unknown as WebGLRenderer,
  };
  stub.renderer = {
    domElement: new EventTarget(),
    getRenderTarget: () => current,
    setRenderTarget(target: WebGLRenderTarget | null) {
      current = target;
      if (target) stub.lastTarget = target;
    },
    clearDepth() {
      stub.clears++;
    },
    render(scene: Scene) {
      stub.renders++;
      stub.lastScene = scene;
    },
  } as unknown as WebGLRenderer;
  return stub;
}

// Simple isometric-like orthographic AxisView looking south-down onto the origin.
function makeView(scale = 8, w = 1280, h = 800): AxisView {
  return {
    w,
    h,
    scale,
    ox: w * 0.5,
    oy: h * 0.5,
    right: [1, 0, 0],
    down: [0, -0.6, 0.8],
    front: [0, 0.8, 0.6],
  };
}

function clearDawnSun() {
  const light = cityLighting(
    { minute: 480, light: 0.85 },
    { cloud: 0.05, sun: 0.95, rain: 0 },
    { lat: 52.3731, lon: 4.8929, dayOfYear: dayOfYear(2026, 4, 15), timeZone: "Europe/Amsterdam" },
  );
  assert.ok(light.sun);
  return light.sun;
}

function makeCaster(instanced = false): ShadowCaster {
  return { geometry: new BufferGeometry(), instanced };
}

afterEach(() => {
  pinQuality(null);
});

describe("SunShadowPass", () => {
  test("a tree hidden from the camera still casts its cutout shadow and reappears on reveal", () => {
    pinQuality("high");
    const stub = makeStubRenderer(), pass = new SunShadowPass(stub.renderer);
    const material = new RawShaderMaterial(), layer = new TreeLayer(material);
    const visibility = new InstanceOcclusion(), view = eyeCamera([0, 2, 0], 0, 0, 70, 800, 450);
    layer.visibility = visibility;
    const instances = new Float32Array(trafficInstanceFloats);
    instances.set([0, 2, -10, 1, 1, 0, .6, 0, 0, 0, 8, 1, 1, .3]);
    instances[24] = 1;
    const frame: TreeFrame = {
      source: { cells: [], count: 1, stride: trafficInstanceFloats, model: () => TREE_CARD, instances: () => instances },
      day: 190, instances, fading: false, groups: [{ model: TREE_CARD, trees: new Int32Array([0]) }],
    };
    for (const hidden of [true, false]) {
      visibility.active = new Occlusion();
      visibility.active.begin(view, 100);
      if (hidden) visibility.active.wall(new Float32Array([-4, -5, 0, 5, 4, -5, 0, 5]), 0);
      const casters: ShadowCaster[] = [];
      let draws = 0;
      layer.emit(stub.renderer, frame, () => { draws++; }, casters);
      assert.equal(draws, hidden ? 0 : 1);
      assert.equal(casters.length, 1);
      const geometry = casters[0]!.geometry;
      assert.ok(geometry instanceof InstancedBufferGeometry);
      assert.equal(geometry.instanceCount, 1);
      pass.render(clearDawnSun(), view, 100, casters, String(hidden));
      const caster = stub.lastScene!.children[0] as Mesh;
      assert.equal(caster.material, layer.depth);
      assert.ok(caster.visible);
      visibility.afterShadows();
      assert.equal(geometry.instanceCount, draws);
    }
    layer.dispose();
    material.dispose();
    pass.dispose();
  });

  test("only drops casters wholly outside the light, then restores them on reentry", () => {
    pinQuality("high");
    const stub = makeStubRenderer(), pass = new SunShadowPass(stub.renderer);
    const bounds = { x: 10000, y: 1, z: 0, dx: 1, dy: 1, dz: 1 };
    const casters = [{ ...makeCaster(), bounds }, { ...makeCaster(), bounds: { ...bounds, dx: 10001 } }, makeCaster(true)];
    pass.render(clearDawnSun(), makeView(), 400, casters, "away");
    assert.deepEqual(stub.lastScene!.children.map(mesh => mesh.visible), [false, true, true]);
    bounds.x = 0;
    pass.render(clearDawnSun(), makeView(), 400, casters, "home");
    assert.deepEqual(stub.lastScene!.children.map(mesh => mesh.visible), [true, true, true]);
    pass.dispose();
  });

  test("a street view looking above the horizon keeps the nearby paving and galleries in the shadow map", () => {
    pinQuality("high");
    const pass = new SunShadowPass(makeStubRenderer().renderer);
    const view = eyeCamera([2220.8, 1.25, 1447], -1.79, -.08, 60, 1280, 800);
    pass.render(clearDawnSun(), view, 4000, [makeCaster()], "caminito");
    for (const x of [2221, 2231, 2242]) for (const y of [0, 3]) for (const z of [1447, 1452]) {
      const clip = new Vector4(x, y, z, 1).applyMatrix4(pass.uniforms.sunLightMatrix.value);
      assert.ok(Math.max(Math.abs(clip.x), Math.abs(clip.y), Math.abs(clip.z)) < 1);
    }
    pass.dispose();
  });

  test("scales shadow map size, PCF mode and close-up traffic casters by quality tier", () => {
    const sun = clearDawnSun();
    const closeView = makeView(8); // across = 160 <= 320
    const farView = makeView(2); // across = 640 > 320
    const caster = makeCaster(false);

    pinQuality("high");
    const highStub = makeStubRenderer();
    const highPass = new SunShadowPass(highStub.renderer);
    assert.equal(highPass.wantsTrafficCasters(closeView, sun), true);
    assert.equal(highPass.wantsTrafficCasters(farView, sun), false);
    highPass.render(sun, closeView, 200, [caster], "tile-1");
    assert.equal(highStub.renders, 1);
    assert.equal(highStub.lastTarget?.width, 2048);
    assert.equal(highPass.uniforms.sunShadowParams.value[0], 1);
    assert.equal(highPass.uniforms.sunShadowParams.value[1], 1 / 2048);
    assert.equal(highPass.uniforms.sunShadowParams.value[2], 1);
    highPass.dispose();

    pinQuality("medium");
    const medStub = makeStubRenderer();
    const medPass = new SunShadowPass(medStub.renderer);
    assert.equal(medPass.wantsTrafficCasters(closeView, sun), false);
    medPass.render(sun, closeView, 200, [caster], "tile-1");
    assert.equal(medStub.renders, 1);
    assert.equal(medStub.lastTarget?.width, 1024);
    assert.equal(medPass.uniforms.sunShadowParams.value[0], 1);
    assert.equal(medPass.uniforms.sunShadowParams.value[1], 1 / 1024);
    assert.equal(medPass.uniforms.sunShadowParams.value[2], 0);
    medPass.dispose();

    pinQuality("low");
    const lowStub = makeStubRenderer();
    const lowPass = new SunShadowPass(lowStub.renderer);
    assert.equal(lowPass.wantsTrafficCasters(closeView, sun), false);
    lowPass.prepare();
    lowPass.render(sun, closeView, 200, [caster], "tile-1");
    assert.equal(lowStub.renders, 0);
    assert.equal(lowStub.lastTarget, null);
    assert.equal(lowPass.uniforms.sunShadowParams.value[0], 0);
    lowPass.dispose();
  });

  test("fits viewport corners into NDC [-1, 1] and orders up-sun heights closer to the light", () => {
    pinQuality("high");
    const stub = makeStubRenderer();
    const pass = new SunShadowPass(stub.renderer);
    const sun = clearDawnSun();
    const view = makeView(6);
    pass.render(sun, view, 240, [makeCaster(false)], "tile-1");

    const m = pass.uniforms.sunLightMatrix.value;
    for (const [sx, sy] of [[0, 0], [view.w, 0], [view.w, view.h], [0, view.h]] as const) {
      const [gx, gy, gz] = screenToPlane(view, sx, sy, 0);
      const p = new Vector4(gx, gy, gz, 1).applyMatrix4(m);
      assert.ok(p.x >= -1.01 && p.x <= 1.01, `corner x out of shadow frustum: ${p.x}`);
      assert.ok(p.y >= -1.01 && p.y <= 1.01, `corner y out of shadow frustum: ${p.y}`);
      assert.ok(p.z >= -1.01 && p.z <= 1.01, `corner z out of shadow frustum: ${p.z}`);
    }

    // A roof point shifted up along shadowDirection must have smaller NDC z than the ground beneath it.
    const [cx, , cz] = screenToPlane(view, view.w * 0.5, view.h * 0.5, 0);
    const [dx, dy, dz] = sun.shadowDirection;
    const groundClip = new Vector4(cx, 0, cz, 1).applyMatrix4(m);
    const upSunClip = new Vector4(cx + dx * 20, dy * 20, cz + dz * 20, 1).applyMatrix4(m);
    assert.ok(upSunClip.z < groundClip.z, `up-sun roof (${upSunClip.z}) must be closer than ground (${groundClip.z})`);
    pass.dispose();
  });

  test("caches static shadow maps, re-renders for instanced casters, pools meshes and honours deferral", () => {
    pinQuality("high");
    const stub = makeStubRenderer();
    const pass = new SunShadowPass(stub.renderer);
    const sun = clearDawnSun();
    const view = makeView(8);
    const b1 = makeCaster(false), b2 = makeCaster(false), robot = makeCaster(true);

    // Deferred first frame skips render and flags pending().
    pass.render(sun, view, 200, [b1], "sig-1", true);
    assert.equal(stub.renders, 0);
    assert.equal(pass.pending(), true);
    assert.equal(pass.uniforms.sunShadowParams.value[0], 0);

    // Normal render draws shadow map and clears pending().
    pass.render(sun, view, 200, [b1, b2], "sig-2", false);
    assert.equal(stub.renders, 1);
    assert.equal(pass.pending(), false);
    assert.equal(stub.lastScene?.children.length, 2);
    assert.equal(stub.lastScene?.children.filter((c) => c.visible).length, 2);

    // Identical static inputs hit the cache (zero extra renders).
    pass.render(sun, view, 200, [b1, b2], "sig-2", false);
    assert.equal(stub.renders, 1);

    // Deferred frame after first render preserves active shadow map (mode 1) and flags pending().
    pass.render(sun, view, 200, [b1], "sig-1", true);
    assert.equal(stub.renders, 1);
    assert.equal(pass.pending(), true);
    assert.equal(pass.uniforms.sunShadowParams.value[0], 1);

    // Shrinking caster count hides pooled mesh instead of removing it from the scene.
    pass.render(sun, view, 200, [b1], "sig-1", false);
    assert.equal(stub.renders, 2);
    assert.equal(stub.lastScene?.children.length, 2);
    assert.equal(stub.lastScene?.children.filter((c) => c.visible).length, 1);

    // Instanced traffic casters assign the instanced material and re-render every frame.
    const [staticMat, instancedMat] = pass.materials();
    pass.render(sun, view, 200, [b1, robot], "sig-inst", false);
    assert.equal(stub.renders, 3);
    assert.equal((stub.lastScene?.children[0] as Mesh).material, staticMat);
    assert.equal((stub.lastScene?.children[1] as Mesh).material, instancedMat);
    pass.render(sun, view, 200, [b1, robot], "sig-inst", false);
    assert.equal(stub.renders, 4);

    // Still instanced casters (trees) take the instanced material but are cached like static ones.
    const trees = { ...makeCaster(true), still: true };
    pass.render(sun, view, 200, [b1, trees], "sig-trees", false);
    assert.equal(stub.renders, 5);
    assert.equal((stub.lastScene?.children[1] as Mesh).material, instancedMat);
    pass.render(sun, view, 200, [b1, trees], "sig-trees", false);
    assert.equal(stub.renders, 5);

    // Legacy mode (no sun) and dark night (shadowStrength 0) disable shadow sampling without rendering.
    pass.render(undefined, view, 200, [b1], "sig-1");
    assert.equal(pass.uniforms.sunShadowParams.value[0], -1);
    assert.equal(stub.renders, 5);

    pass.render({ ...sun, shadowStrength: 0 }, view, 200, [b1], "sig-1");
    assert.equal(pass.uniforms.sunShadowParams.value[0], 0);
    assert.equal(stub.renders, 5);

    pass.dispose();
  });
});

test("cached static depth is always sampled with the same projection that wrote it", () => {
  pinQuality("high");
  const stub = makeStubRenderer(), pass = new SunShadowPass(stub.renderer);
  const view = makeView(55), sun = clearDawnSun(), casters = [makeCaster()];
  pass.render(sun, view, 400, casters, "wall");
  const drawn = pass.uniforms.sunLightMatrix.value.clone();
  pass.render(sun, { ...view, ox: view.ox + .1 }, 400, casters, "wall");
  assert.equal(stub.renders, 1, "sub-texel pans reuse the static map");
  assert.ok(drawn.equals(pass.uniforms.sunLightMatrix.value), "no depth drift within a cache cell");
  pass.dispose();
});

test("reuses static shadow map across small yaw sway inside the covered frustum and re-renders on zoom-in", () => {
  pinQuality("medium");
  const stub = makeStubRenderer(), pass = new SunShadowPass(stub.renderer);
  const sun = clearDawnSun(), casters = [makeCaster()];
  const yawed = (yaw: number, scale = 0.25): AxisView => {
    const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(0.72), st = Math.sin(0.72);
    return { w: 390, h: 844, scale, ox: 195, oy: 422, right: [c, 0, -s], down: [s * st, -ct, c * st], front: [s * ct, st, c * ct] };
  };
  pass.render(sun, yawed(0), 2000, casters, "city");
  assert.equal(stub.renders, 1);
  const drawn = pass.uniforms.sunLightMatrix.value.clone();
  for (let i = 1; i <= 10; i++) pass.render(sun, yawed(0.03 * Math.sin(i / 3)), 2000, casters, "city");
  assert.equal(stub.renders, 1, "gentle yaw sway within the shadow margin reuses the static shadow map");
  assert.ok(drawn.equals(pass.uniforms.sunLightMatrix.value));
  pass.render(sun, yawed(0, 1.5), 2000, casters, "city");
  assert.equal(stub.renders, 2, "zooming in tightens and re-renders the shadow map");
  pass.dispose();
});

test("reuses overview shadow map across sub-texel live sun drift when look is automatic, not when pinned", () => {
  pinQuality("medium");
  const prevLoc = globalThis.location, prevStor = globalThis.localStorage;
  const view = makeView(0.25, 390, 844), sun = clearDawnSun(), casters = [makeCaster()];
  const [dx, dy, dz] = sun.shadowDirection;
  const drifted = { ...sun, shadowDirection: [dx + 0.002, dy, dz - 0.002] as [number, number, number] };
  try {
    Object.defineProperty(globalThis, "location", { value: { search: "" }, configurable: true });
    Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null, setItem() {}, removeItem() {} }, configurable: true });
    const autoStub = makeStubRenderer(), autoPass = new SunShadowPass(autoStub.renderer);
    autoPass.render(sun, view, 2000, casters, "city");
    autoPass.render(drifted, view, 2000, casters, "city");
    assert.equal(autoStub.renders, 1, "automatic overview ignores sub-texel live sun drift");
    autoPass.dispose();

    Object.defineProperty(globalThis, "location", { value: { search: "?look=current" }, configurable: true });
    const pinStub = makeStubRenderer(), pinPass = new SunShadowPass(pinStub.renderer);
    pinPass.render(sun, view, 2000, casters, "city");
    pinPass.render(drifted, view, 2000, casters, "city");
    assert.equal(pinStub.renders, 2, "pinned look re-renders on any sun angle change");
    pinPass.dispose();
  } finally {
    Object.defineProperty(globalThis, "location", { value: prevLoc, configurable: true });
    Object.defineProperty(globalThis, "localStorage", { value: prevStor, configurable: true });
  }
});

test("automatic phone medium tier keeps soft PCF shadow filtering at medium shadow map size", () => {
  pinQuality("medium");
  const prevLoc = globalThis.location, prevStor = globalThis.localStorage;
  const view = makeView(8, 390, 844), sun = clearDawnSun(), casters = [makeCaster()];
  try {
    Object.defineProperty(globalThis, "location", { value: { search: "" }, configurable: true });
    Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null, setItem() {}, removeItem() {} }, configurable: true });
    const autoStub = makeStubRenderer(), autoPass = new SunShadowPass(autoStub.renderer);
    autoPass.render(sun, view, 200, casters, "phone-auto");
    assert.equal(autoStub.lastTarget?.width, 1024);
    assert.equal(autoPass.uniforms.sunShadowParams.value[2], 1, "automatic medium tier keeps soft PCF shadow filter");
    autoPass.dispose();

    Object.defineProperty(globalThis, "location", { value: { search: "?look=current" }, configurable: true });
    const curStub = makeStubRenderer(), curPass = new SunShadowPass(curStub.renderer);
    curPass.render(sun, view, 200, casters, "phone-current");
    assert.equal(curStub.lastTarget?.width, 1024);
    assert.equal(curPass.uniforms.sunShadowParams.value[2], 0, "explicit current look on medium tier keeps single-tap shadows");
    curPass.dispose();
  } finally {
    Object.defineProperty(globalThis, "location", { value: prevLoc, configurable: true });
    Object.defineProperty(globalThis, "localStorage", { value: prevStor, configurable: true });
  }
});

test("a phone that turns on the street draws the shadows of still things a few times a second, not in each frame", () => {
  const view = (yaw: number): AxisView => {
    const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(0.72), st = Math.sin(0.72);
    return { w: 390, h: 844, scale: 3, ox: 195, oy: 422, right: [c, 0, -s], down: [s * st, -ct, c * st], front: [s * ct, st, c * ct] };
  };
  const sun = clearDawnSun(), casters = [makeCaster()];
  let now = 1000;
  vi.stubGlobal("location", { search: "" }); vi.stubGlobal("localStorage", { getItem: () => null, setItem() {}, removeItem() {} });
  vi.stubGlobal("innerWidth", 390); vi.stubGlobal("navigator", { maxTouchPoints: 5, hardwareConcurrency: 8, deviceMemory: 8 });
  const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
  pinQuality("medium");
  const stub = makeStubRenderer(), pass = new SunShadowPass(stub.renderer);
  try {
    // Trees come into view and leave it on the turn, so that the casters change in each of the 60 frames of a second.
    for (let i = 0; i < 60; i++, now += 1000 / 60) pass.render(sun, view(0.002 * Math.sin(i / 3)), 200, casters, "street" + i);
    assert.ok(stub.renders >= 3 && stub.renders <= 5, `${stub.renders} draws of the map`);
    assert.ok(pass.pending(), "what came into view last is still drawn when the camera rests");
    now += 300;
    pass.render(sun, view(0), 200, casters, "street59");
    pass.render(sun, view(0), 200, casters, "street59");
    assert.ok(!pass.pending());
    vi.stubGlobal("innerWidth", 1440); vi.stubGlobal("navigator", { maxTouchPoints: 0 });
    const before = stub.renders;
    for (let i = 0; i < 10; i++) pass.render(sun, view(0), 200, casters, "desk" + i);
    assert.equal(stub.renders - before, 10, "a computer draws each change at once");
  } finally { pass.dispose(); clock.mockRestore(); pinQuality(null); vi.unstubAllGlobals(); }
});
