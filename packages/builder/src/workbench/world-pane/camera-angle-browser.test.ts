// The designer's choice of camera angle: the choice is saved and survives a reopen, a place without a front desk says so and
// keeps the overhead picture, and residents cannot change it.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { angle, apart, lensOf, openFeed, panel, society, tileEye } from "./camera-feed-test-support.ts";
import { sharedScenes } from "./shared-scene-test-support.ts";

describe.skipIf(!driver)("V33 camera angle", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await scenes.close(); await browser.close(); await site.close(); };
  });
  // The desktop tests take turns on one city, which a test gets only as it first opened. The one that reloads the page and
  // the one that plays the world stand last.
  const scenes = sharedScenes(() => browser, () => site.origin);

  test("a place with no front desk and plant says so and keeps the overhead picture; an off camera says when it applies", { timeout: 300_000 }, async () => {
    const { page, errors } = await scenes.take(society());
    await openFeed(page, "Home");
    await angle(page, "desk").click();
    await panel(page).locator('[data-hint="angle"]').waitFor({ timeout: 90_000 });
    assert.match(await panel(page).locator('[data-hint="angle"]').innerText(), /no front desk and plant, so the overhead view is shown/);
    assert.equal((await tileEye(page)).low, false);
    await panel(page).locator('[data-action="deactivate"]').click();
    await panel(page).locator('[data-feed="offline"]').waitFor();
    assert.match(await panel(page).locator('[data-hint="angle"]').innerText(), /when the camera is on/);
    assert.deepEqual(errors, []);
    await panel(page).locator('[data-action="activate"]').click();
    await angle(page, "overhead").click();
  });

  test("a resident watching cannot change the angle", { timeout: 300_000 }, async () => {
    const s = society();
    const person = s.people[0]?.id ?? "";
    const { page, errors } = await scenes.take(s);
    await openFeed(page, "Bank");
    assert.equal(await angle(page, "desk").isDisabled(), false, "the designer previewing a role may");
    await panel(page).getByLabel("Watching as").selectOption(`resident:${person}`);
    await panel(page).locator('[data-feed="live"]').waitFor({ timeout: 60_000 });
    assert.equal(await angle(page, "desk").isDisabled(), true);
    assert.equal(await angle(page, "overhead").isDisabled(), true);
    assert.deepEqual(errors, []);
  });

  test("the designer picks the angle, it is saved and survives a reopen, and Overhead stays the default", { timeout: 300_000 }, async () => {
    const { page, errors } = await scenes.take(society());
    await openFeed(page, "Lobby");
    assert.equal(await angle(page, "overhead").getAttribute("aria-checked"), "true", "a saved camera without a view is overhead");
    assert.deepEqual(await tileEye(page), { eye: null, low: false });
    await angle(page, "desk").click();
    await page.waitForFunction(() => document.querySelector(".v33-cam-render")?.getAttribute("data-eye") === "desk" && !!document.querySelector(".v33-cam-render .orbit-pane[data-camera-low]"), undefined, { timeout: 90_000 });
    assert.equal(await angle(page, "desk").getAttribute("aria-checked"), "true");
    assert.equal((await tileEye(page)).low, true, "the tile stands at eye level");
    await page.reload();
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
    await openFeed(page, "Lobby");
    assert.equal(await angle(page, "desk").getAttribute("aria-checked"), "true", "the choice survived a reopen");
    await page.waitForFunction(() => document.querySelector(".v33-cam-render")?.getAttribute("data-eye") === "desk", undefined, { timeout: 90_000 });
    await angle(page, "overhead").click();
    await page.waitForFunction(() => document.querySelector(".v33-cam-render .orbit-pane:not([data-camera-low])") !== null && !document.querySelector(".v33-cam-render")?.hasAttribute("data-eye"), undefined, { timeout: 90_000 });
    assert.deepEqual(await tileEye(page), { eye: null, low: false }, "overhead again");
    assert.deepEqual(errors, []);
  });

  // The main world follows the angle chosen on the open feed, both ways, repeatedly, paused and running, and closing restores it.
  test("switching the angle on the open feed moves the main world as well as the tile, and closing restores the view", { timeout: 500_000 }, async () => {
    const { page, errors } = await scenes.take(society());
    const main = () => page.evaluate(() => {
      const pane = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
      return { camera: pane?.dataset["camera"] ?? "", low: pane?.hasAttribute("data-camera-low") ?? false, lens: (pane?.dataset["lens"] ?? "").split(" ").map(Number) };
    });
    const still = async (): Promise<Awaited<ReturnType<typeof main>>> => {
      await page.waitForFunction(() => {
        const pane = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
        return !!pane && !pane.hasAttribute("data-camera-transition");
      }, undefined, { timeout: 90_000 });
      let last = await main(), count = 0;
      for (let i = 0; i < 60 && count < 2; i++) {
        await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
        const now = await main();
        count = now.camera === last.camera && now.low === last.low ? count + 1 : 0;
        last = now;
      }
      return last;
    };
    const before = await still();
    await openFeed(page, "Lobby");
    const overhead = await still();
    assert.equal(overhead.low, false, "an overhead feed leaves the main world overhead");
    const pickBoth = async (which: "overhead" | "desk"): Promise<Awaited<ReturnType<typeof main>>> => {
      await angle(page, which).click();
      await page.waitForFunction((want) => (document.querySelector(".v33-cam-render")?.getAttribute("data-eye") === "desk") === want, which === "desk", { timeout: 90_000 });
      if (which === "desk") await page.waitForFunction(() => [...document.querySelectorAll(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"))?.hasAttribute("data-camera-low") === true, undefined, { timeout: 90_000 });
      else await page.waitForFunction(() => [...document.querySelectorAll(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"))?.hasAttribute("data-camera-low") === false, undefined, { timeout: 90_000 });
      return still();
    };
    const check = async (which: "overhead" | "desk", running: string): Promise<void> => {
      const world = await pickBoth(which);
      const tile = await lensOf(page);
      if (which === "desk") assert.ok(apart(world.lens, tile) < 3, `${running}: the main world looks where the tile does ${world.lens} ${tile}`);
      else { assert.equal(world.low, false, `${running}: the main world is back overhead`); assert.equal(world.camera, overhead.camera, `${running}: the overhead pose is the one it opened with`); }
    };
    for (const which of ["desk", "overhead", "desk", "overhead", "desk"] as const) await check(which, `paused ${which}`);
    await page.getByRole("button", { name: "Play live simulation" }).click();
    for (const which of ["overhead", "desk", "overhead"] as const) await check(which, `running ${which}`);
    await panel(page).getByRole("button", { name: "Close Systems overview", exact: true }).click();
    assert.equal((await still()).camera, before.camera, "closing restores the viewer's own view exactly");
    assert.equal((await main()).low, false);
    assert.deepEqual(errors, []);
  });
});
