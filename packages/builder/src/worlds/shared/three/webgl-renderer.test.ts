import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { webglRenderer } from "./webgl-renderer.ts";

const FIRST_VERTEX = 0x8e4d;

// A canvas without graphics: its context answers what three.js asks at the start and records the flat value calls.
function fakeCanvas(supported: boolean): { canvas: HTMLCanvasElement; calls: number[] } {
  const calls: number[] = [];
  const extension = { FIRST_VERTEX_CONVENTION_WEBGL: FIRST_VERTEX, provokingVertexWEBGL: (mode: number) => { calls.push(mode); } };
  const answers: Record<string, unknown> = {
    getExtension: (name: string) => supported && name === "WEBGL_provoking_vertex" ? extension : null,
    getContextAttributes: () => ({ alpha: true }),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getParameter: (name: string) => name === "VERSION" ? "WebGL 2.0" : name === "SCISSOR_BOX" || name === "VIEWPORT" ? [0, 0, 1, 1] : 16,
    isContextLost: () => false,
  };
  const gl = new Proxy(answers, { get: (held, name: string) => held[name] ?? (/^[A-Z0-9_]+$/.test(name) ? name : () => ({})) });
  const canvas = Object.assign(new EventTarget(), { width: 1, height: 1, style: {}, getContext: () => gl });
  return { canvas: canvas as unknown as HTMLCanvasElement, calls };
}

test("a context reads flat values from the first corner, again after it was lost and restored", () => {
  const { canvas, calls } = fakeCanvas(true);
  webglRenderer({ canvas });
  expect(calls).toEqual([FIRST_VERTEX]);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  canvas.dispatchEvent(new Event("webglcontextlost"));
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  log.mockRestore();
  expect(calls).toEqual([FIRST_VERTEX, FIRST_VERTEX]);
});

test("a browser without the extension still gets its renderer", () => {
  const { canvas, calls } = fakeCanvas(false);
  expect(webglRenderer({ canvas }).domElement).toBe(canvas);
  expect(calls).toEqual([]);
});

test("the app makes every renderer in webgl-renderer.ts", () => {
  const src = join(import.meta.dirname, "../../..");
  const makers = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter(file => /\.tsx?$/.test(file) && !/test/.test(file) && /new WebGLRenderer\(/.test(readFileSync(join(src, file), "utf8")));
  expect(makers.map(file => file.split(/[\\/]/).at(-1))).toEqual(["webgl-renderer.ts"]);
});

test("keeps shader diagnostics for tests and skips them in the public build", () => {
  expect(webglRenderer({ canvas: fakeCanvas(false).canvas }).debug.checkShaderErrors).toBe(true);
  vi.stubEnv("MODE", "production");
  try {
    expect(webglRenderer({ canvas: fakeCanvas(false).canvas }).debug.checkShaderErrors).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});
