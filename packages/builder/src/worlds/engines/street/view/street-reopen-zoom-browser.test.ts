// A world reopened with a camera an earlier visit left past the zoom range (a follow or a flight can) opens within the
// range the wheel and buttons keep to, never zoomed a million percent onto a blank screen.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

const driver = process.env["NOOPOLIS_PLAYWRIGHT"];

test("a reopened world brings a kept zoom past the range back into it", { skip: !driver, timeout: 60000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const s = gridSociety(12);
  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.search = new URLSearchParams({ page: "canvas", project: s.id }).toString();
  url.hash = "world";
  await page.context().setOffline(true);
  const kept = { cityVersion: 2, cityTourSeen: true, view: "3d", focus: s.id, zoom: 1e6, orbitPan: { x: 0, y: 0 } };
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: s.id, societies: [s] },
    { ["noopolis.view.v2." + s.id]: JSON.stringify(kept) });
  const world = page.locator('[data-pane="world"]');
  await world.locator('.orbit-pane[data-world-layer="meshes"]').waitFor();
  const shown = Number(await world.locator("[data-zoom]").getAttribute("data-zoom-level"));
  // Past the range this reads in the tens of millions of percent; the buttons and wheel stop near ten thousand.
  assert.ok(shown > 0 && shown <= 50000, shown + "%");
});
