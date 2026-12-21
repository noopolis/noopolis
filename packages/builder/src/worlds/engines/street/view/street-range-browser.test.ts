// Exercise the real key zoom and the pan clamp together. The home pose still fits the built map.
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT, emptyWorkspace } from "@noopolis/model";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { driver, launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

test("Rome can zoom beyond 7.2 km and pan over at least 3.6 by 3 km", { skip: !driver, timeout: 60000 }, async t => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const project = romeSociety();
  const url = new URL("../../../../../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor();
  const { span, dx, dz } = await page.locator("#orbit").evaluate(canvas => {
    const space = canvas.parentElement!, pane = space.parentElement!;
    const pose = (pan: number) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", {
      detail: { cityAnchor: [0, 0, 0], yaw: 0, tilt: 1, orbitPan: { x: pan, y: pan } },
    }));
    const camera = () => {
      const values = pane.dataset["camera"]!.split(" ").map(Number);
      const scale = values[2]!;
      return { span: values[0]! / scale, x: (values[0]! / 2 - values[3]!) / scale,
        z: (values[1]! / 2 - values[4]!) / scale / values[10]! };
    };
    pose(0);
    for (let i = 0; i < 6; i++) space.dispatchEvent(new KeyboardEvent("keydown", { key: "-" }));
    pose(10000);
    const nw = camera();
    pose(-10000);
    const se = camera();
    return { span: se.span, dx: se.x - nw.x, dz: se.z - nw.z };
  });
  assert.ok(span * CITY_UNIT > 7200);
  // The pane rounds its projection to six decimals.
  assert.ok(dx * CITY_UNIT >= 3599.9 && dz * CITY_UNIT >= 2999.9, JSON.stringify({ dx, dz }));
});
