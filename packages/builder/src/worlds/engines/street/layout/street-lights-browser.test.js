import assert from "node:assert/strict";
import { test } from "vitest";
import { fileURLToPath } from "node:url";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("the actual lamp head and a bounded patch of pavement brighten in both nighttime painters",
  { skip: !driver, timeout: 20000 }, async t => {
    const { chromium } = await import(driver), { build } = await import("esbuild");
    const script = await build({
      bundle: true, write: false, format: "iife", platform: "browser", stdin: {
        resolveDir: fileURLToPath(new URL(".", import.meta.url)),
        contents: [
          'import {canalMetropolis} from "../../../../simulation/catalog/canal-ward.ts";',
          'import {metropolisScene} from "../canvas2d/street-models.js";',
          'import { streetLampPools } from "./street-lights.ts";',
          'import {cityLighting} from "../../../shared/canvas2d/city-lighting.js";',
          'import {cityPainter} from "../../../shared/canvas2d/city-painter.js";',
          "window.lampTest = { canalMetropolis, metropolisScene, streetLampPools, cityLighting, cityPainter };",
        ].join("\n"),
      }
    });
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ content: script.outputFiles[0].text });
    for (const era of ["modern", "roman"]) for (const software of [false, true]) {
      const result = await page.evaluate(({ era, software }) => {
        const { canalMetropolis, metropolisScene, streetLampPools, cityLighting, cityPainter } = window.lampTest;
        const design = canalMetropolis(1);
        design.cityArchitecture = era;
        const city = metropolisScene(design), lamp = city.streetPaths.lamps.at(-1);
        const canvas = document.createElement("canvas"), w = canvas.width = 290, h = canvas.height = 210;
        const context = canvas.getContext.bind(canvas);
        if (software) canvas.getContext = (type, options) => type === "2d" ? context(type, options) : null;
        else if (!context("webgl", { antialias: true, alpha: true })) throw Error("WebGL unavailable");
        const painter = cityPainter(canvas, city.mesh), pool = streetLampPools({ streetPaths: { lamps: [lamp] } });
        const scale = 35, ox = w / 2 - lamp.emission[0] * scale, oy = h / 2 - lamp.emission[2] * scale;
        const camera = {
          w, h, scale, ox, oy, front: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1],
          project: ([x, y, z]) => ({ x: ox + x * scale, y: oy + z * scale, depth: y })
        };
        const dest = document.createElement("canvas"); dest.width = w; dest.height = h;
        const read = dest.getContext("2d", { willReadFrequently: true });
        const draw = (light, enabled) => {
          painter.draw(camera, 1, null, null, cityLighting({ light }), enabled && { lamps: pool({ light }) });
          read.clearRect(0, 0, w, h); read.drawImage(canvas, 0, 0);
          return read.getImageData(0, 0, w, h).data;
        };
        const day = draw(1, true), ordinary = draw(0, false), lit = draw(0, true);
        let rim = 0, ground = 0, leaked = 0;
        for (let i = 0; i < lit.length; i += 4) {
          const x = i / 4 % w, y = Math.floor(i / 4 / w);
          if (Math.abs(x - w / 2) < 14 && Math.abs(y - h / 2) < 14 && lit[i] > 239 && lit[i + 1] > 185 && lit[i + 2] < 150 && day[i] < 225) rim++;
          if (lit[i] - ordinary[i] <= 5) continue;
          ground++;
          if (Math.hypot((x - ox) / scale - lamp.center[0], (y - oy) / scale - lamp.center[2]) > lamp.radius + .12) leaked++;
        }
        painter.dispose?.();
        return { rim, ground, leaked };
      }, { era, software });
      assert.ok(result.rim > 8 && result.ground > 1000, JSON.stringify(result));
      assert.equal(result.leaked, 0);
    }
  });
