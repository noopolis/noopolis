// @ts-nocheck
import { openIntervene } from "../../../../../scripts/world-toolbox-driver.ts";
import { choosePlace } from "../../../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { registryWorld } from "../../../../simulation/catalog/index.ts";
import { emptyWorkspace, STORAGE } from "@noopolis/model";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const options = { skip: !driver, timeout: 60000 };

async function openTown(t, { phone = false, place, rotation } = {}) {
  const { chromium } = await import(driver);
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    reducedMotion: phone ? "reduce" : "no-preference",
  });
  page.setDefaultTimeout(14000);
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  t.onTestFinished(() => {
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  });

  const s = registryWorld("society/european-summit-district");
  await page.addInitScript(
    ({ key, workspace, phone, rotation }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
      const viewKey = "noopolis.view.v2." + workspace.active;
      if (rotation && !sessionStorage.getItem(viewKey))
        sessionStorage.setItem(viewKey, JSON.stringify({ view: "3d", cityVersion: 2, ...rotation }));
      if (phone) {
        const context = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return /^webgl/.test(type) ? null : context.call(this, type, ...args);
        };
      }
      window.tourPhases = [];
      let firstCanvas;
      new MutationObserver((records) => {
        const pane = records.at(-1).target;
        const phase = pane.dataset.tour;
        if (window.tourPhases.at(-1)?.phase === phase) return;
        const canvas = pane.querySelector("canvas");
        firstCanvas ||= canvas;
        window.tourPhases.push({
          phase,
          time: performance.now(),
          zoom: parseInt(document.querySelector("[data-zoom]").textContent),
          sameCanvas: firstCanvas === canvas,
          url: location.href,
        });
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-tour"] });
    },
    { key: STORAGE, workspace: { ...emptyWorkspace(), active: s.id, societies: [s] }, phone, rotation },
  );

  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", s.id);
  if (place) url.searchParams.set("place", place);
  url.hash = "city";
  await page.context().setOffline(true);
  await page.goto(url.href);
  return { page, s, url: url.href };
}

test(
  "the opening tour pauses over the town and enters a real home on the same canvas until a pan interrupts replay",
  options,
  async (t) => {
    const { page, s, url } = await openTown(t);
    const pane = page.locator(".city-pane"),
      space = page.locator(".orbit-space");
    await page.locator('[data-tour="complete"]').waitFor();
    const phases = await page.evaluate(() => window.tourPhases);
    const [approach, pause, entry, complete] = phases.filter((p) => p.phase !== "idle");
    assert.deepEqual(
      [approach, pause, entry, complete].map((p) => p.phase),
      ["approaching", "pause", "entering", "complete"],
    );
    assert.ok(approach.zoom < pause.zoom && pause.zoom === 100);
    assert.ok(entry.time - pause.time >= 2000);
    assert.ok(entry.zoom === pause.zoom && complete.zoom > entry.zoom);
    assert.ok(phases.every((p) => p.sameCanvas && p.url === url));

    assert.equal(await space.getAttribute("data-mode"), "pan");
    assert.equal(await pane.getAttribute("data-city-scope"), s.id);
    assert.equal(await pane.getAttribute("data-cutaway"), "moss-household");
    assert.equal(await pane.getAttribute("data-cut-depth"), "1");
    await page.waitForFunction(() => Number(document.querySelector(".live-dock")?.dataset.liveTick) >= 5);
    await page.getByRole("button", { name: "Pause live simulation" }).click();
    const residents = await page
      .locator(".city-resident:visible")
      .evaluateAll((els) => els.map((el) => el.dataset.orbitId));
    assert.deepEqual(residents, ["pip-8"], "Pip is home while Moss is at the clinic");
    assert.ok((await page.locator(".city-room:visible").count()) >= 4);
    const strokes = await page
      .locator(".city-wall-contours .facade, .city-wall-contours .partition")
      .evaluateAll((els) =>
        els.map((el) => [
          el.getAttribute("d"),
          getComputedStyle(el).strokeDasharray,
          getComputedStyle(el).pointerEvents,
        ]),
      );
    assert.equal(strokes.length, 2);
    assert.match(await page.locator(".city-wall-contours .perimeter").getAttribute("d"), /^M.*Z$/);
    for (const [line, dashes, events] of strokes) {
      assert.ok(line.startsWith("M"));
      assert.notEqual(dashes, "none");
      assert.equal(events, "none");
    }
    await page.getByRole("button", { name: "Replay tour" }).click();
    await page.locator('[data-tour="pause"]').waitFor();
    const rect = await space.boundingBox();
    await page.mouse.move(rect.x + 18, rect.y + rect.height - 18);
    await page.mouse.down();
    await page.mouse.move(rect.x + 55, rect.y + rect.height - 32, { steps: 3 });
    await page.mouse.up();
    await page.locator('[data-tour="stopped"]').waitFor();
    const landmark = page.locator('.city-building[data-orbit-id="hospital"]');
    const placement = await landmark.getAttribute("style");
    // Wait past the scheduled departure and confirm the visitor still owns this view.
    await page.waitForTimeout(2400);
    assert.equal(await pane.getAttribute("data-tour"), "stopped");
    assert.equal(await landmark.getAttribute("style"), placement);
    await page.reload();
    await page.locator('[data-tour="idle"]').waitFor();
    assert.equal(await landmark.getAttribute("style"), placement);
  },
);

test(
  "reduced motion opens the rooms immediately on an offline phone with software rendering",
  options,
  async (t) => {
    const { page } = await openTown(t, { phone: true });
    await page.locator('[data-tour="idle"]').waitFor();
    assert.equal(await page.locator("[data-zoom]").innerText(), "100%");
    await page.getByRole("button", { name: "Show interior" }).click();
    const home = page.locator('[data-tour="complete"][data-cutaway="moss-household"][data-cut-depth="1"]');
    await home.waitFor();
    assert.deepEqual(await page.evaluate(() => window.tourPhases.map((p) => p.phase)), ["idle", "complete"]);
    const solidPixels = await page.locator("#orbit").evaluate((c) => {
      const pixels = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] === 255) n++;
      return n / (pixels.length / 4);
    });
    assert.ok(solidPixels > 0.1);
    const resident = home.locator('.city-resident[data-orbit-id="moss-4"]');
    await resident.click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "moss-4");
    await page.getByRole("button", { name: "Close inspector" }).click();
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    assert.equal(await page.locator(".city-pane").getAttribute("data-cut-depth"), "0");
    assert.equal(await page.locator(".city-wall-contours").isVisible(), false);
    await page.setViewportSize({ width: 720, height: 380 });
    await page.getByRole("button", { name: "Show interior" }).click();
    await home.waitFor();
    assert.ok((await home.locator(".city-room:visible").count()) >= 2);
  },
);

test(
  "a house link and a previously rotated town keep the camera under the visitor's control",
  options,
  async (t) => {
    const { page } = await openTown(t, { place: "quill-household" });
    await page.locator('[data-city-scope="quill-household"] .city-resident:visible').first().waitFor();
    assert.equal(await page.locator("[data-city-tour-button]").count(), 0);
    await page.locator(".orbit-path button").first().click();
    await page.locator('[data-tour="idle"]').waitFor();
    await page.getByRole("button", { name: "Play tour" }).click();
    await page.getByRole("button", { name: "Stop tour" }).click();
    assert.equal(await page.locator(".city-pane").getAttribute("data-tour"), "stopped");
    const rotated = await openTown(t, { rotation: { yaw: 0.3, tilt: 0.81 } });
    await rotated.page.locator('[data-tour="idle"]').waitFor();
    assert.equal(await rotated.page.locator("[data-zoom]").innerText(), "100%");
  },
);

test("every street tool remains tappable beside Add in a phone, landscape and split World view", options, async t => {
  const { page } = await openTown(t, { phone: true });
  const world = page.locator('[data-pane="world"]');
  await openIntervene(world);
  await world.getByRole("button", { name: "Close road", exact: true }).waitFor();
  async function checkTools(width, height, extra) {
    await page.setViewportSize({ width, height });
    await openIntervene(world);
    await checkVisible(width, height);
    await world.getByLabel(extra, { exact: true }).or(world.getByRole("button", { name: extra, exact: true })).first().waitFor();
    await checkVisible(width, height);
  }
  async function checkVisible(width, height) {
    const result = await world.evaluate(root => {
      const pane = root.querySelector(".street-pane").getBoundingClientRect();
      const controls = [...root.querySelectorAll(".city-intervene-toggle, .view-layers > button, :is(.city-toolbar-panel, .building-toolbar) > :not(.street-tool-palette), .street-tool-palette button, .add-wrap > button, .stage-tools > button")]
        .filter(el => el.getClientRects().length && !el.closest("[hidden]"));
      return controls.flatMap(el => {
        const rect = el.getBoundingClientRect(), name = el.getAttribute("aria-label") ||
          el.querySelector("select")?.getAttribute("aria-label") || el.textContent;
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        if (!el.contains(hit) || rect.left < pane.left || rect.right > pane.right || rect.bottom > pane.bottom) return [name];
        if (el.closest(".city-toolbar") && pane.width <= 850 && rect.height < 36) return [name + " is too short"];
        return [];
      });
    });
    assert.deepEqual(result, [], width + "×" + height);
    await page.waitForFunction(() => {
      const canvas = document.querySelector(".street-pane #orbit");
      return canvas.height === Math.round(canvas.parentElement.clientHeight * Math.min(devicePixelRatio, 2));
    });
  }
  for (const [w, h] of [[320, 740], [390, 844], [720, 380]]) await checkTools(w, h, "Show interior");
  await page.setViewportSize({ width: 1000, height: 680 });
  await page.getByRole("button", { name: "Split", exact: true }).click();
  await checkTools(1000, 680, "Show interior");
  await choosePlace(world, "summit-venue");
  await checkTools(1000, 680, "Find a room");
  await checkTools(320, 680, "Find a room");
  await openIntervene(world);
  const space = await world.locator(".orbit-space").boundingBox(), target = await world.getByRole("button", { name: "Close road" }).boundingBox();
  assert.ok(space.height >= 2 * target.height, "Room labels need at least two rows of canvas in a narrow split view");
});
