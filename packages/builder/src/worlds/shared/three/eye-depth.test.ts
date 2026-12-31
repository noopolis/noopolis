import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { eyeCamera, type AxisView, type Point } from "../layout/index.ts";
import { AxisCamera } from "./axis-camera.ts";
import { SceneMaterials } from "./scene-material.ts";

const M = 1 / 2.4; // units a metre
const gap = 0.015; // 3.6 cm: a window's pane behind its frame (city-landmark-kit.ts)
const step = 2 ** -24; // what a 24 bit depth buffer tells apart
const f = Math.fround;

// Depth in 0..1 as a vertex shader works it out: every product and sum in 32 bits.
function depth(camera: AxisCamera, p: Point, fromDistance: boolean): number {
  const m = camera.projectionMatrix.elements.map(f), q = p.map(f);
  const row = (r: number) => f(f(f(f(m[r]! * q[0]!) + f(m[r + 4]! * q[1]!)) + f(m[r + 8]! * q[2]!)) + m[r + 12]!);
  const [a, b, c] = camera.eyeDepth.value.map(f) as [number, number, number], w = row(3), z = row(2);
  return 0.5 + 0.5 * f((fromDistance ? f(f(f(z * a) + f(w * b)) + c) : z) / w);
}

// The share of 2000 spots, looked at from `metres` away near `x`, where the pane draws over the frame before it.
function wrong(x: number, metres: number, fromDistance: boolean): number {
  let seed = 7, bad = 0;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const camera = new AxisCamera();
  for (let i = 0; i < 2000; i++) {
    const eye: Point = [x + random() * 6 - 3, 18 + random() * 2, 150 + random() * 6 - 3];
    const view = eyeCamera(eye, random() * 2 * Math.PI, random() * 0.4 - 0.2, 60, 1280, 720) as AxisView;
    camera.set(view, 400);
    const at = (away: number): Point => eye.map((v, k) => v - view.front[k]! * away) as Point;
    if (depth(camera, at(metres * M), fromDistance) - depth(camera, at(metres * M - gap), fromDistance) < step) bad++;
  }
  return bad / 2000;
}

it("keeps a window's frame before its pane from any distance, anywhere on a map", () => {
  for (const x of [0, 1060]) for (const metres of [25, 48, 96, 200]) expect([x, metres, wrong(x, metres, true)]).toEqual([x, metres, 0]);
  // What the line is for: with depth and distance worked out apart, the pane shows through its frame.
  expect(wrong(1060, 96, false)).toBeGreaterThan(0.1);
});

it("gives the depth the projection gives, and leaves a parallel view's alone", () => {
  const camera = new AxisCamera(), view = eyeCamera([20, 3, 40], 0.4, 0.1, 60, 1280, 720) as AxisView;
  camera.set(view, 400);
  const p: Point = [20 - view.front[0] * 30, 3 - view.front[1] * 30, 40 - view.front[2] * 30];
  expect(depth(camera, p, true)).toBeCloseTo(0.5 + 0.5 * camera.depth(p[0]!, p[1]!, p[2]!), 6);
  camera.setHorizon(view, 4000);
  expect(depth(camera, p, true)).toBeCloseTo(0.5 + 0.5 * camera.depth(p[0]!, p[1]!, p[2]!), 6);
  const { right, down, front, scale, ox, oy, w, h } = view;
  camera.set({ right, down, front, scale, ox, oy, w, h }, 400);
  expect(depth(camera, p, true)).toBe(depth(camera, p, false));
});

it("is in every shader that draws the scene from the eye", () => {
  const draws = ["", "library/"].flatMap((folder) => readdirSync(join(import.meta.dirname, folder)).map((file) => folder + file)).filter((file) => /^(?!.*test).*\.ts$/.test(file)).flatMap((file) =>
    readFileSync(join(import.meta.dirname, file), "utf8").split(/gl_Position ?= ?|gl_FragDepth=/).slice(1)
      .filter((after) => /^[^;]*(projectionMatrix|clip\.z)/.test(after)).map((after) => [file, /^[^;]*;\s*\$\{eyeDepth\}|^[^;]*eyeDepth/.test(after)] as const));
  // Behind everything, or in a scene that its own camera draws with one depth for all its parts: nothing to agree with.
  const apart = ["doral-entrance-lighting.ts", "doral-entrance-lighting.ts", "moon-disc.ts"];
  expect(draws.filter(([, carries]) => !carries).map(([file]) => file)).toEqual(apart);
  expect(draws.length).toBeGreaterThan(9);
});

it("reaches every material from the camera", () => {
  const camera = new AxisCamera(), materials = new SceneMaterials({ eyeDepth: camera.eyeDepth });
  expect(materials.model(false, "solid").uniforms["eyeDepth"]).toBe(camera.eyeDepth);
  expect(materials.cityUniforms()["eyeDepth"]).toBe(camera.eyeDepth);
  expect(new SceneMaterials().model(false, "solid").uniforms["eyeDepth"]!.value).toEqual([1, 0, 0]);
});
