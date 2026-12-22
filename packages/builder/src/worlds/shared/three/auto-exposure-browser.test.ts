// WebGL 2 verification of pure-GPU auto exposure (eye adaptation) in the Detailed look:
// verifies dark eye-height scenes brighten, aerial views (>=40 m) and non-detailed looks stay
// unchanged, night lift stays within +0.4 stops, frozen clocks are repeatable, smooth adaptation
// converges without pumping, and dispose frees every GPU texture and geometry.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { test } from "vitest";
import { driver, launchChrome } from "../../../../scripts/chrome-driver.ts";

test("auto exposure adapts shaded eye-height scenes on the GPU while leaving aerial, night and other looks safe", {
  skip: !driver,
  timeout: 45_000,
}, async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import { sceneRenderer } from "./scene-renderer.ts";
        import { pinLook } from "../../core/look.ts";
        import { eyeCamera } from "../layout/index.ts";
        window.__runAutoExposureCheck = async () => {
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

          const quad = (r, g, b) => new Float32Array([
            -40, -10, -4, r, g, b,
             40, -10, -4, r, g, b,
             40,  60, -4, r, g, b,
            -40, -10, -4, r, g, b,
             40,  60, -4, r, g, b,
            -40,  60, -4, r, g, b,
          ]);
          const darkWall = quad(0.16, 0.14, 0.13);
          const brightWall = quad(0.45, 0.44, 0.41);
          const splitWall = new Float32Array([
            -40, -10, -4, 0.14, 0.12, 0.11,   2, -10, -4, 0.14, 0.12, 0.11,   2, 60, -4, 0.14, 0.12, 0.11,
            -40, -10, -4, 0.14, 0.12, 0.11,   2,  60, -4, 0.14, 0.12, 0.11, -40, 60, -4, 0.14, 0.12, 0.11,
              2, -10, -4, 0.86, 0.85, 0.83,  40, -10, -4, 0.86, 0.85, 0.83,  40, 60, -4, 0.86, 0.85, 0.83,
              2, -10, -4, 0.86, 0.85, 0.83,  40,  60, -4, 0.86, 0.85, 0.83,   2, 60, -4, 0.86, 0.85, 0.83,
          ]);
          const blackCreviceWall = new Float32Array([
            -40, -10, -4, 0.15, 0.13, 0.12,   2, -10, -4, 0.15, 0.13, 0.12,   2, 60, -4, 0.15, 0.13, 0.12,
            -40, -10, -4, 0.15, 0.13, 0.12,   2,  60, -4, 0.15, 0.13, 0.12, -40, 60, -4, 0.15, 0.13, 0.12,
              2, -10, -4, 0.03, 0.03, 0.03,  40, -10, -4, 0.03, 0.03, 0.03,  40, 60, -4, 0.03, 0.03, 0.03,
              2, -10, -4, 0.03, 0.03, 0.03,  40,  60, -4, 0.03, 0.03, 0.03,   2, 60, -4, 0.03, 0.03, 0.03,
          ]);

          const eyeLow = eyeCamera([0, 0.65, 2], 0, 0, 52, 320, 180);
          eyeLow.perspective.groundY = 0;
          const eyeAerial = eyeCamera([0, 20, 2], 0, 0, 52, 320, 180);
          eyeAerial.perspective.groundY = 0;

          const makeFrame = (view, verts, glow = 0, clock = undefined) => ({
            view, reach: 64, ratio: 1, lighting: { gain: [1, 1, 1], glow },
            backdrop: null,
            base: { vertices: verts, spans: [[0, verts.length / 6]], alpha: 1, bodies: [] },
            districts: null, traffic: [], layers: [], atmosphere: null,
            ...(clock !== undefined ? { water: { clock, wakes: new Float32Array(0) } } : {}),
          });

          const readLuma = (x = 160, y = 90) => {
            const gl = canvas.getContext("webgl2");
            const px = new Uint8Array(4);
            gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            return { rgb: Array.from(px), luma: 0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2] };
          };

          pinLook("detailed");
          // 1. Aerial view of dark wall (48 m >= 40 m): base exposure (no adaptation).
          renderer.paint(makeFrame(eyeAerial, darkWall, 0));
          const aerialDark = readLuma();

          // 2. Eye-height view of the same dark wall (1.56 m <= 4 m): lifted significantly by eye adaptation.
          renderer.paint(makeFrame(eyeLow, darkWall, 0));
          const lowDark1 = readLuma();
          renderer.paint(makeFrame(eyeLow, darkWall, 0));
          const lowDark2 = readLuma();

          // 3. Sunny/bright eye-height wall: stays near unadapted aerial exposure.
          renderer.paint(makeFrame(eyeAerial, brightWall, 0));
          const aerialBright = readLuma();
          renderer.paint(makeFrame(eyeLow, brightWall, 0));
          const lowBright = readLuma();

          // 4. Night (glow = 1): at most +0.4 stops brighter than unadapted aerial night.
          renderer.paint(makeFrame(eyeAerial, darkWall, 1));
          const aerialNight = readLuma();
          renderer.paint(makeFrame(eyeLow, darkWall, 1));
          const lowNight = readLuma();

          // 5. Mixed dark-shade + sunlit-patch frame: local exposure opens shade without burning out the sunlit patch above 235.
          renderer.paint(makeFrame(eyeAerial, splitWall, 0));
          const aerialSplitShade = readLuma(80, 90);
          renderer.paint(makeFrame(eyeLow, splitWall, 0));
          const lowSplitShade = readLuma(80, 90);
          const lowSplitSun = readLuma(290, 90);

          // 6. Deep-black crevice next to shaded wall stays deep (< 16 sRGB, not lifted milky).
          renderer.paint(makeFrame(eyeLow, blackCreviceWall, 0));
          const lowCreviceBlack = readLuma(290, 90);

          // 7. Smooth adaptation over advancing frames (bright -> dark) has no overshoot/pumping.
          let now = 1000;
          const origNow = performance.now.bind(performance);
          performance.now = () => now;
          const curve = [];
          try {
            renderer.paint(makeFrame(eyeLow, brightWall, 0, 1.0));
            for (let i = 1; i <= 25; i++) {
              now += 100;
              renderer.paint(makeFrame(eyeLow, darkWall, 0, 1.0 + i * 0.1));
              curve.push(readLuma().luma);
            }
          } finally {
            performance.now = origNow;
          }

          pinLook(null);
          renderer.dispose();
          const afterDispose = renderer.memory();
          return {
            aerialDark, lowDark1, lowDark2, aerialBright, lowBright, aerialNight, lowNight,
            aerialSplitShade, lowSplitShade, lowSplitSun, lowCreviceBlack, curve, afterDispose,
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
  const page = await browser.newPage({ viewport: { width: 400, height: 240 } });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });

  const r = await page.evaluate(() =>
    (window as unknown as {
      __runAutoExposureCheck(): Promise<{
        aerialDark: { rgb: number[]; luma: number };
        lowDark1: { rgb: number[]; luma: number };
        lowDark2: { rgb: number[]; luma: number };
        aerialBright: { rgb: number[]; luma: number };
        lowBright: { rgb: number[]; luma: number };
        aerialNight: { rgb: number[]; luma: number };
        lowNight: { rgb: number[]; luma: number };
        aerialSplitShade: { rgb: number[]; luma: number };
        lowSplitShade: { rgb: number[]; luma: number };
        lowSplitSun: { rgb: number[]; luma: number };
        lowCreviceBlack: { rgb: number[]; luma: number };
        curve: number[];
        afterDispose: { geometries: number; textures: number };
      }>;
    }).__runAutoExposureCheck(),
  );

  assert.deepEqual(errors, []);
  assert.ok(r.lowDark1.luma > r.aerialDark.luma + 18, `eye-height dark wall (${r.lowDark1.luma.toFixed(1)}) must brighten over aerial (${r.aerialDark.luma.toFixed(1)})`);
  assert.deepEqual(r.lowDark1.rgb, r.lowDark2.rgb, "frozen clock produces identical pixels on repeated paints");
  assert.ok(Math.abs(r.lowBright.luma - r.aerialBright.luma) <= 8, `bright wall stayed stable (${r.lowBright.luma.toFixed(1)} vs ${r.aerialBright.luma.toFixed(1)})`);
  assert.ok(r.lowNight.luma <= r.aerialNight.luma * 1.25 + 6, `night lift stays bounded (${r.lowNight.luma.toFixed(1)} vs ${r.aerialNight.luma.toFixed(1)})`);
  assert.ok(r.lowNight.luma < r.lowDark1.luma - 10, `night (${r.lowNight.luma.toFixed(1)}) stays clearly darker than daytime shade (${r.lowDark1.luma.toFixed(1)})`);
  assert.ok(r.lowSplitShade.luma > r.aerialSplitShade.luma + 14, `local exposure opens shade (${r.lowSplitShade.luma.toFixed(1)} vs ${r.aerialSplitShade.luma.toFixed(1)})`);
  assert.ok(Math.max(...r.lowSplitSun.rgb.slice(0, 3)) <= 235, `sunlit patch next to shade must stay <= 235 (got ${r.lowSplitSun.rgb.slice(0, 3).join(",")})`);
  assert.ok(r.lowCreviceBlack.luma < 16, `deep blacks must stay below 16 (not milky), got ${r.lowCreviceBlack.luma.toFixed(1)}`);
  // Monotonic rise during bright -> dark adaptation (no pumping).
  for (let i = 1; i < r.curve.length; i++) {
    assert.ok(r.curve[i]! >= r.curve[i - 1]! - 1.5, `exposure curve pumped at step ${i}: ${r.curve[i - 1]} -> ${r.curve[i]}`);
  }
  assert.ok(r.curve.at(-1)! > r.curve[0]! + 10, `exposure adapted smoothly upward: ${r.curve[0]} -> ${r.curve.at(-1)}`);
  assert.deepEqual(r.afterDispose, { geometries: 0, textures: 0 }, "all auto-exposure GPU targets released on dispose");
});
