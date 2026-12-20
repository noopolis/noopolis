// The rendered camera view pilot: one feed draws the world's own engine on a small canvas, costs a measured mount and
// frame time, appears on a paused world, and leaves no canvas behind when the camera goes off.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { addCamera, installCameraService, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openScene, settle } from "./v33-browser-test-support.ts";

const shots = process.env["NOOPOLIS_SHOT_DIR"];
const panel = (page: Page) => page.locator(".v33-systems-panel");
const watch = (page: Page, who: string) => panel(page).getByLabel("Watching as").selectOption(who === "designer" ? "designer" : `role:${who}`);

describe.skipIf(!driver)("V33 rendered camera view", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  test("a feed renders the world on a paused run, then disposes", { timeout: 300_000 }, async () => {
    const society = validateSociety(registryDocument("society/amsterdam"));
    installCameraService(society, "stadhuis");
    addCamera(society, "herengracht-bank");
    const { page, errors } = await openScene(browser, site.origin, validateSociety(society));
    const canvases = (): Promise<number> => page.locator("canvas").count();
    const before = await canvases();
    await page.locator('[data-v33-tool="measure"]').click();
    await page.locator('[data-measure="systems"]').click();
    await panel(page).locator('[data-sys-card="services"]').click();
    await panel(page).locator('[data-sys-card="feeds"]').click();
    await watch(page, "operator");
    const view = panel(page).locator(".v33-cam-render");
    await view.waitFor({ timeout: 60_000 });
    await page.waitForFunction(() => document.querySelector(".v33-cam-render")?.getAttribute("data-render") !== "loading", undefined, { timeout: 60_000 });
    const state = await view.getAttribute("data-render");
    const metrics = await view.evaluate((el) => ({ state: el.getAttribute("data-render"), mountMs: el.getAttribute("data-mount-ms"), frames: el.getAttribute("data-render-frames"), drawMs: el.getAttribute("data-draw-ms"), reason: el.getAttribute("data-render-reason") }));
    if (shots) { await mkdir(shots, { recursive: true }); await writeFile(path.join(shots, "pilot-metrics.json"), JSON.stringify({ ...metrics, canvasesBefore: before, canvasesWhileOpen: await canvases() })); }
    if (shots) { await mkdir(shots, { recursive: true }); await settle(page); await page.screenshot({ path: path.join(shots, "pilot-render.png") }); }
    assert.equal(state, "world");
    assert.ok(Number(metrics.frames) >= 1, "the paused world gives the feed its first frame");
    await panel(page).locator('[data-action="deactivate"]').click();
    await panel(page).locator(".v33-cam-render").waitFor({ state: "detached" });
    assert.equal(await canvases(), before, "a switched-off camera leaves no canvas");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("denied roles mount no engine, a revoked or switched-off feed drops its view, and a plan pins the cameras", { timeout: 300_000 }, async () => {
    const society = validateSociety(registryDocument("society/amsterdam"));
    installCameraService(society, "stadhuis");
    addCamera(society, "herengracht-bank");
    addCamera(society, "stadhuis");
    const { page, errors } = await openScene(browser, site.origin, validateSociety(society));
    const canvases = (): Promise<number> => page.locator("canvas").count();
    const before = await canvases();
    await page.locator('[data-v33-tool="measure"]').click();
    await page.locator('[data-measure="systems"]').click();
    await panel(page).locator('[data-sys-card="services"]').click();
    await panel(page).locator('[data-sys-card="feeds"]').click();
    for (const role of ["reporter", "public", "designer"]) {
      await watch(page, role);
      assert.equal(await page.locator(".v33-cam-render").count(), 0, `${role} draws no world view`);
      assert.equal(await canvases(), before, `${role} mounts no engine canvas`);
    }
    await watch(page, "dispatcher");
    await page.waitForFunction(() => document.querySelectorAll(".v33-cam-render[data-render='world']").length === 2, undefined, { timeout: 60_000 });
    assert.ok(await canvases() > before);
    await watch(page, "operator");
    await panel(page).locator('[data-action="deactivate"]').first().click();
    await page.waitForFunction(() => document.querySelectorAll(".v33-cam-render").length === 1);
    await panel(page).locator('[data-action="activate"]').first().click();
    await page.waitForFunction(() => document.querySelectorAll(".v33-cam-render[data-render='world']").length === 2, undefined, { timeout: 60_000 });
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-field="locations"]').click();
    await panel(page).locator('[data-map="plan"] [data-pin]').first().waitFor({ timeout: 60_000 });
    assert.equal(await panel(page).locator("[data-pin]").count(), 2, "each camera has a pin at its place");
    const boxes = await panel(page).locator('[data-pin]').evaluateAll((els) => els.map((el) => [el.getAttribute("style")]));
    assert.notDeepEqual(boxes[0], boxes[1], "the two places stand apart on the map");
    const shapes = Number(await panel(page).locator("[data-footprints]").getAttribute("data-footprints"));
    assert.ok(shapes > 0 && shapes <= 2500, `real building outlines are drawn within the cap (${shapes})`);
    if (shots) { await settle(page); await page.screenshot({ path: path.join(shots, "placement.png") }); }
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    assert.deepEqual(errors, []);
    await page.close();
  });

  for (const moved of [false, true]) test(`opening a camera takes the world to its place and leaving puts the view back${moved ? " exactly after a pan and zoom" : ""}`, { timeout: 300_000 }, async () => {
    const society = validateSociety(registryDocument("society/amsterdam"));
    installCameraService(society, "stadhuis");
    addCamera(society, "herengracht-bank", "Bank");
    const { page, errors } = await openScene(browser, site.origin, validateSociety(society));
    const main = (): Promise<{ cutaway: string; camera: string }> => page.evaluate(() => {
      const pane = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
      return { cutaway: pane?.dataset["cutaway"] ?? "", camera: pane?.dataset["camera"] ?? "" };
    });
    const settled = async (): Promise<string> => {
      let last = "";
      for (let i = 0; i < 40; i++) {
        await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        const now = (await main()).camera;
        if (now === last) return now;
        last = now;
      }
      return last;
    };
    const start = await settled();
    if (moved) {
      const box = await page.locator(".orbit-space").first().boundingBox();
      assert.ok(box);
      await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6);
      await page.mouse.wheel(0, -240);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.45, { steps: 6 });
      await page.mouse.up();
    }
    const home = await settled();
    if (moved) assert.notEqual(home, start, "the view was moved off the city's own framing");
    await page.locator('[data-v33-tool="measure"]').click();
    await page.locator('[data-measure="systems"]').click();
    await panel(page).locator('[data-sys-card="services"]').click();
    await panel(page).locator('[data-sys-card="feeds"]').click();
    await watch(page, "operator");
    const before = { ...(await main()), camera: await settled() };
    assert.equal(before.cutaway, "", "the world starts on the whole city");
    await panel(page).getByRole("button", { name: "Open Bank" }).click();
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>(".orbit-pane")].some((el) => !el.closest(".v33-cam-render") && !!el.dataset["cutaway"]), undefined, { timeout: 60_000 });
    assert.notEqual((await main()).cutaway, "", "the world shows the camera's place");
    const card = (): Promise<{ focus: string; shown: boolean }> => page.evaluate(() => {
      const hud = [...document.querySelectorAll<HTMLElement>(".orbit-pane > .world-hud")].find((el) => !el.closest(".v33-cam-render"));
      return { focus: document.documentElement.dataset["cameraFocus"] ?? "", shown: !!hud && getComputedStyle(hud).display !== "none" };
    });
    const during = await card();
    assert.ok(during.focus, "the page marks the camera focus");
    assert.equal(during.shown, false, "the engine's place card is hidden while a camera is open");
    await panel(page).getByRole("button", { name: "Back" }).click();
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>(".orbit-pane")].some((el) => !el.closest(".v33-cam-render") && !el.dataset["cutaway"]), undefined, { timeout: 60_000 });
    const after = { ...(await main()), camera: await settled() };
    assert.equal(after.cutaway, "", "leaving the camera restores the whole-city view");
    assert.equal(after.camera, before.camera, "leaving the camera restores the previous framing exactly");
    assert.equal((await card()).focus, "", "the camera focus mark is gone after Back");
    assert.equal(await page.locator("html[data-camera-focus]").count(), 0);
    assert.equal((await card()).shown, true, "the world's own place card is back once the camera closes");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("on a phone the timeline stays tappable through every camera page and after leaving a camera", { timeout: 300_000 }, async () => {
    const society = validateSociety(registryDocument("society/amsterdam"));
    installCameraService(society, "stadhuis");
    addCamera(society, "herengracht-bank", "Bank");
    addCamera(society, "gvb-dispatch", "Lobby");
    const { page, errors } = await openScene(browser, site.origin, validateSociety(society), 390, 844);
    const tappable = async (where: string): Promise<void> => {
      await page.locator(".live-dock .live-timeline-toggle").click({ trial: true, timeout: 5_000 }).catch(() => assert.fail(`the timeline is covered on ${where}`));
    };
    await page.locator('[data-v33-tool="measure"]').click();
    await page.locator('[data-measure="systems"]').click();
    await panel(page).locator('[data-sys-card="services"]').click();
    await tappable("services");
    await panel(page).locator('[data-sys-card="feeds"]').click();
    await watch(page, "operator");
    await tappable("the wall");
    for (const name of ["Bank", "Lobby"]) {
      await panel(page).getByRole("button", { name: `Open ${name}` }).click();
      await panel(page).locator('[data-feed="live"], [data-feed="offline"]').first().waitFor();
      await tappable(name);
      await panel(page).getByRole("button", { name: "Back" }).click();
      await tappable(`the wall after ${name}`);
    }
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-field="locations"]').click();
    await panel(page).locator('[data-map="plan"]').waitFor({ timeout: 60_000 });
    await tappable("placement");
    await panel(page).getByRole("button", { name: "Back" }).click();
    await panel(page).locator('[data-sys-field="access"]').click();
    await tappable("access");
    assert.deepEqual(errors, []);
    await page.close();
  });
});
