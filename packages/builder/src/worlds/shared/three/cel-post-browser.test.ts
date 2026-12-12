// Cel shading in WebGL 2: over the current look it inks the silhouette of a flat plane but never its inside, folds its
// light into a band that keeps the plane's own hue, draws nothing extra while off and releases its target when switched
// off (its shader and screen triangle stay for next time); over the pixel look it changes the quantized picture.
// Every GPU resource goes on dispose.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { test } from "vitest";
import { driver, launchChrome } from "../../../../scripts/chrome-driver.ts";

interface CelCheck {
  column: number[];
  plain: number[][];
  cel: number[][];
  pixel: number[][];
  pixelCel: number[][];
  plainMem: { geometries: number; textures: number };
  celMem: { geometries: number; textures: number };
  offMem: { geometries: number; textures: number };
  afterDispose: { geometries: number; textures: number };
}

// Pixels along row y = 122 (CSS, from the top) of the 480 x 320 canvas, x from 88 to 140: the plane's left edge is at x = 96.
const ROW_FROM = 88, ROW_TO = 140;

test("cel shading inks silhouettes, keeps flat planes flat and costs nothing while off", {
  skip: !driver,
  timeout: 30_000,
}, async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import { sceneRenderer } from "./scene-renderer.ts";
        import { pinCelShading, pinLook } from "../../core/look.ts";
        window.__runCelCheck = async () => {
          const canvas = document.createElement("canvas");
          canvas.style.width = "480px";
          canvas.style.height = "320px";
          document.body.append(canvas);
          const renderer = sceneRenderer(canvas);
          if (!renderer) throw new Error("No WebGL context");
          renderer.prepare(480, 320, 1);
          await renderer.warm();
          while (!renderer.use());
          // One flat plane of one colour, tilted toward the camera, over an empty (transparent) background.
          const c = [0.75, 0.42, 0.22];
          const verts = new Float32Array([
            -8, 0, -8, ...c,  8, 0, -8, ...c,  8, 6, 8, ...c,
            -8, 0, -8, ...c,  8, 6, 8, ...c,  -8, 6, 8, ...c,
          ]);
          const view = { right: [1, 0, 0], down: [0, -0.7, 0.7], front: [0, 0.7, 0.7], scale: 18, ox: 240, oy: 160, w: 480, h: 320 };
          const frame = {
            view, reach: 64, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0 },
            backdrop: null, base: { vertices: verts, spans: [[0, 6]], alpha: 1, bodies: [] },
            districts: null, traffic: [], layers: [], atmosphere: null,
          };
          const gl = canvas.getContext("webgl2");
          const row = () => {
            const px = new Uint8Array(4 * (${ROW_TO} - ${ROW_FROM}));
            gl.readPixels(${ROW_FROM}, 320 - 1 - 122, ${ROW_TO} - ${ROW_FROM}, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            return Array.from({ length: ${ROW_TO} - ${ROW_FROM} }, (_, i) => Array.from(px.slice(4 * i, 4 * i + 4)));
          };
          const shot = (look, cel) => { pinLook(look); pinCelShading(cel); renderer.paint(frame); return row(); };
          const plain = shot("current", false), plainMem = renderer.memory();
          const cel = shot("current", true), celMem = renderer.memory();
          shot("current", false);
          const offMem = renderer.memory();
          // At DPR 2 the thin radius is 1.5 texels. Check across rows on the slope, away from edges.
          pinCelShading(true);
          renderer.paint({ ...frame, ratio: 2 });
          const pixels = new Uint8Array(4 * 160);
          gl.readPixels(480, 320, 1, 160, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          const column = Array.from({ length: 160 }, (_, i) => pixels[4 * i]);
          const pixel = shot("pixel", false), pixelCel = shot("pixel", true);
          pinLook(null); pinCelShading(null);
          renderer.dispose();
          return { column, plain, cel, pixel, pixelCel, plainMem, celMem, offMem, afterDispose: renderer.memory() };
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
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const result = await page.evaluate(() => (window as unknown as { __runCelCheck(): Promise<CelCheck> }).__runCelCheck());

  assert.deepEqual(errors, []);
  const value = (px: number[]): number => Math.max(px[0]!, px[1]!, px[2]!);
  const firstOpaque = (pixels: number[][]): number => pixels.findIndex((px) => px[3]! > 200);
  const edge = firstOpaque(result.plain);
  assert.ok(edge > 2 && edge < 16, `plane edge found at x = ${ROW_FROM + edge}`);
  assert.equal(firstOpaque(result.cel), edge, "cel shading keeps the plane where it was");
  assert.equal(result.cel[edge - 2]![3], 0, "the background stays transparent");

  // Inside: flat (no ink, no gradient), the plane's own hue.
  const inside = result.cel.slice(edge + 8);
  for (const px of inside) for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(px[ch]! - inside[0]![ch]!) <= 2, `flat inside: ${px} vs ${inside[0]}`);
  const plainInside = result.plain[edge + 20]!, celInside = inside[12]!;
  for (const red of result.column) {
    assert.ok(Math.abs(red - celInside[0]!) <= 2, `flat across DPR 2 rows: red ${red} vs ${celInside[0]}`);
  }
  for (let ch = 0; ch < 3; ch++) {
    const ratio = (px: number[]): number => px[ch]! / value(px);
    assert.ok(Math.abs(ratio(plainInside) - ratio(celInside)) < 0.05, `hue kept: ${plainInside} vs ${celInside}`);
  }
  // The silhouette: ink in the first pixels of the plane, a band of light inside it.
  const ink = Math.min(...result.cel.slice(edge, edge + 2).map(value));
  assert.ok(ink < 0.5 * value(celInside), `inked edge ${ink} against inside ${value(celInside)}`);
  assert.ok(value(result.plain[edge]!) > 0.8 * value(plainInside), "no ink without cel shading");

  // Over the pixel look the quantized picture changes and still inks the edge.
  assert.notDeepEqual(result.pixelCel, result.pixel, "cel shading changes the pixel look");
  const pixelEdge = firstOpaque(result.pixelCel);
  assert.ok(value(result.pixelCel[pixelEdge]!) < 0.6 * value(result.pixelCel[pixelEdge + 12]!), "pixel cel inks the edge");

  assert.ok(result.celMem.textures > result.plainMem.textures, "cel shading allocates its target on first use");
  assert.equal(result.offMem.textures, result.plainMem.textures, "switched off, cel shading holds no target");
  assert.deepEqual(result.afterDispose, { geometries: 0, textures: 0 }, "all GPU resources released on dispose");
});
