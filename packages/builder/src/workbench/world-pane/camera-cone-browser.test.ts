// The map's direction cones: a cone is the lens the feed really renders, whatever the angle or fallback, and on a phone it
// points the way its building faces on the map as drawn, stretched or not.
import assert from "node:assert/strict";
import { beforeAll, describe, onTestFinished, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace } from "@noopolis/model";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { angle, apart, lensOf, openFeed, panel, pick, reopen, society } from "./camera-feed-test-support.ts";
import { sharedScenes } from "./shared-scene-test-support.ts";
import { settle } from "./v33-browser-test-support.ts";

// Whether each control is whole inside the panel's body as first drawn (no scrolling) and at least a finger tall.
const inFirstView = (page: Page, selectors: readonly string[]) => page.evaluate((list) => {
  const body = document.querySelector(".v33-systems-panel .v33-sys-body")?.getBoundingClientRect();
  return list.map((selector) => {
    const box = document.querySelector(`.v33-systems-panel .v33-sys-body > ${selector}`)?.getBoundingClientRect();
    return { selector, shown: !!box && !!body && box.top >= body.top - 1 && box.bottom <= body.bottom + 1, tall: (box?.height ?? 0) >= 44 };
  });
}, selectors);
async function coneFor(page: Page, name: string): Promise<number[]> {
  for (let step = 0; step < 4 && !(await panel(page).locator('[data-sys-field="locations"]').isVisible()); step++) await panel(page).getByRole("button", { name: "Back" }).click();
  await panel(page).locator('[data-sys-field="locations"]').click();
  await panel(page).locator('[data-map="plan"]').waitFor({ timeout: 60_000 });
  const id = await panel(page).locator(".v33-cam-pin").evaluateAll((pins, label) => pins.find((pin) => (pin.getAttribute("aria-label") ?? "").endsWith(`, ${label}`))?.getAttribute("data-pin") ?? "", name);
  return (await panel(page).locator(`[data-cone="${id}"]`).getAttribute("data-facing") ?? "").split(" ").map(Number);
}

describe.skipIf(!driver)("V33 camera cones", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await scenes.close(); await browser.close(); await site.close(); };
  });
  // The desktop tests take turns on one city, which a test gets only as it first opened.
  const scenes = sharedScenes(() => browser, () => site.origin);

  test("the map cone is the rendered lens for the desk view, the overhead switch and the fallback", { timeout: 400_000 }, async () => {
    const { page, errors } = await scenes.take(society());
    await openFeed(page, "Lobby");
    await pick(page, "desk");
    const seen = await lensOf(page);
    const cone = await coneFor(page, "Lobby");
    assert.ok(apart(seen, cone) < 3, `desk: the cone ${cone} is the rendered lens ${seen}`);
    await reopen(page, "Lobby");
    await pick(page, "overhead");
    const flat = await lensOf(page), flatCone = await coneFor(page, "Lobby");
    assert.ok(apart(flat, flatCone) < 3, `overhead: the cone ${flatCone} is the rendered lens ${flat}`);
    assert.ok(apart(seen, flat) > 10, "the two angles look different ways");
    assert.deepEqual(errors, []);
  });

  test("the map cone follows the overhead fallback where a place has no desk and plant", { timeout: 300_000 }, async () => {
    const { page, errors } = await scenes.take(society());
    await openFeed(page, "Home");
    await angle(page, "desk").click();
    await panel(page).locator('[data-hint="angle"]').waitFor({ timeout: 90_000 });
    const seen = await lensOf(page), cone = await coneFor(page, "Home");
    assert.ok(apart(seen, cone) < 3, `fallback: the cone ${cone} is the rendered lens ${seen}`);
    assert.deepEqual(errors, []);
    await reopen(page, "Home");
    await angle(page, "overhead").click();
  });

  for (const [name, width, height] of [["a small phone", 360, 640], ["a phone", 390, 844]] as const) {
    test(`on ${name} a touch picks the angle, Access stays reachable, and each cone turns by the map as drawn`, { timeout: 300_000 }, async () => {
      const s = society();
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
      onTestFinished(() => page.close().catch(() => undefined));
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
      await openWithWorkspace(page, `${site.origin}canvas/?project=${s.id}#world`, { ...emptyWorkspace(), active: s.id, societies: [s] });
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      await settle(page);
      const wanted = (list: readonly { selector: string; shown: boolean; tall: boolean }[]) => list.every((c) => c.shown && c.tall);
      await openFeed(page, "Lobby", async () => {
        await settle(page);
        const wall = await inFirstView(page, ['[data-sys-field="detail"]', '[data-sys-field="watch"]']);
        assert.ok(wanted(wall), `the wall's Detail and Who can watch are in the first view on ${name}: ${JSON.stringify(wall)}`);
      });
      const feed = await inFirstView(page, ['[data-sys-field="access"]', '[data-action="deactivate"]']);
      assert.ok(wanted(feed), `Access and the camera switch are in the first view on ${name}: ${JSON.stringify(feed)}`);
      const reach = async () => page.evaluate(() => {
        const access = document.querySelector('.v33-systems-panel [data-sys-field="access"]')?.getBoundingClientRect();
        const dock = document.querySelector(".live-dock, [data-live-dock]")?.getBoundingClientRect();
        return { bottom: access?.bottom ?? Infinity, top: dock?.top ?? innerHeight };
      });
      await angle(page, "desk").tap();
      await page.waitForFunction(() => document.querySelector(".v33-cam-render")?.getAttribute("data-eye") === "desk", undefined, { timeout: 90_000 });
      await panel(page).locator('[data-sys-field="access"]').scrollIntoViewIfNeeded();
      const seen = await reach();
      assert.ok(seen.bottom <= seen.top, `Access is above the timeline once scrolled to (${JSON.stringify(seen)})`);
      await panel(page).locator('[data-sys-field="access"]').tap();
      await panel(page).getByText("Station role").waitFor({ timeout: 30_000 });
      const preview = await inFirstView(page, ['[data-action="preview-operator"]']);
      assert.ok(wanted(preview), `Preview as operator is in the first view on ${name}: ${JSON.stringify(preview)}`);
      // Back through the pages to the station, where the locations map opens.
      for (let step = 0; step < 4 && !(await panel(page).locator('[data-sys-field="locations"]').isVisible()); step++) await panel(page).getByRole("button", { name: "Back" }).tap();
      await panel(page).locator('[data-sys-field="locations"]').tap();
      await panel(page).locator('[data-map="plan"]').waitFor({ timeout: 60_000 });
      const stretch = await panel(page).locator(".v33-cam-cone").evaluateAll((cones) => {
        const map = document.querySelector<HTMLElement>(".v33-cam-map");
        const [w = 1, h = 1] = (map?.dataset["span"] ?? "1 1").split(" ").map(Number);
        return cones.map((cone) => {
          const [fx = 0, fz = 0] = (cone.getAttribute("data-facing") ?? "").split(" ").map(Number);
          const want = Math.atan2(fx * (map?.clientWidth ?? 1) / w, fz * (map?.clientHeight ?? 1) / h) * 180 / Math.PI;
          const plain = Math.atan2(fx, fz) * 180 / Math.PI;
          return { drawn: Number(cone.getAttribute("data-angle")), want, plain };
        });
      });
      assert.equal(stretch.length, 4);
      for (const cone of stretch) assert.ok(Math.abs(cone.drawn - cone.want) < 2, `a cone is turned by the map as drawn: ${JSON.stringify(cone)}`);
      assert.ok(stretch.some((cone) => Math.abs(cone.drawn - cone.plain) > 3), `the stretched map matters on ${name}: ${JSON.stringify(stretch)}`);
      assert.deepEqual(errors, []);
      await page.close();
    });
  }
});
