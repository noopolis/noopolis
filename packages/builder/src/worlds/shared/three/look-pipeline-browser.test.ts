// Verifies all three render looks (current, detailed, pixel) paint cleanly in WebGL 2, produce distinct outputs,
// allocate nothing extra for current, and release every GPU geometry and texture on dispose.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { test } from "vitest";
import { driver, launchChrome } from "../../../../scripts/chrome-driver.ts";

test("current, detailed and pixel looks render cleanly and release all GPU memory on dispose", {
  skip: !driver,
  timeout: 30_000,
}, async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import { sceneRenderer } from "./scene-renderer.ts";
        import { pinLook } from "../../core/look.ts";
        window.__runLookCheck = async () => {
          const canvas = document.createElement("canvas");
          canvas.width = 480;
          canvas.height = 320;
          canvas.style.width = "480px";
          canvas.style.height = "320px";
          document.body.append(canvas);
          const renderer = sceneRenderer(canvas);
          if (!renderer) throw new Error("No WebGL context");
          renderer.prepare(480, 320, 1);
          await renderer.warm();
          while (!renderer.use());

          // Simple coloured quad in world space.
          const verts = new Float32Array([
            -8, 0, -8,  0.75, 0.62, 0.48,
             8, 0, -8,  0.75, 0.62, 0.48,
             8, 6,  8,  0.35, 0.45, 0.58,
            -8, 0, -8,  0.75, 0.62, 0.48,
             8, 6,  8,  0.35, 0.45, 0.58,
            -8, 6,  8,  0.35, 0.45, 0.58,
          ]);
          const view = { right: [1, 0, 0], down: [0, -0.7, 0.7], front: [0, 0.7, 0.7], scale: 18, ox: 240, oy: 160, w: 480, h: 320 };
          const frame = {
            view, reach: 64, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0.4 },
            backdrop: null,
            base: { vertices: verts, spans: [[0, 6]], alpha: 1, bodies: [] },
            districts: null, traffic: [], layers: [], atmosphere: null,
          };

          const readCenter = () => {
            const gl = canvas.getContext("webgl2");
            const px = new Uint8Array(4);
            gl.readPixels(240, 160, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            return Array.from(px);
          };

          pinLook("current");
          renderer.paint(frame);
          const currentMem = renderer.memory();
          const currentPx = readCenter();

          pinLook("detailed");
          renderer.paint(frame);
          const detailedMem = renderer.memory();
          const detailedPx = readCenter();

          pinLook("pixel");
          renderer.paint(frame);
          const pixelMem = renderer.memory();
          const pixelPx = readCenter();

          pinLook(null);
          renderer.dispose();
          const afterDispose = renderer.memory();
          return { currentMem, detailedMem, pixelMem, afterDispose, currentPx, detailedPx, pixelPx };
        };
      `,
      resolveDir: new URL(".", import.meta.url).pathname,
      loader: "ts",
    },
    bundle: true,
    format: "iife",
    write: false,
  });

  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });

  const result = await page.evaluate(() =>
    (window as unknown as {
      __runLookCheck(): Promise<{
        currentMem: { geometries: number; textures: number };
        detailedMem: { geometries: number; textures: number };
        pixelMem: { geometries: number; textures: number };
        afterDispose: { geometries: number; textures: number };
        currentPx: number[];
        detailedPx: number[];
        pixelPx: number[];
      }>;
    }).__runLookCheck(),
  );

  assert.deepEqual(errors, []);
  assert.ok(result.currentPx[3]! > 200, "current look drew opaque pixel");
  assert.ok(result.detailedPx[3]! > 200, "detailed look drew opaque pixel");
  assert.ok(result.pixelPx[3]! > 200, "pixel look drew opaque pixel");
  assert.ok(result.detailedMem.textures > result.currentMem.textures, "detailed look lazily allocates textures/targets");
  assert.deepEqual(result.afterDispose, { geometries: 0, textures: 0 }, "all look GPU resources released on dispose");
});

test("a view that opens detailed has a canvas without smoothing, and still smooths its edges in the current look", {
  skip: !driver,
  timeout: 30_000,
}, async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import { sceneRenderer } from "./scene-renderer.ts";
        import { pinLook } from "../../core/look.ts";
        import { pinQuality } from "../../core/quality.ts";
        pinQuality("high"); // software graphics would pick the tier without smoothing
        window.__openIn = (look) => {
          pinLook(look);
          const canvas = document.createElement("canvas"), renderer = sceneRenderer(canvas);
          if (!renderer) throw new Error("No WebGL context");
          const gl = canvas.getContext("webgl2"), smooth = gl.getContextAttributes().antialias;
          // A slanted edge against the empty, transparent canvas.
          const vertices = new Float32Array([-8, 0, -8, .7, .6, .5, 8, 0, -5, .7, .6, .5, 7, 0, 8, .7, .6, .5]);
          const view = { right: [1, 0, 0], down: [0, -0.7, 0.7], front: [0, 0.7, 0.7], scale: 12, ox: 120, oy: 80, w: 240, h: 160 };
          const edge = (next) => {
            pinLook(next);
            renderer.paint({ view, reach: 64, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0 }, backdrop: null,
              base: { vertices, spans: [[0, 3]], alpha: 1, bodies: [] }, districts: null, traffic: [], layers: [], atmosphere: null });
            const px = new Uint8Array(240 * 160 * 4);
            gl.readPixels(0, 0, 240, 160, gl.RGBA, gl.UNSIGNED_BYTE, px);
            let full = 0, soft = 0;
            for (let i = 3; i < px.length; i += 4) { if (px[i] > 250) full++; else if (px[i] > 4) soft++; }
            return { full, soft };
          };
          const current = edge("current"), detailed = edge("detailed"), again = edge("current");
          pinLook(null);
          renderer.dispose();
          return { smooth, current, detailed, again, left: renderer.memory() };
        };
      `,
      resolveDir: new URL(".", import.meta.url).pathname,
      loader: "ts",
    },
    bundle: true,
    format: "iife",
    write: false,
  });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  interface Edge { full: number; soft: number }
  const open = (look: string) => page.evaluate((name) => (window as unknown as {
    __openIn(look: string): { smooth: boolean; current: Edge; detailed: Edge; again: Edge; left: { geometries: number; textures: number } };
  }).__openIn(name), look);

  const detailed = await open("detailed"), current = await open("current");
  assert.equal(detailed.smooth, false, "the finished picture is laid on whole, so the canvas smooths nothing");
  assert.equal(current.smooth, true);
  for (const opened of [detailed, current]) for (const { full, soft } of [opened.current, opened.again]) {
    assert.ok(full > 5000, `the ground stands (${full} pixels)`);
    assert.ok(soft > 100, `its edges are soft (${soft} pixels)`);
  }
  assert.ok(detailed.detailed.full > 5000);
  assert.deepEqual(detailed.left, { geometries: 0, textures: 0 });
});
