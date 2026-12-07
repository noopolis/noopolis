import assert from "node:assert/strict";
import { test } from "vitest";
import { fileURLToPath } from "node:url";
import type { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import type { cityLighting } from "../../../shared/layout/city-lighting.ts";
import type { testPainter } from "../../../shared/view/painter-test-support.ts";
import type { drawnMetropolisScene } from "../three/street-drawing.ts";
import type { streetLampPools } from "./street-lights.ts";
import type { Point, SceneCamera } from "../../../shared/layout/scene-camera.ts";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";

// The bundle the page loads onto window.
declare global {
  interface Window { lampTest: LampTest }
}
interface LampTest {
  amsterdamGrid: typeof amsterdamGrid;
  metropolisScene: typeof drawnMetropolisScene;
  streetLampPools: typeof streetLampPools;
  cityLighting: typeof cityLighting;
  testPainter: typeof testPainter;
}

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("the actual lamp head and a bounded patch of pavement brighten in both nighttime painters",
  { skip: !driver, timeout: 20000 }, async t => {
    const { build } = await import("esbuild");
    const script = await build({
      bundle: true, write: false, format: "iife", platform: "browser", stdin: {
        resolveDir: fileURLToPath(new URL(".", import.meta.url)),
        contents: [
          'import {amsterdamGrid} from "../../../../simulation/catalog/city-slices.ts";',
          'import {drawnMetropolisScene as metropolisScene} from "../three/street-drawing.ts";',
          'import { streetLampPools } from "./street-lights.ts";',
          'import {cityLighting} from "../../../shared/layout/city-lighting.ts";',
          'import {testPainter} from "../../../shared/view/painter-test-support.ts";',
          "window.lampTest = { amsterdamGrid, metropolisScene, streetLampPools, cityLighting, testPainter };",
        ].join("\n"),
      }
    });
    const browser = await launchChrome();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ content: script.outputFiles[0]?.text ?? "" });
    for (const era of ["modern", "roman"]) for (const software of [false, true]) {
      const result = await page.evaluate(({ era, software }: { era: string; software: boolean }) => {
        const { amsterdamGrid, metropolisScene, streetLampPools, cityLighting, testPainter } = window.lampTest;
        const design = amsterdamGrid(1, { layout: "metropolis" });
        design.cityArchitecture = era;
        const city = metropolisScene(design), lamp = city.streetPaths.lamps.at(-1);
        if (!lamp) throw new Error("the scene has no lamp");
        const canvas = document.createElement("canvas"), w = canvas.width = 290, h = canvas.height = 210;
        const painter = testPainter(software ? "software" : "webgl", canvas, city.mesh), pool = streetLampPools({ streetPaths: { lamps: [lamp] } });
        const scale = 35, ox = w / 2 - lamp.emission[0] * scale, oy = h / 2 - lamp.emission[2] * scale;
        const camera = {
          w, h, scale, ox, oy, front: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1],
          project: ([x = 0, y = 0, z = 0]: Point) => ({ x: ox + x * scale, y: oy + z * scale, depth: y })
        } as unknown as SceneCamera; // the painters read only the view axes and project()
        const dest = document.createElement("canvas"); dest.width = w; dest.height = h;
        const read = dest.getContext("2d", { willReadFrequently: true });
        if (!read) throw new Error("no 2d context");
        const px = (data: Uint8ClampedArray, i: number): number => data[i] ?? 0;
        const draw = (light: number, enabled: boolean) => {
          painter.draw(camera, 1, null, null, cityLighting({ light }, undefined), enabled && { lamps: pool({ light }) });
          read.clearRect(0, 0, w, h); read.drawImage(canvas, 0, 0);
          return read.getImageData(0, 0, w, h).data;
        };
        const day = draw(1, true), ordinary = draw(0, false), lit = draw(0, true);
        let rim = 0, ground = 0, leaked = 0;
        for (let i = 0; i < lit.length; i += 4) {
          const x = i / 4 % w, y = Math.floor(i / 4 / w);
          if (Math.abs(x - w / 2) < 14 && Math.abs(y - h / 2) < 14 && px(lit, i) > 239 && px(lit, i + 1) > 185 && px(lit, i + 2) < 150 && px(day, i) < 225) rim++;
          if (px(lit, i) - px(ordinary, i) <= 5) continue;
          ground++;
          if (Math.hypot((x - ox) / scale - lamp.center[0], (y - oy) / scale - lamp.center[2]) > lamp.radius + .12) leaked++;
        }
        painter.dispose();
        return { rim, ground, leaked };
      }, { era, software });
      assert.ok(result.rim > 8 && result.ground > 1000, JSON.stringify(result));
      assert.equal(result.leaked, 0);
    }
  });
