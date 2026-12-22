// Counts live WebGL textures, framebuffers, buffers, geometries, and SceneMaterials across
// 10 full mount -> paint (Detailed look + faded tiles + surfaceAt) -> dispose cycles.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { test } from "vitest";
import { driver, launchChrome } from "../../../../scripts/chrome-driver.ts";

test("10 mount-paint-dispose cycles leave 0 leaked WebGL textures, framebuffers, buffers, geometries and bounded materials", {
  skip: !driver,
  timeout: 45_000,
}, async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import { sceneRenderer } from "./scene-renderer.ts";
        import { SceneMaterials } from "./scene-material.ts";
        import { pinLook } from "../../core/look.ts";

        window.__runDisposeCounts = async () => {
          const live = { textures: 0, framebuffers: 0, buffers: 0, renderbuffers: 0 };
          const sets = {
            textures: new WeakSet(), framebuffers: new WeakSet(),
            buffers: new WeakSet(), renderbuffers: new WeakSet(),
          };
          const origGetCtx = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (...args) {
            const gl = origGetCtx.apply(this, args);
            if (gl && (args[0] === "webgl2" || args[0] === "webgl") && !gl.__leakCounter) {
              gl.__leakCounter = true;
              const wrap = (cName, dName, key) => {
                const origC = gl[cName]?.bind(gl);
                const origD = gl[dName]?.bind(gl);
                if (!origC || !origD) return;
                gl[cName] = (...a) => {
                  const obj = origC(...a);
                  if (obj && !sets[key].has(obj)) { sets[key].add(obj); live[key]++; }
                  return obj;
                };
                gl[dName] = (obj) => {
                  if (obj && sets[key].has(obj)) { sets[key].delete(obj); live[key]--; }
                  return origD(obj);
                };
              };
              wrap("createTexture", "deleteTexture", "textures");
              wrap("createFramebuffer", "deleteFramebuffer", "framebuffers");
              wrap("createBuffer", "deleteBuffer", "buffers");
              wrap("createRenderbuffer", "deleteRenderbuffer", "renderbuffers");
            }
            return gl;
          };

          const verts = new Float32Array([
            -8, 0, -8,  0.75, 0.62, 0.48,
             8, 0, -8,  0.75, 0.62, 0.48,
             8, 6,  8,  0.35, 0.45, 0.58,
            -8, 0, -8,  0.75, 0.62, 0.48,
             8, 6,  8,  0.35, 0.45, 0.58,
            -8, 6,  8,  0.35, 0.45, 0.58,
          ]);
          const view = { right: [1, 0, 0], down: [0, -0.7, 0.7], front: [0, 0.7, 0.7], scale: 18, ox: 160, oy: 90, w: 320, h: 180 };
          const frame = {
            view, reach: 64, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0.4 },
            backdrop: null,
            base: { vertices: verts, spans: [[0, 6]], alpha: 1, bodies: [] },
            districts: null, traffic: [], layers: [], atmosphere: null,
          };

          pinLook("detailed");
          const cycleMemory = [];
          const materials = new SceneMaterials();
          const baseMat = materials.facade(false, true);
          for (let i = 0; i < 10; i++) {
            const canvas = document.createElement("canvas");
            canvas.width = 320;
            canvas.height = 180;
            canvas.style.width = "320px";
            canvas.style.height = "180px";
            document.body.append(canvas);
            const renderer = sceneRenderer(canvas);
            if (!renderer) throw new Error("No WebGL context");
            renderer.prepare(320, 180, 1);
            await renderer.warm();
            while (!renderer.use());
            renderer.paint(frame);
            renderer.surfaceAt(view, 160, 90);
            renderer.dispose();
            cycleMemory.push(renderer.memory());
            canvas.remove();

            // Exercise continuous fade values across cycles on SceneMaterials.
            materials.begin({ gain: [1, 1, 1], glow: 0 });
            for (let s = 1; s <= 10; s++) materials.faded(baseMat, (i * 10 + s) / 110);
          }
          const materialCount = materials.materialCount();
          materials.dispose();
          pinLook(null);
          return { live, cycleMemory, materialCount };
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
  const page = await browser.newPage({ viewport: { width: 400, height: 240 } });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });

  const result = await page.evaluate(() =>
    (window as unknown as {
      __runDisposeCounts(): Promise<{
        live: { textures: number; framebuffers: number; buffers: number; renderbuffers: number };
        cycleMemory: Array<{ geometries: number; textures: number }>;
        materialCount: number;
      }>;
    }).__runDisposeCounts(),
  );

  assert.deepEqual(errors, []);
  assert.deepEqual(result.live, { textures: 0, framebuffers: 0, buffers: 0, renderbuffers: 0 },
    `10 cycles leaked WebGL resources: ${JSON.stringify(result.live)}`);
  for (let i = 0; i < result.cycleMemory.length; i++) {
    assert.deepEqual(result.cycleMemory[i], { geometries: 0, textures: 0 },
      `cycle ${i} left Three.js GPU memory unreleased: ${JSON.stringify(result.cycleMemory[i])}`);
  }
  assert.ok(result.materialCount <= 16, `faded material pool should stay bounded (got ${result.materialCount})`);
});
