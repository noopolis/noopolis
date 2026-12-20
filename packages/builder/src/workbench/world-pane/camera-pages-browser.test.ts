// The police station on Amsterdam (Design-Board v33 station, feeds, placement, access): Services lists the station,
// its Camera wall and Feed access together. Each role runs in its own page. An operator switches a camera and sees
// the first live frame and its tick; a dispatcher watches but cannot switch, and loses the feed when it goes off;
// a reporter and the public are denied and their feed holds no frame listener at all.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { addCamera, installCameraService, setDuty, validateSociety, type CameraRoleId } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openScene, settle } from "./v33-browser-test-support.ts";

const shots = process.env["NOOPOLIS_SHOT_DIR"];
const shot = async (page: Page, name: string): Promise<void> => {
  if (!shots) return;
  // The two-camera operator test has its own folder: the board fixture's captures are never overwritten by it.
  await mkdir(path.join(shots, "operator-test"), { recursive: true });
  await settle(page);
  await page.screenshot({ path: path.join(shots, "operator-test", name + ".png") });
};
const panel = (page: Page) => page.locator(".v33-systems-panel");
const watch = (page: Page, who: string) => panel(page).getByLabel("Watching as").selectOption(who === "designer" ? "designer" : `role:${who}`);

const people = validateSociety(registryDocument("society/amsterdam")).people;
const RESIDENTS = { reporter: people[0]?.id ?? "", operator: people[1]?.id ?? "", dispatcher: people[2]?.id ?? "", nobody: people[3]?.id ?? "" };

function station() {
  const society = validateSociety(registryDocument("society/amsterdam"));
  installCameraService(society, "stadhuis");
  addCamera(society, "herengracht-bank");
  addCamera(society, "stadhuis");
  setDuty(society, RESIDENTS.reporter, "reporter");
  setDuty(society, RESIDENTS.operator, "operator");
  setDuty(society, RESIDENTS.dispatcher, "dispatcher");
  return validateSociety(society);
}

async function openWall(page: Page, role: CameraRoleId): Promise<void> {
  await page.locator('[data-v33-tool="measure"]').click();
  await page.locator('[data-measure="systems"]').click();
  await panel(page).locator('[data-sys-card="services"]').click();
  await panel(page).locator('[data-sys-card="feeds"]').click();
  await watch(page, role);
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
    await page.waitForFunction(() => document.querySelector("#toast")?.textContent?.includes("Camera off") === true, undefined, { timeout: 10_000 });
    await slot.locator('[data-action="activate"]').click();
    await live.waitFor();
    await page.waitForFunction(() => document.querySelector("#toast")?.textContent?.includes("Camera on") === true, undefined, { timeout: 10_000 });
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("dispatcher watches but cannot switch, and loses the feed when it is switched off", { timeout: 240_000 }, async () => {
    const { page, errors } = await session("dispatcher");
    const live = panel(page).locator('[data-camera="herengracht-guild-bank"] [data-feed-state="live"]');
    await live.waitFor({ timeout: 60_000 });
    assert.equal(await panel(page).locator('[data-action="deactivate"], [data-action="activate"]').count(), 0, "a dispatcher has no switch");
    await watch(page, "operator");
    await panel(page).locator('[data-action="deactivate"]').first().click();
    await watch(page, "dispatcher");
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
    await watch(page, "reporter");
    await panel(page).locator('[data-camera="herengracht-guild-bank"] [data-feed-state="live"]').waitFor({ timeout: 60_000 });
    assert.equal(await panel(page).locator('[data-action="deactivate"]').count(), 0, "a reporter granted view still cannot switch");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("nobody is an operator by default: the designer watches no feed", { timeout: 240_000 }, async () => {
    const { page, errors } = await session("operator");
    await watch(page, "designer");
    assert.equal(await panel(page).locator(".v33-cam").count(), 0, "the designer holds no role, so no tile and no frame");
    assert.equal(await panel(page).locator('[data-action="deactivate"]').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("residents hold only their duty: reporter and unassigned are denied, operator switches, none can grant themselves", { timeout: 360_000 }, async () => {
    const { page, errors } = await session("operator");
    const resident = (id: string) => panel(page).getByLabel("Watching as").selectOption("resident:" + id);
    await resident(RESIDENTS.reporter);
    await panel(page).locator('[data-feed-state="denied"]').first().waitFor();
    assert.equal(await panel(page).locator("[data-feed-tick]").count(), 0, "a reporter resident gets no frame");
    await resident(RESIDENTS.nobody);
    await panel(page).locator('[data-feed-state="denied"]').first().waitFor();
    assert.equal(await panel(page).locator("[data-feed-tick]").count(), 0, "an unassigned resident gets no frame");
    await resident(RESIDENTS.operator);
    await panel(page).locator('[data-camera="herengracht-guild-bank"] [data-feed-state="live"]').waitFor({ timeout: 60_000 });
    await panel(page).locator('[data-action="deactivate"]').first().click();
    await panel(page).locator('[data-camera="herengracht-guild-bank"] [data-feed-state="offline"]').waitFor();
    await panel(page).locator('[data-action="activate"]').first().click();
    await panel(page).locator('[data-camera="herengracht-guild-bank"] [data-feed-state="live"]').waitFor();
    // No self-grant: the resident's access page is read-only and the station cannot be edited from it.
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-field="access"]').click();
    assert.equal(await panel(page).getByLabel("Public view").isDisabled(), true);
    assert.equal(await panel(page).locator('[data-action="assign-duty"]').isDisabled(), true);
    assert.equal(await panel(page).locator('[data-action="preview-operator"]').isDisabled(), true);
    assert.ok(await panel(page).locator('[data-hint="read-only"]').count());
    await page.close();
    assert.deepEqual(errors, []);
  });

  test("revoking and reassigning duty reach the same resident without picking them again", { timeout: 360_000 }, async () => {
    const { page, errors } = await session("operator");
    const bank = '[data-camera="herengracht-guild-bank"]';
    await panel(page).getByLabel("Watching as").selectOption("resident:" + RESIDENTS.dispatcher);
    await panel(page).locator(`${bank} [data-feed-state="live"]`).waitFor({ timeout: 60_000 });
    // Revoke: the designer clears the duty, then one press returns to the same resident.
    await watch(page, "operator");
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-field="access"]').click();
    await panel(page).locator(`[data-duty="${RESIDENTS.dispatcher}"] button`).click();
    await panel(page).locator('[data-viewer="resident-again"]').click();
    await panel(page).locator('[data-hint="resident"]').filter({ hasText: "not on duty and watches as Public" }).waitFor();
    await panel(page).locator('[data-sys-field="wall"], [data-action="preview-operator"]').first().waitFor().catch(() => {});
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-field="wall"]').click();
    await panel(page).locator('[data-feed-state="denied"]').first().waitFor();
    assert.equal(await panel(page).locator("[data-feed-tick]").count(), 0, "a revoked resident gets no frame");
    assert.equal(await panel(page).locator('[data-action="deactivate"], [data-action="activate"]').count(), 0, "and no controls");
    assert.equal(await listeners(page), 0, "and no frame listener");
    // Reassign the same resident as operator: they watch and switch, with no new selection.
    await watch(page, "operator");
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-field="access"]').click();
    await panel(page).getByLabel("Person").selectOption(RESIDENTS.dispatcher);
    await panel(page).getByLabel("Duty role").selectOption("operator");
    await panel(page).locator('[data-action="assign-duty"]').click();
    await panel(page).locator('[data-viewer="resident-again"]').click();
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-field="wall"]').click();
    await panel(page).locator(`${bank} [data-feed-state="live"]`).waitFor({ timeout: 60_000 });
    assert.ok(await panel(page).locator('[data-action="deactivate"]').count(), "the reassigned operator can switch");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("an unassigned resident watches as Public, and the UI says so", { timeout: 240_000 }, async () => {
    const { page, errors } = await session("operator");
    await panel(page).getByLabel("Watching as").selectOption("resident:" + RESIDENTS.nobody);
    await panel(page).locator('[data-hint="resident"]').filter({ hasText: "not on duty and watches as Public" }).waitFor();
    assert.match(await panel(page).getByLabel("Watching as").locator(`option[value="resident:${RESIDENTS.nobody}"]`).innerText(), /Public$/);
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-field="access"]').click();
    assert.match(await panel(page).locator('[data-role-row="public"] small').first().innerText(), /not on duty/);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("two sessions of one design keep their own run: a duty change in one is not live in the other", { timeout: 360_000 }, async () => {
    // Separate pages each run their own in-browser simulation on their own copy of the design, so they share no live
    // frame and no live access. This pins that limit: a revocation made in one page does not reach the other until it
    // reloads the saved design. Revocation inside one page is immediate (the test above).
    const bank = '[data-camera="herengracht-guild-bank"] [data-feed-state="live"]';
    const one = await session("operator"), two = await session("operator");
    await panel(one.page).getByLabel("Watching as").selectOption("resident:" + RESIDENTS.operator);
    await panel(one.page).locator(bank).waitFor({ timeout: 60_000 });
    await panel(two.page).getByRole("button", { name: "Back" }).click();
    await panel(two.page).locator('[data-sys-field="access"]').click();
    await panel(two.page).locator(`[data-duty="${RESIDENTS.operator}"] button`).click();
    await panel(two.page).locator(`[data-duty="${RESIDENTS.operator}"]`).waitFor({ state: "detached" });
    assert.ok(await panel(one.page).locator(bank).count(), "the first session keeps its own copy and its live feed");
    assert.deepEqual([...one.errors, ...two.errors], []);
    await one.page.close();
    await two.page.close();
  });
});
