import { openIntervene } from "../../../../../scripts/world-toolbox-driver.ts";
import { choosePlace } from "../../../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import { test, type TestContext } from "vitest";
import { summitNeighborhood } from "../../../../simulation/catalog/summit-neighborhood-test-support.ts";
import { emptyWorkspace, type Society } from "@noopolis/model";
import { blankProject, organizationStart } from "../../../../simulation/catalog/index.ts";
import { driver, launchChrome as launch } from "../../../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";
import { idleFor, painted } from "../../../../../scripts/time-driver.ts";

const options = { skip: !driver, timeout: 60000 };

// V33 hides .world-hud at rest; expanding Live trends (and the phone HUD drawer when narrow) exposes its tour and room controls.
async function showWorldHud(scope: Page | Locator): Promise<void> {
  const page: Page = "goto" in scope ? scope : scope.page();
  const hud = scope.locator(".orbit-pane > .world-hud");
  if (!(await hud.isVisible())) {
    const measure = page.locator('[data-v33-tool="measure"]');
    if ((await measure.getAttribute("aria-expanded")) !== "true") await measure.click();
    await page.getByRole("button", { name: /^Live trends/ }).click();
    await hud.waitFor({ state: "visible" });
    if ((await measure.getAttribute("aria-expanded")) === "true") await measure.click();
  }
  const expand = hud.locator(".v33-hud-expand");
  if (await expand.isVisible() && (await expand.getAttribute("aria-expanded")) !== "true") await expand.click();
}

// One recorded change of the tour's phase, read back from the page.
interface TourPhase { phase: string | undefined; time: number; zoom: number; sameCanvas: boolean; url: string }
declare global {
  var tourPhases: TourPhase[];
}
interface TownOptions { phone?: boolean; place?: string; rotation?: { yaw: number; tilt: number }; clock?: boolean; project?: Society }

async function openTown(t: TestContext, { phone = false, place, rotation, clock = false, project }: TownOptions = {}) {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    reducedMotion: phone ? "reduce" : "no-preference",
  });
  if (clock) await page.clock.install();
  const errors: string[] = [],
    requests: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  t.onTestFinished(() => {
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  });

  const s = project ?? summitNeighborhood();
  await page.addInitScript(
    ({ phone }) => {
      if (phone) {
        const context: (this: HTMLCanvasElement, type: string, options?: unknown) => RenderingContext | null =
          HTMLCanvasElement.prototype.getContext;
        Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
          value(this: HTMLCanvasElement, type: string, options?: unknown) {
            return /^webgl/.test(type) ? null : context.call(this, type, options);
          },
        });
      }
      window.tourPhases = [];
      let firstCanvas: HTMLCanvasElement | null | undefined;
      new MutationObserver((records) => {
        const pane = records.at(-1)?.target;
        if (!(pane instanceof HTMLElement)) return;
        const phase = pane.dataset["tour"];
        if (window.tourPhases.at(-1)?.phase === phase) return;
        // The layout preview has its own temporary canvas. Track the world that the tour actually draws.
        const canvas = pane.querySelector<HTMLCanvasElement>("canvas#orbit");
        firstCanvas ||= canvas;
        window.tourPhases.push({
          phase,
          time: performance.now(),
          zoom: Number(document.querySelector<HTMLElement>("[data-zoom]")?.dataset["zoomLevel"]),
          sameCanvas: canvas !== null && firstCanvas === canvas,
          url: location.href,
        });
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-tour"] });
    },
    { phone },
  );

  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", s.id);
  if (place) url.searchParams.set("place", place);
  url.hash = "city";
  await page.context().setOffline(true);
  const view = rotation ? { ["noopolis.view.v2." + s.id]: JSON.stringify({ view: "3d", cityVersion: 2, ...rotation }) } : {};
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: s.id, societies: [s] }, view);
  return { page, s, url: url.href };
}

test(
  "the opening tour pauses over the town and enters a real home on the same canvas until a pan interrupts replay",
  options,
  async (t) => {
    const { page, s, url } = await openTown(t, { clock: true });
    const pane = page.locator(".city-pane"),
      space = page.locator(".orbit-space");
    await page.locator('[data-tour="complete"]').waitFor();
    const phases = await page.evaluate(() => window.tourPhases);
    const [approach, pause, entry, complete] = phases.filter((p) => p.phase !== "idle");
    assert.ok(approach && pause && entry && complete);
    assert.deepEqual(
      [approach, pause, entry, complete].map((p) => p.phase),
      ["approaching", "pause", "entering", "complete"],
    );
    assert.ok(approach.zoom < pause.zoom && pause.zoom === 100);
    assert.ok(entry.time - pause.time >= 2000);
    assert.ok(entry.zoom === pause.zoom && complete.zoom > entry.zoom);
    for (const phase of phases) {
      assert.ok(phase.sameCanvas, phase.phase + " replaced the world canvas");
      assert.equal(phase.url, url, phase.phase + " navigated away");
    }

    assert.equal(await space.getAttribute("data-mode"), "pan");
    assert.equal(await pane.getAttribute("data-city-scope"), s.id);
    assert.equal(await pane.getAttribute("data-cutaway"), "moss-household");
    assert.equal(await pane.getAttribute("data-cut-depth"), "1");
    await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= 5);
    await page.getByRole("button", { name: "Pause live simulation" }).click();
    const residents = await page
      .locator(".city-resident[data-place-kind=person]:visible")
      .evaluateAll((els) => els.map((el) => el instanceof HTMLElement ? el.dataset["orbitId"] : undefined));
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
    assert.match((await page.locator(".city-wall-contours .perimeter").getAttribute("d")) ?? "", /^M.*Z$/);
    for (const [line, dashes, events] of strokes) {
      assert.ok(line?.startsWith("M"));
      assert.notEqual(dashes, "none");
      assert.equal(events, "none");
    }
    await showWorldHud(page);
    await page.getByRole("button", { name: "Replay tour" }).click();
    await page.locator('[data-tour="pause"]').waitFor();
    const rect = await space.boundingBox();
    assert.ok(rect);
    await page.mouse.move(rect.x + 18, rect.y + rect.height - 18);
    await page.mouse.down();
    await page.mouse.move(rect.x + 55, rect.y + rect.height - 32, { steps: 3 });
    await page.mouse.up();
    await page.locator('[data-tour="stopped"]').waitFor();
    const landmark = page.locator('.city-building[data-orbit-id="hospital"]');
    // Labels follow the pan on the next frame.
    await painted(page);
    const placement = await landmark.getAttribute("style");
    // Run past the scheduled departure and confirm the visitor still owns this view.
    await idleFor(page, 2400);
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
    assert.equal(await page.locator("[data-zoom]").getAttribute("data-zoom-level"), "100");
    await showWorldHud(page);
    await page.getByRole("button", { name: "Show interior" }).click();
    const home = page.locator('[data-tour="complete"][data-cutaway="moss-household"][data-cut-depth="1"]');
    await home.waitFor();
    assert.deepEqual(await page.evaluate(() => window.tourPhases.map((p) => p.phase)), ["idle", "complete"]);
    const solidPixels = await page.locator("#orbit").evaluate((c) => {
      if (!(c instanceof HTMLCanvasElement)) return 0;
      const context = c.getContext("2d");
      if (!context) return 0;
      const pixels = context.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] === 255) n++;
      return n / (pixels.length / 4);
    });
    assert.ok(solidPixels > 0.1);
    const resident = home.locator('.city-resident[data-place-kind=person][data-orbit-id="pip-8"]');
    await resident.click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "pip-8");
    await page.getByRole("button", { name: "Close inspector" }).click();
    await page.locator(".orbit-space").first().focus();
    await page.keyboard.press("Home");
    assert.equal(await page.locator(".city-pane").getAttribute("data-cut-depth"), "0");
    assert.equal(await page.locator(".city-wall-contours").isVisible(), false);
    await page.setViewportSize({ width: 720, height: 380 });
    await showWorldHud(page);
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
    await page.locator('[data-city-scope="quill-household"] .city-resident[data-place-kind=person]:visible').first().waitFor();
    assert.equal(await page.locator("[data-city-tour-button]").count(), 0);
    await page.locator(".v33-interior-exit").click();
    await page.locator('[data-tour="idle"]').waitFor();
    await showWorldHud(page);
    await page.getByRole("button", { name: "Play tour" }).click();
    await page.getByRole("button", { name: "Stop tour" }).click();
    assert.equal(await page.locator(".city-pane").getAttribute("data-tour"), "stopped");
    const rotated = await openTown(t, { rotation: { yaw: 0.3, tilt: 0.81 } });
    await rotated.page.locator('[data-tour="idle"]').waitFor();
    assert.equal(await rotated.page.locator("[data-zoom]").getAttribute("data-zoom-level"), "100");
  },
);

test("every street tool remains tappable beside Add in a phone, landscape and split World view", options, async (t) => {
  const { page } = await openTown(t, { phone: true });
  const world = page.locator('[data-pane="world"]');
  // The street tools mount with the town, after its first frame.
  await page.locator('[data-tour="idle"]').waitFor();
  await openIntervene(world);
  await world.getByRole("button", { name: "Close road", exact: true }).waitFor();
  async function checkTools(width: number, height: number, extra: string): Promise<void> {
    await page.setViewportSize({ width, height });
    await openIntervene(world);
    // Edit mode opens the World builder; it docks beside the street tools instead of covering them.
    assert.ok(await page.getByRole("region", { name: "World builder" }).isVisible());
    await checkVisible(width, height);
    // The live tools (interior, room finder) belong to Live mode since Edit world replaced Intervene.
    await openIntervene(world, false);
    await showWorldHud(world);
    await world.getByLabel(extra, { exact: true }).or(world.getByRole("button", { name: extra, exact: true })).first().waitFor();
    await checkVisible(width, height);
  }
  async function checkVisible(width: number, height: number): Promise<void> {
    const check = (selector: string): Promise<(string | null)[]> => world.evaluate((root, sel) => {
      const pane = (root.querySelector(".street-pane") ?? root).getBoundingClientRect();
      const controls = [...root.querySelectorAll(sel)]
        .filter(el => el.getClientRects().length && !el.closest("[hidden]") && getComputedStyle(el).visibility !== "hidden");
      return controls.flatMap(el => {
        const rect = el.getBoundingClientRect(), name = el.getAttribute("aria-label") ||
          el.querySelector("select")?.getAttribute("aria-label") || el.textContent;
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        if (!el.contains(hit) || rect.left < pane.left || rect.right > pane.right || rect.bottom > pane.bottom) return [name];
        if (el.closest(".city-toolbar") && pane.width <= 850 && rect.height < 36) return [name + " is too short"];
        return [];
      });
    }, selector);
    const baseSel = ".city-intervene-toggle, :is(.city-toolbar-panel, .building-toolbar) > :not(.street-tool-palette), .street-tool-palette button, .add-wrap > button";
    const dockSel = ".view-layers > button, .map-dock-camera button";
    const result = await check(baseSel);
    if (await world.locator(".map-dock .city-minimap:visible").count()) {
      await world.locator(".map-dock").hover();
      await world.locator(".map-dock .map-dock-camera").waitFor({ state: "visible" });
      result.push(...await check(dockSel));
      await page.mouse.move(0, 0);
    } else {
      result.push(...await check(dockSel));
    }
    assert.deepEqual(result, [], width + "×" + height);
    await page.waitForFunction(() => {
      const canvas = document.querySelector<HTMLCanvasElement>(".street-pane #orbit");
      return !!canvas?.parentElement && canvas.height === Math.round(canvas.parentElement.clientHeight * Math.min(devicePixelRatio, 2));
    });
  }
  const sizes: [number, number][] = [[320, 740], [390, 844], [720, 380]];
  for (const [w, h] of sizes) await checkTools(w, h, "Show interior");
  await page.setViewportSize({ width: 1000, height: 680 });
  await page.getByRole("button", { name: "Split", exact: true }).click();
  await checkTools(1000, 680, "Show interior");
  await choosePlace(world, "summit-venue");
  await checkTools(1000, 680, "Find a room");
  await checkTools(320, 680, "Find a room");
  await openIntervene(world);
  const space = await world.locator(".orbit-space").boundingBox(), target = await world.getByRole("button", { name: "Close road" }).boundingBox();
  assert.ok(space && target);
  assert.ok(space.height >= 2 * target.height, "Room labels need at least two rows of canvas in a narrow split view");
});

test("an organization that opens on its own floor stays in the street once its interior is closed", options, async (t) => {
  const { page } = await openTown(t, { project: blankProject("Studio", "organization", organizationStart), clock: true });
  const pane = page.locator(".city-pane");
  await pane.locator(".city-resident[data-place-kind=person]:visible").first().waitFor();
  assert.ok(await pane.getAttribute("data-cutaway"), "it opens on its own floor");
  await page.getByRole("button", { name: "Close interior" }).click();
  await page.locator('[data-tour="idle"]').waitFor();
  // Run past the time the intro would take to fly back in and confirm the visitor still owns this view.
  await idleFor(page, 6000);
  assert.equal(await pane.getAttribute("data-tour"), "idle");
  assert.equal(await pane.getAttribute("data-cutaway"), "");
  assert.deepEqual(await page.evaluate(() => window.tourPhases.map((p) => p.phase)), ["idle"]);
});
