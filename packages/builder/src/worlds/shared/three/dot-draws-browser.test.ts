// Guards far-walker dot instancing and GPU resource disposal in headless Chrome.
// Frame-time and long-task assertions run only when NOOPOLIS_BENCHMARKS=1 is set explicitly.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { test } from "vitest";
import { driver, launchChrome } from "../../../../scripts/chrome-driver.ts";

const benchmarks = process.env.NOOPOLIS_BENCHMARKS === "1";

test("5,000 pedestrian markers render in one instanced draw call and dispose GPU resources", {
  skip: !driver,
  timeout: 30_000,
}, async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import { sceneRenderer } from "./scene-renderer.ts";
        import { DOT_INSTANCE_FLOATS, writeDotInstance } from "../layout/walker-markers.ts";
        window.__runDotBench = async (measure) => {
          const canvas = document.createElement("canvas");
          canvas.width = 1280;
          canvas.height = 800;
          canvas.style.width = "1280px";
          canvas.style.height = "800px";
          document.body.append(canvas);
          // Counted from before the renderer opens its context, which keeps the draw calls it finds there (draw-groups.ts).
          const proto = WebGL2RenderingContext.prototype;
          let instancedDraws = 0;
          const orig = proto.drawElementsInstanced;
          proto.drawElementsInstanced = function(...args) {
            instancedDraws++;
            return orig.apply(this, args);
          };
          const renderer = sceneRenderer(canvas);
          if (!renderer) throw new Error("No WebGL context");
          renderer.prepare(1280, 800, 1);
          await renderer.warm();
          while (!renderer.use()) await new Promise(requestAnimationFrame);

          const COUNT = 5000;
          const data = new Float32Array(COUNT * DOT_INSTANCE_FLOATS);
          const groups = ["coral", "gold", "green", "blue"];
          for (let i = 0; i < COUNT; i++) {
            const x = ((i % 100) - 50) * 10;
            const z = (Math.floor(i / 100) - 25) * 10;
            writeDotInstance(data, i * DOT_INSTANCE_FLOATS, x, 0.7, z, groups[i % 4], 1, i < 63, false, 1, false, true);
          }

          const view = { right: [1, 0, 0], down: [0, -0.7, 0.7], front: [0, 0.7, 0.7], scale: 0.6, ox: 640, oy: 400, w: 1280, h: 800 };
          const frame = {
            view, reach: 1000, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0 },
            backdrop: null, base: null, districts: null, traffic: [],
            dots: { data, count: COUNT }, layers: [], atmosphere: null,
          };

          // Warm one frame, then count instanced draw calls and time 30 animation frames.
          renderer.paint(frame);
          // A long task is reported when it ends. Finish the setup task
          // before observing the 30 animated frames, including their uploads.
          await new Promise(requestAnimationFrame);
          instancedDraws = 0;

          const longTasks = [];
          const obs = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) longTasks.push(Math.round(entry.duration));
          });
          obs.observe({ type: "longtask" });

          const frameMs = [];
          const paints = measure ? 30 : 2;
          for (let f = 0; f < paints; f++) {
            await new Promise((done) => requestAnimationFrame(() => {
              const t0 = performance.now();
              // Update positions slightly each frame to include buffer upload cost.
              for (let i = 0; i < COUNT; i++) data[i * DOT_INSTANCE_FLOATS] += 0.05;
              renderer.paint(frame);
              frameMs.push(performance.now() - t0);
              done();
            }));
          }
          proto.drawElementsInstanced = orig;
          await new Promise(requestAnimationFrame);
          for (const entry of obs.takeRecords()) longTasks.push(Math.round(entry.duration));
          obs.disconnect();
          const memBefore = renderer.memory();
          renderer.dispose();
          const memAfter = renderer.memory();
          frameMs.sort((a, b) => a - b);
          return {
            drawsPerFrame: instancedDraws / paints,
            medianMs: frameMs[Math.floor(frameMs.length / 2)],
            maxMs: frameMs[frameMs.length - 1],
            longTasks,
            memBefore,
            memAfter,
          };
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.setContent("<!doctype html><html><body style='margin:0;background:#111'></body></html>");
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const result = await page.evaluate((measure) => (window as unknown as {
    __runDotBench(measure: boolean): Promise<{
      drawsPerFrame: number;
      medianMs: number;
      maxMs: number;
      longTasks: number[];
      memBefore: { geometries: number; textures: number };
      memAfter: { geometries: number; textures: number };
    }>;
  }).__runDotBench(measure), benchmarks);

  assert.equal(result.drawsPerFrame, 1, `expected 1 instanced draw call per frame (got ${result.drawsPerFrame})`);
  if (benchmarks) {
    assert.ok(result.medianMs < 16.6, `expected 5,000 dots under 16.6 ms/frame for 60 fps (got median ${result.medianMs.toFixed(2)} ms)`);
    assert.deepEqual(result.longTasks, [], `expected no main-thread long tasks > 50 ms (got ${JSON.stringify(result.longTasks)})`);
  }
  assert.equal(result.memAfter.geometries, 0, "DotDraws disposes all GPU geometries");
  assert.equal(result.memAfter.textures, 0, "DotDraws disposes all GPU textures");
});
