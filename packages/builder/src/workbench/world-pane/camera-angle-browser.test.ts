// The designer's choice of camera angle, and the map's direction cones on a phone: the choice is saved and survives a
// reopen, a place without a front desk says so and keeps the overhead picture, residents cannot change it, and a
// cone points the way its building faces on the map as drawn, stretched or not.
import assert from "node:assert/strict";
import { beforeAll, describe, onTestFinished, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { addCamera, emptyWorkspace, installCameraService, setDuty, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { sharedScenes } from "./shared-scene-test-support.ts";
import { settle } from "./v33-browser-test-support.ts";

const panel = (page: Page) => page.locator(".v33-systems-panel");
const angle = (page: Page, which: "overhead" | "desk") => panel(page).locator(`[role="radio"][data-angle="${which}"]`);

/** Amsterdam with cameras in three places, and in a home, which has no front desk or plant. */
function society() {
  const s = validateSociety(registryDocument("society/amsterdam"));
  installCameraService(s, "stadhuis");
  addCamera(s, "herengracht-bank", "Bank");
  addCamera(s, "stadhuis", "City hall");
  addCamera(s, "gvb-dispatch", "Lobby");
  addCamera(s, s.teams.find((team) => team.id.startsWith("home-"))?.id ?? "", "Home");
  setDuty(s, s.people[0]?.id ?? "", "operator");
  return validateSociety(s);
}
// Whether each control is whole inside the panel's body as first drawn (no scrolling) and at least a finger tall.
const inFirstView = (page: Page, selectors: readonly string[]) => page.evaluate((list) => {
  const body = document.querySelector(".v33-systems-panel .v33-sys-body")?.getBoundingClientRect();
  return list.map((selector) => {
    const box = document.querySelector(`.v33-systems-panel .v33-sys-body > ${selector}`)?.getBoundingClientRect();
    return { selector, shown: !!box && !!body && box.top >= body.top - 1 && box.bottom <= body.bottom + 1, tall: (box?.height ?? 0) >= 44 };
  });
}, selectors);
async function openFeed(page: Page, name: string, onWall?: () => Promise<void>): Promise<void> {
  await page.locator('.orbit-pane[data-map-tiles-pending="0"]').first().waitFor({ timeout: 90_000 });
  for (const selector of ['[data-v33-tool="measure"]', '[data-measure="systems"]', '[data-sys-card="services"]', '[data-sys-card="feeds"]']) {
    const control = page.locator(selector);
    await control.waitFor({ state: "visible" });
    await control.click();
  }
  await panel(page).getByLabel("Watching as").selectOption("role:operator");
  await panel(page).locator('[data-watching="preview"]').waitFor({ state: "visible" });
  await onWall?.();
  const open = panel(page).getByRole("button", { name: `Open ${name}` });
  await open.waitFor({ state: "visible" });
  await open.click();
  await panel(page).locator('[data-feed="live"]').waitFor({ timeout: 90_000 });
}
const tileEye = (page: Page) => page.locator(".v33-cam-render").first().evaluate((el) => ({ eye: el.getAttribute("data-eye"), low: el.querySelector(".orbit-pane")?.hasAttribute("data-camera-low") ?? false }));

describe.skipIf(!driver)("V33 camera angle and phone cones", () => {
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
  async function pick(page: Page, which: "overhead" | "desk"): Promise<void> {
    await angle(page, which).click();
    await page.waitForFunction((want) => (document.querySelector(".v33-cam-render")?.getAttribute("data-eye") === "desk") === want, which === "desk", { timeout: 90_000 });
    await page.locator(".v33-cam-render .orbit-pane" + (which === "desk" ? "[data-camera-low]" : ":not([data-camera-low])")).waitFor({ timeout: 90_000 });
  }
  /** From any camera page back to the wall, and into a camera again. */
  async function reopen(page: Page, name: string): Promise<void> {
    const open = panel(page).getByRole("button", { name: `Open ${name}` });
    for (let step = 0; step < 5 && !(await open.isVisible()); step++) {
      if (await page.locator('[data-sys-card="feeds"]').isVisible()) await page.locator('[data-sys-card="feeds"]').click(); else await panel(page).getByRole("button", { name: "Back" }).click();
    }
    await open.click();
    await panel(page).locator('[data-feed="live"]').waitFor({ timeout: 90_000 });
  }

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

  // The map's cone must be the lens the feed really renders: same plan direction, whatever the angle or fallback.
  const lensOf = (page: Page) => page.locator(".v33-cam-render .orbit-pane").first().evaluate((pane) => (pane.getAttribute("data-lens") ?? "").split(" ").map(Number));
  async function coneFor(page: Page, name: string): Promise<number[]> {
    for (let step = 0; step < 4 && !(await panel(page).locator('[data-sys-field="locations"]').isVisible()); step++) await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-field="locations"]').click();
    await panel(page).locator('[data-map="plan"]').waitFor({ timeout: 60_000 });
    const id = await panel(page).locator(".v33-cam-pin").evaluateAll((pins, label) => pins.find((pin) => (pin.getAttribute("aria-label") ?? "").endsWith(`, ${label}`))?.getAttribute("data-pin") ?? "", name);
    return (await panel(page).locator(`[data-cone="${id}"]`).getAttribute("data-facing") ?? "").split(" ").map(Number);
  }
  const apart = (a: readonly number[], b: readonly number[]): number => Math.abs(Math.atan2((a[0] ?? 0) * (b[1] ?? 0) - (a[1] ?? 0) * (b[0] ?? 0), (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0))) * 180 / Math.PI;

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
