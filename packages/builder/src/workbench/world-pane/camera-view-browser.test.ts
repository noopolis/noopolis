// The rendered camera view pilot: one feed draws the world's own engine on a small canvas, costs a measured mount and
// frame time, appears on a paused world, and leaves no canvas behind when the camera goes off.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, onTestFinished, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { addCamera, installCameraService, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { emptyWorkspace } from "@noopolis/model";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { openScene, settle } from "./v33-browser-test-support.ts";

const shots = process.env["NOOPOLIS_SHOT_DIR"];
/** A phone with a real touchscreen: taps are touch events, as a finger sends them. */
async function openTouchScene(browser: Browser, origin: string, society: ReturnType<typeof validateSociety>): Promise<{ page: Page; errors: string[] }> {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 1, reducedMotion: "reduce" });
  onTestFinished(() => page.close().catch(() => undefined));
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push("console.error: " + msg.text()); });
  await openWithWorkspace(page, `${origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
  await settle(page);
  return { page, errors };
}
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
    const main = (): Promise<{ cutaway: string; camera: string; moving: boolean }> => page.evaluate(() => {
      const pane = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
      return { cutaway: pane?.dataset["cutaway"] ?? "", camera: pane?.dataset["camera"] ?? "", moving: !!pane?.dataset["cameraTransition"] };
    });
    const settled = async (): Promise<string> => {
      await page.waitForFunction(() => {
        const pane = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
        return !!pane && !pane.dataset["cameraTransition"];
      }, undefined, { timeout: 60_000 });
      let last = "";
      for (let i = 0; i < 40; i++) {
        await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        const cur = await main();
        if (!cur.moving && cur.camera === last) return cur.camera;
        last = cur.moving ? "" : cur.camera;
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
    await page.locator(".v33-tool-dock-measure").getByRole("button", { name: "Live trends" }).click();
    await page.locator('[data-v33-tool="measure"]').click();
    await page.locator('[data-measure="systems"]').click();
    await panel(page).locator('[data-sys-card="services"]').click();
    await panel(page).locator('[data-sys-card="feeds"]').click();
    await watch(page, "operator");
    const before = { ...(await main()), camera: await settled() };
    assert.equal(before.cutaway, "", "the world starts on the whole city");
    const card = (): Promise<{ focus: string; shown: boolean }> => page.evaluate(() => {
      const hud = [...document.querySelectorAll<HTMLElement>(".orbit-pane > .world-hud")].find((el) => !el.closest(".v33-cam-render"));
      return { focus: document.documentElement.dataset["cameraFocus"] ?? "", shown: !!hud && getComputedStyle(hud).display !== "none" };
    });
    assert.equal((await card()).shown, true, "the world's own place card is visible before opening a camera");
    await panel(page).getByRole("button", { name: "Open Bank" }).click();
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>(".orbit-pane")].some((el) => !el.closest(".v33-cam-render") && !!el.dataset["cutaway"]), undefined, { timeout: 60_000 });
    assert.notEqual((await main()).cutaway, "", "the world shows the camera's place");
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
      // What a finger on its middle would reach. A trial click also waits for two drawn frames, up to a minute on software.
      await page.waitForFunction(() => {
        const box = document.querySelector(".live-dock .live-timeline-toggle")?.getBoundingClientRect();
        return !!box?.width && !!document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.closest(".live-timeline-toggle");
      }, undefined, { timeout: 5_000, polling: 100 }).catch(() => assert.fail(`the timeline is covered on ${where}`));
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

  for (const [width, height] of [[1440, 900], [834, 1194], [1194, 834], [390, 844]] as const) {
    test(`the wall frames the cameras' neighbourhood with no selection or cutaway, and leaving restores the view exactly at ${width}x${height}`, { timeout: 300_000 }, async () => {
      const society = validateSociety(registryDocument("society/amsterdam"));
      installCameraService(society, "stadhuis");
      addCamera(society, "herengracht-bank", "Bank");
      addCamera(society, "stadhuis", "City hall");
      const { page, errors } = await openScene(browser, site.origin, validateSociety(society), width, height);
      const read = (): Promise<{ camera: string; cutaway: string; inspector: boolean }> => page.evaluate(() => {
        const pane = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
        return { camera: pane?.dataset["camera"] ?? "", cutaway: pane?.dataset["cutaway"] ?? "", inspector: !!document.getElementById("inspector") };
      });
      const settled = async (): Promise<string> => {
        let last = "", still = 0;
        for (let i = 0; i < 120 && still < 6; i++) {
          await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
          const now = (await read()).camera;
          still = now === last ? still + 1 : 0;
          last = now;
        }
        return last;
      };
      await page.mouse.move(width * 0.5, height * 0.5);
      for (let i = 0; i < 50; i++) await page.mouse.wheel(0, 200);
      const before = await settled();
      await page.locator('[data-v33-tool="measure"]').click();
      await page.locator('[data-measure="systems"]').click();
      await panel(page).locator('[data-sys-card="services"]').click();
      const services = await settled();
      await panel(page).locator('[data-sys-card="feeds"]').click();
      await watch(page, "operator");
      await panel(page).locator('[data-feed-state="live"]').first().waitFor({ timeout: 60_000 });
      const framed = await settled();
      const during = await read();
      assert.notEqual(framed, services, "the wall moves the world to the cameras' neighbourhood");
      const scaleOf = (key: string): number => Number(key.split(" ")[2]);
      assert.ok(scaleOf(framed) > scaleOf(services) * 1.4, "the framing is tight: the world comes closer than the city view");
      const target = await page.getByLabel("Watching as").boundingBox();
      assert.ok(target && target.height >= 44, "the Watching as control keeps a 44px target");
      assert.equal(during.cutaway, "", "no cutaway opens");
      assert.equal(during.inspector, false, "no place is selected, so no inspector opens");
      for (let hops = 0; hops < 3 && !(await panel(page).locator('[data-sys-card="feeds"]').count()); hops++) await panel(page).getByRole("button", { name: "Back" }).click();
      await panel(page).locator('[data-sys-card="feeds"]').waitFor();
      assert.equal(await settled(), services, "leaving the wall restores the earlier view exactly");
      await panel(page).getByRole("button", { name: "Close Systems overview", exact: true }).click();
      assert.equal(await settled(), before, "closing the panel keeps the viewer's own view");
      assert.deepEqual(errors, []);
      await page.close();
    });
  }

  for (const stop of ["locations", "access"] as const) {
    test(`on a phone, real touches open and collapse the timeline over the ${stop} page without reopening a camera, and the next world touch selects nothing stale`, { timeout: 300_000 }, async () => {
      const society = validateSociety(registryDocument("society/amsterdam"));
      installCameraService(society, "stadhuis");
      addCamera(society, "herengracht-bank", "Bank");
      addCamera(society, "gvb-dispatch", "Lobby").active = false;
      const { page, errors } = await openTouchScene(browser, site.origin, validateSociety(society));
      const tap = (selector: string): Promise<void> => panel(page).locator(selector).tap({ timeout: 8_000 });
      const expanded = (): Promise<string | null> => page.locator(".live-dock .live-timeline-toggle").getAttribute("aria-expanded");
      await page.locator('[data-v33-tool="measure"]').tap();
      await page.locator('[data-measure="systems"]').tap();
      await tap('[data-sys-card="services"]');
      await tap('[data-sys-card="feeds"]');
      await panel(page).getByLabel("Watching as").selectOption("role:operator");
      await tap('[aria-label="Open Lobby"]');
      await tap('[data-action="activate"]');
      await tap('[data-action="deactivate"]');
      await tap('[aria-label="Back"]');
      await tap('[aria-label="Back"]');
      await tap(`[data-sys-field="${stop}"]`);
      await panel(page).locator(stop === "locations" ? '[data-map="plan"]' : ".v33-cam-matrix").waitFor({ timeout: 60_000 });
      assert.equal(await page.locator("#inspector").count(), 0, "leaving a camera leaves no place selected");
      await page.locator(".live-dock .live-timeline-toggle").tap({ timeout: 8_000 });
      assert.equal(await expanded(), "true", "a touch on Timeline opens it");
      await page.getByRole("button", { name: "Collapse timeline" }).tap({ timeout: 8_000 });
      assert.equal(await expanded(), "false", "a touch on Collapse closes the timeline");
      assert.equal(await panel(page).locator("[data-feed]").count(), 0, "the Collapse touch reached Collapse, not a camera row");
      assert.equal(await panel(page).locator(stop === "locations" ? '[data-map="plan"]' : ".v33-cam-matrix").count(), 1, "the page is the one the viewer was on");
      const open = await page.evaluate(() => {
        for (let y = 76; y < 350; y += 4) for (let x = 14; x < 378; x += 8) {
          const el = document.elementFromPoint(x, y);
          if (el?.closest(".orbit-space") && !el.closest(".v33-cam-render")) return { x, y };
        }
        return null;
      });
      assert.ok(open, "a part of the world is exposed to touch");
      await page.touchscreen.tap(open.x, open.y);
      assert.equal(await page.locator('#inspector[data-entity="gvb-dispatch"]').count(), 0, "the next world touch does not revive the camera's place");
      await page.locator(".live-dock .live-timeline-toggle").tap({ trial: true, timeout: 8_000 });
      // The ordinary inspector is fresh: Find, then Bank, opens Bank's own sheet.
      await panel(page).getByRole("button", { name: "Close Systems overview", exact: true }).tap();
      await page.locator('[data-v33-tool="find"]').tap();
      const find = page.locator(".v33-tool-dock-find");
      await find.getByRole("searchbox").fill("Herengracht Guild Bank");
      await find.locator(".v33-dock-row", { hasText: "Herengracht Guild Bank" }).first().tap();
      await page.locator('#inspector[data-entity="herengracht-bank"]').waitFor({ timeout: 30_000 });
      assert.deepEqual(errors, []);
      await page.close();
    });
  }

  test("on a phone a touch on each placement row opens that camera, none is covered by the map", { timeout: 300_000 }, async () => {
    const society = validateSociety(registryDocument("society/amsterdam"));
    installCameraService(society, "stadhuis");
    addCamera(society, "herengracht-bank", "Bank");
    addCamera(society, "stadhuis", "City hall");
    addCamera(society, "gvb-dispatch", "Lobby");
    const { page, errors } = await openTouchScene(browser, site.origin, validateSociety(society));
    await page.locator('[data-v33-tool="measure"]').tap();
    await page.locator('[data-measure="systems"]').tap();
    await panel(page).locator('[data-sys-card="services"]').tap();
    await panel(page).locator('[data-sys-card="station"]').tap();
    await panel(page).locator('[data-sys-field="locations"]').tap();
    await panel(page).locator('[data-map="plan"]').waitFor({ timeout: 60_000 });
    for (const name of ["Bank", "City hall", "Lobby"]) {
      await panel(page).locator(".v33-cam-link", { hasText: name }).tap({ timeout: 8_000 });
      await panel(page).getByRole("heading", { name: `${name} camera` }).or(panel(page).getByText(`${name} camera`)).first().waitFor({ timeout: 30_000 });
      await panel(page).getByRole("button", { name: "Back" }).tap();
      await panel(page).getByRole("button", { name: "Back" }).tap();
      await panel(page).locator('[data-sys-field="locations"]').tap();
      await panel(page).locator('[data-map="plan"]').waitFor({ timeout: 30_000 });
    }
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("City hall opens the same finished cutaway every time", { timeout: 300_000 }, async () => {
    const society = validateSociety(registryDocument("society/amsterdam"));
    installCameraService(society, "stadhuis");
    addCamera(society, "herengracht-bank", "Bank");
    addCamera(society, "stadhuis", "City hall");
    const { page, errors } = await openScene(browser, site.origin, validateSociety(society));
    await page.locator('[data-v33-tool="measure"]').click();
    await page.locator('[data-measure="systems"]').click();
    await panel(page).locator('[data-sys-card="services"]').click();
    await panel(page).locator('[data-sys-card="feeds"]').click();
    await watch(page, "operator");
    const seen: string[] = [];
    for (let visit = 0; visit < 3; visit++) {
      await panel(page).getByRole("button", { name: "Open City hall" }).click();
      await page.waitForFunction(() => {
        const panes = [...document.querySelectorAll<HTMLElement>(".orbit-pane")];
        const main = panes.find((el) => !el.closest(".v33-cam-render")), feed = document.querySelector<HTMLElement>(".v33-cam-render[data-render='world'] .orbit-pane");
        // Both panes show the finished cutaway of the place: the world's and the tile's own.
        return main?.dataset["cutaway"] === "stadhuis" && main.dataset["worldLayer"] === "meshes" && feed?.dataset["cutaway"] === "stadhuis" && Number(feed.dataset["cutDepth"]) > 0.72 && !!feed.dataset["camera"];
      }, undefined, { timeout: 60_000 });
      await settle(page);
      seen.push(await page.evaluate(() => {
        const feed = [...document.querySelectorAll<HTMLElement>(".v33-cam-render .orbit-pane")][0];
        const main = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
        return `${main?.dataset["cutaway"]} ${feed?.dataset["cutaway"]} ${feed?.dataset["camera"]}`;
      }));
      await panel(page).getByRole("button", { name: "Back" }).click();
      await panel(page).locator('[data-feed-state="live"]').first().waitFor({ timeout: 60_000 });
    }
    assert.equal(new Set(seen).size, 1, `City hall opens the same way each time: ${seen.join(" | ")}`);
    assert.deepEqual(errors, []);
    await page.close();
  });
});
