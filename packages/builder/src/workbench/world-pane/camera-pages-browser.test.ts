// The police station on Amsterdam (Design-Board v33 station, feeds, placement, access): Services lists the station,
// its Camera wall and Feed access together. Each role runs in its own page. An operator switches a camera and sees
// the first live frame and its tick; a dispatcher watches but cannot switch, and loses the feed when it goes off;
// a reporter and the public are denied and their feed holds no frame listener at all.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { addCamera, installCameraService, validateSociety, type CameraRoleId } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openScene, settle } from "./v33-browser-test-support.ts";

const shots = process.env["NOOPOLIS_SHOT_DIR"];
const shot = async (page: Page, name: string): Promise<void> => {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await settle(page);
  await page.screenshot({ path: path.join(shots, name + ".png") });
};
const panel = (page: Page) => page.locator(".v33-systems-panel");

function station() {
  const society = validateSociety(registryDocument("society/amsterdam"));
  installCameraService(society, "stadhuis");
  addCamera(society, "herengracht-bank");
  addCamera(society, "stadhuis");
  return validateSociety(society);
}

async function openWall(page: Page, role: CameraRoleId): Promise<void> {
  await page.locator('[data-v33-tool="measure"]').click();
  await page.locator('[data-measure="systems"]').click();
  await panel(page).locator('[data-sys-card="services"]').click();
  await panel(page).locator('[data-sys-card="feeds"]').click();
  await panel(page).locator(`[data-viewer="${role}"]`).click();
}

const listeners = (page: Page): Promise<number> => page.evaluate(() => Number(Reflect.get(window, "__liveListeners") ?? 0));

describe.skipIf(!driver)("V33 police station cameras", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  async function session(role: CameraRoleId, width = 1440, height = 900): Promise<{ page: Page; errors: string[] }> {
    const scene = await openScene(browser, site.origin, station(), width, height);
    await scene.page.evaluate(() => {
      Reflect.set(window, "__liveListeners", 0);
      const add = window.addEventListener.bind(window), remove = window.removeEventListener.bind(window);
      window.addEventListener = (type: string, ...rest: [EventListenerOrEventListenerObject, (boolean | AddEventListenerOptions)?]) => {
        if (type === "noopolis-live-frame") Reflect.set(window, "__liveListeners", Number(Reflect.get(window, "__liveListeners")) + 1);
        add(type, ...rest);
      };
      window.removeEventListener = (type: string, ...rest: [EventListenerOrEventListenerObject, (boolean | EventListenerOptions)?]) => {
        if (type === "noopolis-live-frame") Reflect.set(window, "__liveListeners", Number(Reflect.get(window, "__liveListeners")) - 1);
        remove(type, ...rest);
      };
    });
    await openWall(scene.page, role);
    return scene;
  }

  test("Services lists the station, wall and access together", { timeout: 240_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, station());
    await page.locator('[data-v33-tool="measure"]').click();
    await page.locator('[data-measure="systems"]').click();
    await panel(page).locator('[data-sys-card="services"]').click();
    assert.deepEqual(await panel(page).locator(".v33-sys-card").evaluateAll((els) => els.map((el) => el.getAttribute("data-sys-card")).slice(0, 3)), ["station", "feeds", "access"]);
    await panel(page).locator('[data-sys-card="station"]').click();
    assert.deepEqual(await panel(page).locator("[data-sys-field]").evaluateAll((els) => els.map((el) => el.getAttribute("data-sys-field"))), ["wall", "duty", "locations", "access"]);
    await shot(page, "desktop-station");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("operator: first live frame and tick, then deactivate and the feed stops", { timeout: 240_000 }, async () => {
    const { page, errors } = await session("operator");
    const live = panel(page).locator('[data-camera="herengracht-guild-bank"] [data-feed-state="live"]');
    await live.waitFor({ timeout: 60_000 });
    const tick = Number(await live.getAttribute("data-feed-tick"));
    assert.ok(Number.isFinite(tick), "the feed carries the run's tick");
    assert.ok(await listeners(page) >= 1, "a live feed listens for frames");
    await shot(page, "desktop-feeds");
    assert.deepEqual(await axeViolations(page, ".v33-systems-panel"), []);
    const slot = panel(page).locator(".v33-cam-slot").first();
    await slot.locator('[data-action="deactivate"]').click();
    await panel(page).locator('[data-camera="herengracht-guild-bank"] [data-feed-state="offline"]').waitFor();
    assert.equal(await panel(page).locator('[data-camera="herengracht-guild-bank"] [data-feed-tick]').count(), 0, "a stopped feed shows no frame");
    await slot.locator('[data-action="activate"]').click();
    await live.waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("dispatcher watches but cannot switch, and loses the feed when it is switched off", { timeout: 240_000 }, async () => {
    const { page, errors } = await session("dispatcher");
    const live = panel(page).locator('[data-camera="herengracht-guild-bank"] [data-feed-state="live"]');
    await live.waitFor({ timeout: 60_000 });
    assert.equal(await panel(page).locator('[data-action="deactivate"], [data-action="activate"]').count(), 0, "a dispatcher has no switch");
    await panel(page).locator('[data-viewer="operator"]').click();
    await panel(page).locator('[data-action="deactivate"]').first().click();
    await panel(page).locator('[data-viewer="dispatcher"]').click();
    await panel(page).locator('[data-camera="herengracht-guild-bank"]').waitFor({ state: "detached" });
    assert.equal(await panel(page).locator("[data-feed-tick]").count(), 1, "only the camera still on shows a frame");
    assert.deepEqual(errors, []);
    await page.close();
  });

  for (const role of ["reporter", "public"] as const) {
    test(`${role}: denied, no frame and no frame listener`, { timeout: 240_000 }, async () => {
      const { page, errors } = await session(role);
      await panel(page).locator('[data-feed-state="denied"]').first().waitFor();
      assert.equal(await panel(page).locator("[data-feed-tick], .v33-cam svg").count(), 0, "no frame reaches a denied viewer");
      assert.equal(await panel(page).locator('[data-action="deactivate"], [data-action="activate"]').count(), 0);
      assert.equal(await listeners(page), 0, "a denied viewer subscribes to no frames");
      assert.deepEqual(errors, []);
      await page.close();
    });
  }

  test("placement and access edit the real station and a granted role then watches", { timeout: 240_000 }, async () => {
    const { page, errors } = await session("operator");
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-field="access"]').click();
    await panel(page).getByLabel("Reporter view").check();
    await panel(page).getByRole("button", { name: "Preview as operator" }).click();
    await panel(page).locator('[data-viewer="reporter"]').click();
    await panel(page).locator('[data-camera="herengracht-guild-bank"] [data-feed-state="live"]').waitFor({ timeout: 60_000 });
    assert.equal(await panel(page).locator('[data-action="deactivate"]').count(), 0, "a reporter granted view still cannot switch");
    assert.deepEqual(errors, []);
    await page.close();
  });
});
