// The groups of draws a context sends: bounded on every path that draws, in the order and with the arguments as before.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  BatchedMesh, BufferAttribute, BufferGeometry, Camera, DoubleSide, InstancedMesh, LineSegments, Mesh, MeshBasicMaterial, OrthographicCamera,
  Points, RawShaderMaterial, Scene, WebGLRenderTarget, type Material, type Object3D, type WebGLRenderer,
} from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { boundDrawGroups, GROUP_ENTRIES } from "./draw-groups.ts";
import { GroundRun } from "./ground-batches.ts";
import { Rows } from "./library/rows.ts";
import { makeDepthMaterial } from "./sun-shadow-pass.ts";
import { webglRenderer } from "./webgl-renderer.ts";

type Command = readonly [name: string, entries: number, ...rest: unknown[]];
const total = (counts: ArrayLike<number>, at: number, draws: number): number => Array.from(counts).slice(at, at + draws).reduce((a, b) => a + b, 0);
const DRAWS: Record<string, (...a: never[]) => number> = {
  drawArrays: (_mode: number, _first: number, count: number) => count,
  drawElements: (_mode: number, count: number) => count,
  drawArraysInstanced: (_mode: number, _first: number, count: number, instances: number) => count * instances,
  drawElementsInstanced: (_mode: number, count: number, _type: number, _offset: number, instances: number) => count * instances,
};
const MULTI: Record<string, (...a: never[]) => number> = {
  multiDrawArraysWEBGL: (_mode: number, _firsts: Int32Array, _at: number, counts: Int32Array, at: number, draws: number) => total(counts, at, draws),
  multiDrawElementsWEBGL: (_mode: number, counts: Int32Array, at: number, _type: number, _offsets: Int32Array, _from: number, draws: number) => total(counts, at, draws),
};

/** A canvas without graphics whose context notes every draw and flush that reaches it. */
function recorded(multi: boolean) {
  const log: Command[] = [], canvas = Object.assign(new EventTarget(), { width: 1, height: 1, style: {}, getContext: () => gl });
  const noting = (all: typeof DRAWS): Record<string, unknown> => Object.fromEntries(Object.entries(all).map(([name, entries]) => [name, (...args: never[]) => {
    log.push([name, entries(...args), ...args.map((a: unknown) => ArrayBuffer.isView(a) ? Array.from(a as Int32Array) : a)]);
  }]));
  const several = { now: noting(MULTI) };
  const held: Record<string, unknown> = {
    ...noting(DRAWS), flush: () => { log.push(["flush", 0]); },
    getExtension: (name: string) => name === "WEBGL_multi_draw" ? multi ? several.now : null : null,
    getContextAttributes: () => ({ alpha: true }), getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getParameter: (name: string) => name === "VERSION" ? "WebGL 2.0" : name === "SCISSOR_BOX" || name === "VIEWPORT" ? [0, 0, 1, 1] : 4096,
    getProgramParameter: (_program: unknown, name: string) => name.startsWith("ACTIVE_") ? 0 : true, getProgramInfoLog: () => "", getShaderInfoLog: () => "",
    checkFramebufferStatus: () => "FRAMEBUFFER_COMPLETE", isContextLost: () => false,
  };
  const gl = new Proxy(held, { get: (all, name: string) => all[name] ?? (/^[A-Z0-9_]+$/.test(name) ? name : () => ({})) });
  return { canvas: canvas as unknown as HTMLCanvasElement, log, gl: gl as unknown as WebGL2RenderingContext, restore: () => { several.now = noting(MULTI); return several.now as unknown as WEBGL_multi_draw; } };
}

const shape = (corners: number, index = 0): BufferGeometry => {
  const g = new BufferGeometry(), place = new BufferAttribute(new Float32Array(3), 3);
  Object.assign(place, { count: corners });
  g.setAttribute("position", place);
  if (index) { const all = new BufferAttribute(new Uint32Array(1), 1); Object.assign(all, { count: index }); g.setIndex(all); }
  return g;
};
const seen = <T extends Object3D>(o: T): T => { o.frustumCulled = false; return o; };
const plain = (): Material => new RawShaderMaterial();
const mesh = (corners: number, material = plain(), index = 0): Mesh => seen(new Mesh(shape(corners, index), material));

/** Every way in which a thing reaches the card, drawn after 780,000 entries that a small group would let pass. */
const FIRST = 780_000, NEXT = 275_136;
type Way = (renderer: WebGLRenderer, scene: Scene, camera: Camera) => void;
const drawing = (...objects: Object3D[]): Way => (r, scene, camera) => { scene.add(...objects); r.render(scene, camera); };
const ways: Record<string, () => Way> = {
  "a mesh of the scene": () => drawing(mesh(NEXT)),
  "corners by index": () => drawing(mesh(9, plain(), NEXT)),
  "lines and points": () => drawing(seen(new LineSegments(shape(NEXT), plain())), seen(new Points(shape(NEXT), plain()))),
  "a range that changes just before the draw": () => { const late = mesh(NEXT); late.geometry.setDrawRange(0, 3); late.onBeforeRender = () => { late.geometry.setDrawRange(0, NEXT); }; return drawing(late); },
  "both sides of clear glass": () => drawing(mesh(NEXT, new MeshBasicMaterial({ side: DoubleSide, transparent: true, forceSinglePass: false }))),
  "the edges of a wire frame": () => drawing(seen(new Mesh(new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(150_000 * 3), 3)), new MeshBasicMaterial({ wireframe: true })))),
  "many things in one batch": () => {
    const batch = seen(new BatchedMesh(2, 6, 0, new MeshBasicMaterial())) as BatchedMesh & { _multiDrawStarts: Int32Array; _multiDrawCounts: Int32Array; _multiDrawCount: number };
    batch.addGeometry(new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(9), 3)));
    batch.onBeforeRender = () => { batch._multiDrawStarts = new Int32Array([0, 135_000]); batch._multiDrawCounts = new Int32Array([135_000, 140_136]); batch._multiDrawCount = 2; };
    return drawing(batch);
  },
  "instances": () => { const many = new InstancedMesh(shape(9_000), new MeshBasicMaterial(), 31); return drawing(seen(many)); },
  "a crowd of rows": () => {
    const rows = new Rows(138, plain(), Array.from({ length: 138 }, (_, i) => i % 40)), none = { a: 0, b: 0, mix: 0, hand: undefined, back: undefined };
    for (let i = 0; i < 2_000; i++) rows.add({ id: "", x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: 1, act: "sit", stride: 0, room: 0 }, { inks: [1, 1, 1, 1] }, 1, none, none, 0, 0, 138);
    rows.send();
    return drawing(rows.mesh);
  },
  "the ground in ranges": () => (r, scene, camera) => {
    const gl = r.getContext(), run = new GroundRun(shape(400_000), plain(), gl, gl.getExtension("WEBGL_multi_draw"));
    for (const [start, count] of [[90_000, 42_000], [0, 60_000], [60_000, 30_000], [132_000, 199_000]] as const) run.append(start, count);
    drawing(run)(r, scene, camera);
  },
  "the shadow map": () => (r, _scene, camera) => {
    const target = new WebGLRenderTarget(8, 8), casters = new Scene();
    r.setRenderTarget(target); casters.add(mesh(NEXT, makeDepthMaterial("", {}))); r.render(casters, camera); r.setRenderTarget(null);
  },
  "a finished picture laid on the canvas": () => (r, _scene, camera) => {
    for (const material of [plain(), plain()]) { const pass = new Scene(); pass.add(mesh(3, material), mesh(NEXT)); r.render(pass, camera); }
  },
  "a draw that asks the renderer directly": () => {
    const m = mesh(NEXT), asks = mesh(3), nowhere = new Scene();
    asks.onAfterRender = (r, _scene, camera) => { r.renderBufferDirect(camera, nowhere, m.geometry, m.material as Material, m, null as never); };
    return drawing(asks);
  },
  "one draw larger than a group": () => drawing(mesh(3_474_150), mesh(NEXT)),
};

const played = (way: () => Way, multi: boolean, bounded: boolean): readonly Command[] => {
  vi.stubGlobal("location", { search: bounded ? "" : "?drawGroups=0" });
  const { canvas, log } = recorded(multi), renderer = webglRenderer({ canvas }), camera = new OrthographicCamera(), draw = way();
  renderer.sortObjects = false;
  const before = new Scene(); before.add(mesh(FIRST));
  renderer.render(before, camera); draw(renderer, new Scene(), camera);
  const idle = log.length;
  renderer.render(new Scene(), camera);
  expect(log.length, "nothing is sent for a picture without a draw").toBe(idle);
  return log;
};
/** The size of each group, and whether a flush came with nothing to send. */
function groups(log: readonly Command[]): { sizes: number[]; empty: boolean } {
  const sizes = [0], of: number[] = [0];
  let empty = false;
  for (const [name, entries] of log) if (name === "flush") { empty ||= !of.at(-1); sizes.push(0); of.push(0); } else { sizes[sizes.length - 1]! += entries; if (entries) of[of.length - 1]!++; }
  // A draw larger than a group cannot be cut: it only has to stand alone.
  return { sizes: sizes.filter((size, i) => !(of[i] === 1 && size > GROUP_ENTRIES)), empty };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("groups of draws", () => {
  for (const multi of [true, false]) for (const [name, way] of Object.entries(ways)) it(`counts ${name}${multi ? "" : ", one range at a time"}`, () => {
    const free = played(way, multi, false), bound = played(way, multi, true);
    expect(free.some(([n]) => n === "flush"), "the switch turns it off").toBe(false);
    expect(Math.max(0, ...groups(free).sizes), "it would be too large").toBeGreaterThan(GROUP_ENTRIES);
    expect(Math.max(0, ...groups(bound).sizes)).toBeLessThanOrEqual(GROUP_ENTRIES);
    expect(groups(bound).empty, "no flush without a draw before it").toBe(false);
    expect(bound.filter(([n]) => n !== "flush"), "same draws, same order").toEqual(free);
  });

  it("knows every call with which three.js draws", () => {
    const code = readFileSync(createRequire(import.meta.url).resolve("three").replace(/three\.cjs$/, "three.module.js"), "utf8");
    const calls = new Set(Array.from(code.matchAll(/\.((?:draw(?:Arrays|Elements|Range)|multiDraw)\w*)\(/g), ([, name]) => name));
    expect([...calls].sort()).toEqual([...Object.keys(DRAWS), ...Object.keys(MULTI)].sort());
  });

  it("goes on counting a new extension after a lost context, and holds several pictures of small draws in one group", () => {
    const { log, gl, restore } = recorded(true);
    boundDrawGroups(gl, 100);
    const ranges = (n: number): void => { (gl.getExtension("WEBGL_multi_draw") as WEBGL_multi_draw).multiDrawArraysWEBGL(4, new Int32Array([0, 0]), 0, new Int32Array([5, n]), 1, 1); };
    ranges(60); ranges(40); ranges(1); restore(); ranges(99); ranges(1); gl.drawArrays(4, 0, 0); gl.drawArrays(4, 0, 250);
    expect(log.map(([name, n]) => name === "flush" ? "|" : n)).toEqual([60, 40, "|", 1, 99, "|", 1, 0, "|", 250]);
  });
});
