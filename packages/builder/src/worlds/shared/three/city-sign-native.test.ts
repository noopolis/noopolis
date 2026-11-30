import assert from "node:assert/strict";
import { test } from "vitest";
import { fileURLToPath } from "node:url";
import { drawNativeSign, measureNativeSign } from "./city-sign-native.ts";
import { anchorsOnly } from "./city-mesh.ts";
import type { Material, MeshSink } from "./city-mesh.ts";

// The bundle the page loads onto window.type.
declare global {
  interface Window { type: { drawNativeSign: typeof drawNativeSign; measureNativeSign: typeof measureNativeSign } }
}

test("preparing a native project outside a browser needs no font or drawing surface", () => {
  assert.equal(measureNativeSign("東京"), 0);
  assert.equal(drawNativeSign(anchorsOnly, "متحف", { height: 2, depth: .2 }), 0);
});

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("offline native contours match a whole Arabic line and CJK counters in a physical two-sided sign",
  { skip: !driver, timeout: 20000 }, async t => {
    const { chromium } = (await import(driver ?? "")) as typeof import("playwright-core"), { build } = await import("esbuild");
    const script = await build({
      bundle: true, write: false, format: "iife", globalName: "type",
      entryPoints: [fileURLToPath(new URL("./city-sign-native.ts", import.meta.url))]
    });
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ offline: true });
    const bundle = script.outputFiles?.[0];
    assert.ok(bundle);
    await page.addScriptTag({ content: bundle.text });
    const results = await page.evaluate(() => {
      const { drawNativeSign, measureNativeSign } = window.type;
      const fills = new Map<string, number>(), native = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(this: CanvasRenderingContext2D, text: string,
        ...args: [x: number, y: number, maxWidth?: number]) {
        fills.set(text, (fills.get(text) || 0) + 1);
        return native.call(this, text, ...args);
      };
      const ink: Material = { hex: "#225588", emissive: true }, metal: Material = { hex: "#336677", emissive: true };
      interface Drawn { p: readonly (readonly number[])[]; material: Material; light: number }
      const skip = (): void => {};
      function physical(text: string, height: number, depth: number, reverse = false, width?: number) {
        const faces: Drawn[] = [];
        const sink: MeshSink = { faces: [], ground: skip, box: skip, oval: skip, crown: skip, tag: skip, figure: skip,
          face: (p, material, light = 1) => { faces.push({ p, material, light }); } };
        const span = drawNativeSign(sink,
          text, { x: 0, y: 0, z: 4, ...(width !== undefined && { width }), height, depth, face: ink, side: metal, reverse });
        return { faces, span };
      }
      const rows: { text: string; ratio: number; counter: number; natural: number; span: number; cap: number;
        fitted: number; reflected: boolean; faces: number; rasters: number | undefined; sides: boolean }[] = [];
      const samples: [string, boolean][] = [["مدرسة ٢٤", true], ["東京", false], ["回", false]];
      for (const [text, rtl] of samples) {
        const w = 320, h = 86, baseline = 55;
        const make = (): CanvasRenderingContext2D => {
          const c = document.createElement("canvas"); c.width = w; c.height = h;
          const context = c.getContext("2d", { willReadFrequently: true });
          if (!context) throw new Error("A 2d canvas is unavailable");
          return context;
        };
        const wanted = make(), seen = make();
        wanted.font = "600 40px system-ui, sans-serif"; wanted.direction = rtl ? "rtl" : "ltr";
        wanted.textAlign = "left"; wanted.textBaseline = "alphabetic";
        const cap = wanted.measureText("H").actualBoundingBoxAscent, metrics = wanted.measureText(text);
        native.call(wanted, text, w / 2 - (metrics.actualBoundingBoxRight - metrics.actualBoundingBoxLeft) / 2, baseline);
        const natural = measureNativeSign(text);
        const { faces, span } = physical(text, cap, .8);
        for (const { p, material } of faces) if (material === ink) {
          seen.beginPath();
          for (const [i, [x = 0, y = 0]] of p.entries()) if (i) seen.lineTo(w / 2 + x, baseline - y); else seen.moveTo(w / 2 + x, baseline - y);
          seen.closePath(); seen.fill();
        }
        const a = wanted.getImageData(0, 0, w, h).data, b = seen.getImageData(0, 0, w, h).data;
        const mask = new Uint8Array(w * h); let union = 0, overlap = 0;
        for (let i = 0; i < mask.length; i++) {
          const aa = (a[i * 4 + 3] ?? 0) >= 104, bb = (b[i * 4 + 3] ?? 0) >= 104;
          if (aa || bb) union++; if (aa && bb) overlap++;
          mask[i] = bb ? 1 : 0;
        }
        // A counter is empty space completely enclosed by the ink contour.
        const queue = [0]; mask[0] = 2;
        for (let j = 0; j < queue.length; j++) {
          const k = queue[j] ?? 0;
          for (const n of [k % w ? k - 1 : -1, k % w < w - 1 ? k + 1 : -1, k - w, k + w])
            if (n >= 0 && n < mask.length && mask[n] === 0) { mask[n] = 2; queue.push(n); }
        }
        const back = physical(text, cap * 2, 1.7, true, span / 2);
        const front = faces.filter(f => f.material === ink), reverse = back.faces.filter(f => f.material === ink);
        const reflected = front.every(({ p }, i) => p.every(([x = NaN, y = NaN, z = NaN], j) => {
          const [qx = NaN, qy = NaN, qz = NaN] = reverse[i]?.p[j] ?? [];
          return Math.abs(x * .5 + qx) < .00001 && Math.abs(y * .5 - qy) < .00001 && Math.abs(z - 4.8) < .00001 && Math.abs(qz - 2.3) < .00001;
        }));
        rows.push({
          text, ratio: overlap / union, counter: mask.filter(n => n === 0).length, natural, span, cap,
          fitted: back.span, reflected, faces: faces.length, rasters: fills.get(text), sides: faces.some(f => f.material === metal && f.light < 1)
        });
      }
      return rows;
    });
    for (const r of results) {
      assert.ok(r.ratio > .78 && r.faces > 12 && r.sides && r.reflected, JSON.stringify(r));
      assert.ok(Math.abs(r.span - r.cap * r.natural) < .0001 && Math.abs(r.fitted - r.span / 2) < .0001);
      assert.equal(r.rasters, 1);
    }
    const ring = results.find(r => r.text === "回");
    assert.ok(ring && ring.counter > 30);
  });
