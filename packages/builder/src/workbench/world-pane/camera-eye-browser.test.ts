// Camera feeds beyond the overhead picture: a desk feed stands at eye level in the room, a map shows where each camera
// looks, and the wall keeps its last rows in the first view.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { addCamera, installCameraService, setCameraActive, setDuty, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { idleFor } from "../../../scripts/time-driver.ts";
import { openScene, settle } from "./v33-browser-test-support.ts";

const panel = (page: Page) => page.locator(".v33-systems-panel");

function society(view: "overhead" | "desk" = "desk") {
  const s = validateSociety(registryDocument("society/amsterdam"));
  installCameraService(s, "stadhuis");
  addCamera(s, "herengracht-bank", "Bank");
  addCamera(s, "stadhuis", "City hall");
  const lobby = addCamera(s, "gvb-dispatch", "Lobby");
  lobby.view = view;
  setDuty(s, s.people[0]?.id ?? "", "operator");
  return validateSociety(s);
}
async function openWall(page: Page): Promise<void> {
  for (const selector of ['[data-v33-tool="measure"]', '[data-measure="systems"]', '[data-sys-card="services"]', '[data-sys-card="feeds"]']) await page.locator(selector).click();
  await panel(page).getByLabel("Watching as").selectOption("role:operator");
}

describe.skipIf(!driver)("V33 camera eye, cones and wall", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  test("a desk feed stands at eye level in the room, every other feed stays overhead", { timeout: 300_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, society());
    await openWall(page);
    await page.waitForFunction(() => document.querySelectorAll(".v33-cam-render[data-render='world']").length === 3, undefined, { timeout: 90_000 });
    await page.waitForFunction(() => document.querySelector<HTMLElement>('.v33-cam-render[aria-label^="Lobby"]')?.dataset["eye"] === "desk", undefined, { timeout: 90_000 });
    await settle(page);
    const tile = (name: string) => page.locator(`.v33-cam-render[aria-label^="${name}"]`);
    const state = async (name: string) => tile(name).evaluate((el) => {
      const pane = el.querySelector<HTMLElement>(".orbit-pane");
      return { eye: el.getAttribute("data-eye"), low: pane?.hasAttribute("data-camera-low") ?? false, at: pane?.dataset["cameraEye"] ?? null, cutaway: pane?.dataset["cutaway"] ?? null };
    });
    const lobby = await state("Lobby");
    assert.equal(lobby.low, true, "the lobby's eye is down in the room, not in the sky");
    assert.ok(lobby.at, "the lobby's eye has a position");
    assert.equal(lobby.cutaway, "gvb-dispatch");
    for (const name of ["Bank", "City hall"]) assert.deepEqual({ ...(await state(name)), cutaway: "-" }, { eye: null, low: false, at: null, cutaway: "-" }, `${name} stays overhead`);
    const frames = Number(await tile("Lobby").getAttribute("data-render-frames"));
    await page.getByRole("button", { name: "Play live simulation" }).click();
    await page.waitForFunction((was) => Number(document.querySelector('.v33-cam-render[aria-label^="Lobby"]')?.getAttribute("data-render-frames")) > was, frames, { timeout: 60_000 });
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("a desk camera puts the world at eye level in the room too, and Back puts the view exactly as it was", { timeout: 300_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, society());
    // The wall frames its cameras' area some drawn frames after it opens, so the view counts as kept only after that.
    await page.evaluate(() => window.addEventListener("noopolis-frame-area", (event) => {
      if (!(event as CustomEvent<{ ids: unknown }>).detail.ids || !document.querySelector('.v33-systems-panel [data-camera="bank"]')) return;
      document.body.dataset["wallFramed"] = String(Number(document.body.dataset["wallFramed"] ?? 0) + 1);
    }, true));
    const framed = () => page.evaluate(() => Number(document.body.dataset["wallFramed"] ?? 0));
    const framedAfter = (count: number) => page.waitForFunction((n) => Number(document.body.dataset["wallFramed"] ?? 0) > n, count, { timeout: 90_000 });
    await openWall(page);
    await panel(page).locator('[data-camera="bank"] [data-feed-state="live"]').waitFor({ timeout: 90_000 });
    await framedAfter(0);
    const main = () => page.locator(".orbit-pane").evaluateAll((panes) => {
      const world = panes.find((el) => !el.closest(".v33-cam-render")) as HTMLElement | undefined;
      return { key: world?.dataset["camera"] ?? null, cutaway: world?.dataset["cutaway"] ?? "", low: world?.hasAttribute("data-camera-low") ?? false };
    });
    const steady = async (): Promise<Awaited<ReturnType<typeof main>>> => {
      await page.waitForFunction(() => {
        const world = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
        return !!world && !world.dataset["cameraTransition"];
      }, undefined, { timeout: 60_000 });
      let last = JSON.stringify(await main()), same = 0;
      while (same < 6) { await idleFor(page, 250); const now = JSON.stringify(await main()); same = now === last ? same + 1 : 0; last = now; }
      return JSON.parse(last) as Awaited<ReturnType<typeof main>>;
    };
    const before = await steady();
    assert.equal(before.low, false);
    await panel(page).getByRole("button", { name: "Open Lobby" }).click();
    await page.waitForFunction(() => {
      const world = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
      return world?.dataset["cutaway"] === "gvb-dispatch" && world.hasAttribute("data-camera-low");
    }, undefined, { timeout: 90_000 });
    assert.equal((await steady()).low, true, "the world's eye stands in the dispatch room");
    const framings = await framed();
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-camera="bank"] [data-feed-state="live"]').waitFor({ timeout: 60_000 });
    await framedAfter(framings);
    const after = await steady();
    assert.deepEqual(after, before, "the world is exactly where it was, in the sky");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("a desk feed at a place with no desk and plant keeps the overhead picture", { timeout: 300_000 }, async () => {
    const s = society();
    const home = s.teams.find((team) => team.id.startsWith("home-"))?.id ?? "stadhuis";
    const camera = addCamera(s, home, "Home");
    camera.view = "desk";
    const { page, errors } = await openScene(browser, site.origin, validateSociety(s));
    await openWall(page);
    const tile = page.locator('.v33-cam-render[aria-label^="Home"]');
    await page.waitForFunction(() => document.querySelector<HTMLElement>('.v33-cam-render[aria-label^="Home"]')?.dataset["eye"] !== undefined, undefined, { timeout: 90_000 });
    assert.equal(await tile.getAttribute("data-eye"), "overhead");
    assert.equal(await tile.locator(".orbit-pane").evaluate((el) => el.hasAttribute("data-camera-low")), false);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("the map draws a cone at each camera from its building's door, dimmer when the camera is off", { timeout: 300_000 }, async () => {
    const s = society();
    setCameraActive(s, s.cameras?.cameras[2]?.id ?? "", false, "operator");
    const { page, errors } = await openScene(browser, site.origin, validateSociety(s));
    for (const selector of ['[data-v33-tool="measure"]', '[data-measure="systems"]', '[data-sys-card="services"]', '[data-sys-card="station"]', '[data-sys-field="locations"]']) await page.locator(selector).click();
    await panel(page).locator('[data-map="plan"]').waitFor({ timeout: 60_000 });
    const cones = await panel(page).locator(".v33-cam-cone").evaluateAll((els) => els.map((el) => ({ id: (el as HTMLElement).dataset["cone"], active: (el as HTMLElement).dataset["active"], facing: ((el as HTMLElement).dataset["facing"] ?? "").split(" ").map(Number) })));
    assert.equal(cones.length, 3, "one cone per camera");
    for (const cone of cones) assert.ok(Math.abs(Math.hypot(cone.facing[0] ?? 0, cone.facing[1] ?? 0) - 1) < 0.02, `${cone.id} looks along a unit direction`);
    assert.deepEqual(cones.map((cone) => cone.active), ["true", "true", "false"]);
    assert.ok(new Set(cones.map((cone) => cone.facing.join())).size > 1, "cones follow each building, not one shared direction");
    const pins = await panel(page).locator(".v33-cam-pin").count();
    assert.equal(pins, 3);
    assert.deepEqual(errors, []);
    await page.close();
  });

  for (const [name, width, height] of [["desktop", 1440, 900], ["landscape", 1194, 834], ["portrait", 834, 1194]] as const) {
    test(`the wall shows Detail and Who can watch in the first view on ${name}`, { timeout: 300_000 }, async () => {
      const { page, errors } = await openScene(browser, site.origin, society("overhead"), width, height);
      await openWall(page);
      await panel(page).locator('[data-camera="bank"] [data-feed-state="live"]').waitFor({ timeout: 90_000 });
      await settle(page);
      const fit = await page.evaluate(() => {
        const body = document.querySelector(".v33-systems-panel .v33-sys-body")?.getBoundingClientRect();
        const dock = document.querySelector(".live-dock")?.getBoundingClientRect();
        const row = (field: string) => document.querySelector(`.v33-systems-panel [data-sys-field="${field}"]`)?.getBoundingClientRect();
        return { detail: row("detail")?.bottom ?? Infinity, watch: row("watch")?.bottom ?? Infinity, body: body?.bottom ?? 0, dock: dock?.top ?? innerHeight };
      });
      assert.ok(fit.watch <= fit.body && fit.detail <= fit.body, `both rows end inside the panel (${JSON.stringify(fit)})`);
      assert.ok(fit.watch <= fit.dock, `and clear of the timeline (${JSON.stringify(fit)})`);
      assert.deepEqual(errors, []);
      await page.close();
    });
  }
});
