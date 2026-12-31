import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry, DepthTexture, DirectionalLight, Mesh, RawShaderMaterial, WebGLRenderTarget, type Object3D, type WebGLRenderer } from "three";
import { test, vi } from "vitest";
import type { SceneFrame } from "./scene-frame.ts";
import { AxisCamera } from "./axis-camera.ts";
import { DARK_MS, FREE_MS, keepsStill, REFRESH_MS, StillLayer } from "./still-layer.ts";

const light = () => ({ skyTable: { value: { isTexture: true, version: 0 } }, gain: { value: [1, 1, 1] }, sky: { value: "map" as unknown }, waterClock: { value: 0 } });
const mesh = (uniforms = light()): Mesh => new Mesh(new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(9), 3)), new RawShaderMaterial({ uniforms }));

function stage(t: { onTestFinished(run: () => void): void }, width = 3024, height = 1852) {
  vi.useFakeTimers();
  t.onTestFinished(() => { vi.useRealTimers(); });
  const listeners = new Map<string, () => void>(), target = new WebGLRenderTarget(width, height, { depthTexture: new DepthTexture(width, height) });
  let bound: WebGLRenderTarget | null = target, copies = 0;
  const made = new Set<WebGLRenderTarget>();
  const renderer = {
    domElement: { addEventListener: (name: string, run: () => void) => listeners.set(name, run), removeEventListener: () => {} },
    getRenderTarget: () => bound,
    setRenderTarget: (next: WebGLRenderTarget | null) => { bound = next; if (next && next !== target && !made.has(next)) { made.add(next); next.addEventListener("dispose", () => made.delete(next)); } },
    render: () => { copies++; },
  } as unknown as WebGLRenderer;
  const shared = light(), still = [mesh(shared), mesh(shared)], walker = mesh(), list: Object3D[] = [...still, walker], layer = new StillLayer(renderer), camera = new AxisCamera();
  let exact: unknown[] = [0, 0], now = 0, stood = false;
  /** Draws one frame `ms` later and tells how many objects were drawn. */
  const frame = (ms = 16, keeps = true): number => {
    let drawn = 0;
    now += ms;
    stood = layer.paint(list, still.length, camera, keeps ? exact : null, (objects) => { drawn += objects.length; }, now);
    assert.equal(bound, target, "the frame stays bound for what comes after");
    return drawn;
  };
  /** The same as the renderer asks it, with the light of a patrol. */
  const lit = (lighting: { glow: number; beacons?: Float32Array }, ms = 16): number => frame(ms, !layer.flashes(lighting, now + ms));
  return { frame, lit, camera, light: shared, still, list, layer, made, listeners, pan: () => { exact = [Number(exact[0]) + 1, 0]; }, copies: () => copies, stood: () => stood };
}

test("a resting camera draws only what moves, and the still city again within half a second", (t) => {
  const { frame, light, stood } = stage(t);
  assert.deepEqual([frame(), frame(), frame(), frame()], [3, 3, 1, 1]);
  assert.ok(stood());
  light.waterClock.value += .1;
  assert.equal(frame(), 1, "clocks follow with the next still picture");
  assert.equal(frame(REFRESH_MS), 3);
  assert.equal(frame(), 1);
});

test("every movement of the camera is drawn whole at once, and the memory of the picture waits for the next one", (t) => {
  const { frame, pan, made, stood } = stage(t);
  frame(); frame(); frame();
  const [kept] = made;
  assert.ok(kept);
  for (let i = 0; i < 5; i++) { pan(); assert.equal(frame(), 3); assert.ok(!stood()); }
  assert.deepEqual([frame(), frame()], [3, 1]);
  assert.deepEqual([...made], [kept], "no second one was made");
  pan(); frame(); vi.advanceTimersByTime(FREE_MS);
  assert.equal(made.size, 0, "a long movement gives it back");
});

test("a jump of the light, a new map, another object or another shape draws the city anew at once", (t) => {
  const { frame, light, still } = stage(t);
  const rest = () => { frame(); frame(); assert.equal(frame(), 1); };
  rest(); light.gain.value = [.9, 1, 1]; assert.equal(frame(), 3);
  rest(); light.gain.value = [.899, 1, 1]; assert.equal(frame(), 1, "the slow way of the sun waits its half second");
  light.sky.value = "other"; assert.equal(frame(), 3);
  rest(); light.skyTable.value.version++; assert.equal(frame(), 1, "the sky drifts with the sun");
  light.skyTable.value = { isTexture: true, version: 0 }; assert.equal(frame(), 3, "another sky");
  rest(); still[0]!.geometry = new BufferGeometry(); assert.equal(frame(), 3);
  rest(); still[0]!.geometry.setDrawRange(0, 6); assert.equal(frame(), 3);
  rest(); still[1]!.material = mesh().material; assert.equal(frame(), 3);
});

test("the same eye with another clip depth never reuses the depth of the still city", (t) => {
  const { frame, camera } = stage(t);
  const eye = { w: 1512, h: 982, scale: 2, ox: 0, oy: 0, right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], perspective: { eye: [0, 900, 0], focal: 900, near: 1, far: 5000 } } as const;
  const set = (more: Partial<typeof eye.perspective | { near: number; far: number; focal: number }>, reach = 5000): void => {
    camera.set({ ...eye, perspective: { ...eye.perspective, ...more } } as never, reach);
  };
  for (const change of [{ near: 2 }, { far: 9000 }, { focal: 905 }]) {
    set({}); frame(); frame(); assert.equal(frame(), 1);
    set(change); assert.equal(frame(), 3, JSON.stringify(change));
  }
  const flat = (reach: number): void => { camera.set({ ...eye, perspective: undefined } as never, reach); };
  flat(5000); frame(); frame(); assert.equal(frame(), 1);
  flat(6000); assert.equal(frame(), 3, "reach");
});

test("data changed in place, a moved part and a hidden part are seen", (t) => {
  const { frame, still } = stage(t), rest = () => { frame(); frame(); assert.equal(frame(), 1); };
  rest(); still[0]!.geometry.attributes["position"]!.needsUpdate = true; assert.equal(frame(), 3);
  rest(); still[0]!.geometry.setIndex([0, 1, 2]); assert.equal(frame(), 3);
  rest(); still[0]!.geometry.index!.needsUpdate = true; assert.equal(frame(), 3);
  rest(); still[1]!.matrixWorld.makeTranslation(0, 1, 0); assert.equal(frame(), 3);
  rest(); const part = mesh(); still[1]!.add(part); assert.equal(frame(), 3);
  rest(); part.visible = false; assert.equal(frame(), 3);
});

test("bodies on their seats move and a light shines on both parts", (t) => {
  const { frame, still, list } = stage(t);
  still[0]!.geometry.userData["cabin"] = false;
  assert.deepEqual([frame(), frame(), frame()], [3, 3, 2]);
  still[0]!.geometry.attributes["position"]!.needsUpdate = true;
  assert.equal(frame(), 2, "their rows change in each frame");
  const lamp = new DirectionalLight();
  list.push(lamp);
  assert.deepEqual([frame(), frame(), frame()], [4, 5, 3]);
  lamp.intensity = .5;
  assert.equal(frame(), 4);
});

test("the slow way of the light adds up to a new picture", (t) => {
  const { frame, light } = stage(t);
  frame(); frame();
  let whole = 0;
  for (let i = 0; i < 20; i++) { light.gain.value = [1 - i * .004, 1, 1]; if (frame() === 3) whole++; }
  assert.ok(whole >= 3);
});

test("the kept picture goes without use, with the context, over its size limit and with the layer", (t) => {
  const { frame, made, listeners, layer } = stage(t);
  const rest = () => { frame(); frame(); frame(); assert.equal(made.size, 1); };
  rest(); vi.advanceTimersByTime(FREE_MS); assert.equal(made.size, 0);
  rest(); listeners.get("webglcontextlost")!(); assert.equal(made.size, 0); assert.equal(frame(), 3);
  rest(); assert.equal(frame(16, false), 3); assert.deepEqual([frame(), frame(), frame()], [3, 3, 1], "nothing of before is shown again");
  rest(); layer.dispose(); assert.equal(made.size, 0);
  const large = stage(t, 3456, 2122);
  assert.deepEqual([large.frame(), large.frame(), large.frame(), large.made.size, large.stood()], [3, 3, 3, 0, false]);
});

test("the light of a patrol at night is never kept on a wall, nor missing from one", (t) => {
  const { lit, frame, stood } = stage(t), beacons = new Float32Array(16), night = { glow: .8, beacons };
  const flash = (x: number): void => { beacons.set([x, .7, 40, .05, 0, .1, .9, 0]); };
  frame(); frame(); assert.equal(frame(), 1);
  // It drives along and flashes: every picture is drawn whole, as one without a kept city.
  for (let i = 0; i < 8; i++) { flash(10 + i); assert.equal(lit(night), 3); assert.ok(!stood()); }
  // Dark between two pulses, with the same array set to nothing.
  for (let i = 0; i < 4; i++) { beacons.fill(0); assert.equal(lit(night), 3); assert.ok(!stood()); }
  flash(22); assert.equal(lit(night), 3);
  // It leaves: first drawn whole and dark, then kept so.
  beacons.fill(0);
  let whole = 0;
  while (lit(night) === 3) assert.ok(++whole * 16 <= DARK_MS + 48, "kept again soon");
  assert.ok(whole * 16 >= DARK_MS - 16);
  // The next one comes while a dark city is kept.
  flash(3); assert.equal(lit(night), 3); assert.ok(!stood());
  // By day the light falls on nothing.
  for (let i = 0; i < 3; i++) lit({ glow: 0, beacons }, DARK_MS);
  flash(5); assert.equal(lit({ glow: 0, beacons }), 1);
});

test("only a wide view of a whole city keeps one", () => {
  const frame = { view: { w: 1512, h: 982, scale: 2 }, layers: [], backdrop: { tiles: [{}, {}] } } as unknown as SceneFrame, but = (more: object) => ({ ...frame, ...more }) as SceneFrame;
  assert.ok(keepsStill(frame, false));
  assert.ok(!keepsStill(frame, true));
  assert.ok(!keepsStill(but({ view: { w: 1512, h: 982, scale: 20 } }), false));
  assert.ok(!keepsStill(but({ view: { w: 1512, h: 982, scale: 2, perspective: { eye: [0, 2, 0], focal: 900 } } }), false));
  const colosseum = { alpha: 1, bodies: [], spans: [[0, 9]], version: 3 };
  assert.ok(keepsStill(but({ layers: [colosseum, colosseum] }), false), "a great building that is a model of its own stands as the others do");
  for (const open of [{ alpha: .5 }, { cutHeight: 4 }, { bodies: [{}] }, { version: undefined }, { indoor: true }, { fade: .4 }])
    assert.ok(!keepsStill(but({ layers: [colosseum, { ...colosseum, ...open }] }), false), "cut open: " + JSON.stringify(open));
  assert.ok(!keepsStill(but({ backdrop: { tiles: [{ fade: .5 }] } }), false));
  assert.ok(!keepsStill(but({ backdrop: null }), false));
});
