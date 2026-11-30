// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { fileURLToPath } from "node:url";
import { drawNativeSign, measureNativeSign } from "./city-sign-native.ts";

test("preparing a native project outside a browser needs no font or drawing surface", () => {
  assert.equal(measureNativeSign("東京"), 0);
  assert.equal(drawNativeSign(null, "متحف", { height: 2, depth: .2 }), 0);
});

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("offline native contours match a whole Arabic line and CJK counters in a physical two-sided sign",
  { skip: !driver, timeout: 20000 }, async t => {
    const { chromium } = await import(driver), { build } = await import("esbuild");
    const script = await build({
      bundle: true, write: false, format: "iife", globalName: "type",
      entryPoints: [fileURLToPath(new URL("./city-sign-native.ts", import.meta.url))]
    });
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ content: script.outputFiles[0].text });
    const results = await page.evaluate(() => {
      const { drawNativeSign, measureNativeSign } = window.type;
      const fills = new Map(), native = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
        fills.set(text, (fills.get(text) || 0) + 1);
        return native.call(this, text, ...args);
      };
      const ink = { hex: "#225588" }, metal = { hex: "#336677" };
      function physical(text, height, depth, reverse = false, width) {
        const faces = [];
        const span = drawNativeSign({ face: (p, material, light = 1) => faces.push({ p, material, light }) },
          text, { x: 0, y: 0, z: 4, width, height, depth, face: ink, side: metal, reverse });
        return { faces, span };
      }
      const rows = [];
      for (const [text, rtl] of [["مدرسة ٢٤", true], ["東京", false], ["回", false]]) {
        const w = 320, h = 86, baseline = 55;
        const make = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c.getContext("2d", { willReadFrequently: true }); };
        const wanted = make(), seen = make();
        wanted.font = "600 40px system-ui, sans-serif"; wanted.direction = rtl ? "rtl" : "ltr";
        wanted.textAlign = "left"; wanted.textBaseline = "alphabetic";
        const cap = wanted.measureText("H").actualBoundingBoxAscent, metrics = wanted.measureText(text);
        native.call(wanted, text, w / 2 - (metrics.actualBoundingBoxRight - metrics.actualBoundingBoxLeft) / 2, baseline);
        const natural = measureNativeSign(text);
        const { faces, span } = physical(text, cap, .8);
        for (const { p, material } of faces) if (material === ink) {
          seen.beginPath();
          for (const [i, [x, y]] of p.entries()) if (i) seen.lineTo(w / 2 + x, baseline - y); else seen.moveTo(w / 2 + x, baseline - y);
          seen.closePath(); seen.fill();
        }
        const a = wanted.getImageData(0, 0, w, h).data, b = seen.getImageData(0, 0, w, h).data;
        const mask = new Uint8Array(w * h); let union = 0, overlap = 0;
        for (let i = 0; i < mask.length; i++) {
          const aa = a[i * 4 + 3] >= 104, bb = b[i * 4 + 3] >= 104;
          if (aa || bb) union++; if (aa && bb) overlap++;
          mask[i] = bb ? 1 : 0;
        }
        // A counter is empty space completely enclosed by the ink contour.
        const queue = [0]; mask[0] = 2;
        for (let j = 0; j < queue.length; j++) {
          const k = queue[j];
          for (const n of [k % w ? k - 1 : -1, k % w < w - 1 ? k + 1 : -1, k - w, k + w])
            if (n >= 0 && n < mask.length && mask[n] === 0) { mask[n] = 2; queue.push(n); }
        }
        const back = physical(text, cap * 2, 1.7, true, span / 2);
        const front = faces.filter(f => f.material === ink), reverse = back.faces.filter(f => f.material === ink);
        const reflected = front.every(({ p }, i) => p.every(([x, y, z], j) => {
          const q = reverse[i].p[j];
          return Math.abs(x * .5 + q[0]) < .00001 && Math.abs(y * .5 - q[1]) < .00001 && Math.abs(z - 4.8) < .00001 && Math.abs(q[2] - 2.3) < .00001;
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
    assert.ok(results.find(r => r.text === "回").counter > 30);
  });
