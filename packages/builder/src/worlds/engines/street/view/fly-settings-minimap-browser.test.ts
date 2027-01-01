// Headless browser tests for camera fly-to/cut transitions, the sidebar Settings dialog, and the city minimap.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { cityLimit, driver, launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { choosePlace, openPlaceFinder } from "../../../../../scripts/place-finder-driver.ts";
import { painted } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

const appUrl = new URL("../../../../../dist/offline.html", import.meta.url);

async function waitWorldSettled(page: Page): Promise<void> {
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
  await page.locator('.orbit-pane[data-map-tiles-pending="0"]').waitFor();
}

interface ObservedTransition {
  kinds: string[];
  scales: number[];
  maxFade: number;
}

async function installTransitionObserver(page: Page): Promise<void> {
  await page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane");
    if (!pane) throw Error("No .orbit-pane");
    const log: { kinds: string[]; scales: number[]; maxFade: number } = { kinds: [], scales: [], maxFade: 0 };
    Object.assign(window, { __transitionLog: log });
    const record = (): void => {
      const kind = pane.dataset["cameraTransition"];
      if (kind && !log.kinds.includes(kind)) log.kinds.push(kind);
      const fade = Number(pane.dataset["cameraTransitionFade"] || 0);
      if (fade > log.maxFade) log.maxFade = fade;
      const scale = Number((pane.dataset["camera"] || "").split(" ")[2]);
      if (Number.isFinite(scale) && scale > 0 && kind) log.scales.push(scale);
    };
    const obs = new MutationObserver(record);
    obs.observe(pane, {
      attributes: true,
      attributeFilter: ["data-camera-transition", "data-camera-transition-progress", "data-camera-transition-fade", "data-camera"],
    });
    Object.assign(window, { __transitionObserver: obs });
  });
}

async function readTransitionLog(page: Page): Promise<ObservedTransition> {
  return page.evaluate(() => {
    const win = window as unknown as { __transitionLog: ObservedTransition; __transitionObserver?: MutationObserver };
    win.__transitionObserver?.disconnect();
    return win.__transitionLog;
  });
}

async function followViaFinder(page: Page, personName: string): Promise<void> {
  const finder = await openPlaceFinder(page);
  await finder.getByRole("group", { name: "Place types" }).getByRole("button", { name: "Agents", exact: true }).click();
  await finder.getByRole("combobox").fill(personName);
  const follow = finder.locator(".place-finder-follow");
  await follow.waitFor({ state: "visible" });
  await follow.click();
}

test("follow from far flies smoothly, Cut fades instead, settings persist, and minimap navigates", { skip: !driver, timeout: cityLimit(120_000) }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const project = amsterdamSociety();
  // Shorter viewports hide the minimap while the interior controls are open.
  const page = await browser.newPage({ viewport: { width: 1280, height: 920 }, offline: true });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  t.onTestFinished(async () => { await page.close(); assert.deepEqual(errors, []); });

  const url = new URL(appUrl);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  url.hash = "world";
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });

  const pane = page.locator(".orbit-pane");
  await waitWorldSettled(page);
  await page.locator('.city-minimap[data-minimap-ready="true"]').waitFor();

  // The V33 map dock: the minimap in the bottom-left corner with the map credit across its top, clear of other
  // panels. Hovering it opens the full credit, Layers with Street plan, and fit, zoom and camera, stacked above it.
  await page.locator(".map-dock").hover();
  await page.waitForFunction(() => {
    const el = document.querySelector(".map-dock .map-dock-camera");
    return !!el && getComputedStyle(el).opacity === "1";
  });
  const dockCheck = await page.evaluate(() => {
    const paneRect = document.querySelector(".orbit-pane")!.getBoundingClientRect();
    const dock = document.querySelector(".map-dock")!;
    const dockRect = dock.getBoundingClientRect();
    const overlaps = (a: DOMRect, b: DOMRect): boolean =>
      !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
    const docked = [".city-minimap", "[data-map-layers-trigger]", "[data-city-plan]", '[data-action="fit"][aria-label]',
      '[data-action="zoom-in"]', "[data-zoom]", ".orbit-tools", ".first-person", ".map-credit", ".v33-osm-credit"]
      .filter((sel) => !dock.querySelector(sel));
    const collisions = [".live-strip", ".world-hud", ".gesture-hint", ".add-wrap", ".v33-tools-bar"].filter((sel) => {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      return r && r.width > 0 && r.height > 0 && overlaps(dockRect, r);
    });
    const credit = document.querySelector(".map-credit")!.getBoundingClientRect();
    const osm = dock.querySelector(".v33-osm-credit")!.getBoundingClientRect();
    const map = document.querySelector(".city-minimap-stage")!.getBoundingClientRect();
    const camera = document.querySelector(".map-dock-camera")!.getBoundingClientRect();
    const layers = document.querySelector(".map-dock .view-layers")!.getBoundingClientRect();
    const fpv = dock.querySelector(".map-dock-camera .first-person")!.getBoundingClientRect();
    const hint = document.querySelector(".gesture-hint")!.getBoundingClientRect();
    const shown = (r: DOMRect): boolean => document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest(".map-dock") === dock;
    return {
      isLeft: dockRect.left < paneRect.left + paneRect.width * 0.35,
      isBottom: dockRect.bottom > paneRect.top + paneRect.height * 0.9,
      docked, collisions,
      // Bottom up: the minimap (its credit across the top), the layers, the camera row, the full credit.
      inOrder: osm.top >= map.top && osm.bottom <= map.bottom && layers.bottom <= map.top && camera.bottom <= layers.top &&
        credit.bottom <= camera.top && [credit, layers, camera].every((r) => r.left >= dockRect.left),
      creditShown: shown(osm) && shown(credit),
      fpvFits: fpv.width > 0 && fpv.left >= camera.left && fpv.right <= camera.right,
      hintCenter: Math.round(hint.left + hint.width / 2 - (paneRect.left + paneRect.width / 2)),
      hintTop: hint.top < paneRect.top + 80,
    };
  });
  assert.equal(dockCheck.isLeft, true, "the map dock must sit on the left side of the world view");
  assert.equal(dockCheck.isBottom, true, "the map dock must sit at the bottom of the world view");
  assert.deepEqual(dockCheck.docked, [], "the minimap, layers, street plan, fit, zoom, camera and credits sit in the map dock");
  assert.deepEqual(dockCheck.collisions, [], "the map dock must not overlap other HUD controls");
  assert.equal(dockCheck.creditShown, true, "nothing covers the map credits");
  assert.equal(dockCheck.inOrder, true, "the layers, camera and credit stack above the minimap");
  assert.equal(dockCheck.fpvFits, true, "the first-person control fits the camera row");
  assert.ok(Math.abs(dockCheck.hintCenter) <= 1, "the gesture hint is centred over the world, off by " + dockCheck.hintCenter);
  assert.equal(dockCheck.hintTop, true, "the gesture hint sits at the top of the world");

  // The Layers popover opens beside the dock and its Transit and Activity heatmaps still switch on.
  await page.getByRole("button", { name: "Map layers", exact: true }).click();
  for (const [name, flag] of [["Show transit heatmap", "data-show-transit"], ["Show activity heatmap", "data-show-activity"]] as const) {
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await pane.getAttribute(flag), "true", name);
  }
  await page.keyboard.press("Escape");

  // 1. Zoom in on Oude Kerk first, then follow a far-away resident to trigger a full fly-to arc.
  await choosePlace(page, "oude-kerk");
  await page.waitForFunction(() => !document.querySelector<HTMLElement>(".orbit-pane")?.dataset["cameraTransition"]);
  await painted(page);

  // Pick a named resident from the project who is far from Oude Kerk (e.g. a resident in another district).
  const targetPerson = project.people.find((p) => !p.teamIds.includes("oude-kerk")) ?? project.people[0];
  assert.ok(targetPerson, "Amsterdam has residents");

  // Zoom in near the far edge of the city via minimap drag so the resident is guaranteed to be far away.
  const stage = page.locator(".city-minimap-stage");
  const box = await stage.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width * 0.14, box.y + box.height * 0.84);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.12, box.y + box.height * 0.86, { steps: 3 });
  await page.mouse.up();
  await painted(page);

  await installTransitionObserver(page);
  await followViaFinder(page, targetPerson.name);
  await page.waitForFunction((id) => {
    const el = document.querySelector<HTMLElement>(".orbit-pane");
    return el?.dataset["following"] === id && !el.dataset["cameraTransition"] && !!el.dataset["cameraTransitionLast"];
  }, targetPerson.id);
  const flyLog = await readTransitionLog(page);
  assert.ok(flyLog.kinds.includes("fly"), "expected a fly transition, saw " + JSON.stringify(flyLog));
  assert.equal(await pane.getAttribute("data-following"), targetPerson.id);
  assert.equal(await pane.getAttribute("data-camera-transition-last"), "fly");
  const endScale = Number(((await pane.getAttribute("data-camera")) ?? "").split(" ")[2]);
  const minMidScale = Math.min(...flyLog.scales);
  assert.ok(minMidScale < endScale * 0.85, `expected zoom-out dip below end scale (${minMidScale} vs ${endScale})`);
  assert.equal(await page.locator(".city-minimap").getAttribute("data-minimap-following"), "true");

  // 2. Open Settings from the top bar, switch to Cut, verify persistence across reload.
  await page.getByRole("button", { name: "App settings", exact: true }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByRole("heading", { name: "Settings" }).waitFor();
  await dialog.getByRole("radio", { name: "Cut" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  await dialog.waitFor({ state: "detached" });

  await page.reload();
  await waitWorldSettled(page);
  await page.locator('.city-minimap[data-minimap-ready="true"]').waitFor();
  await page.getByRole("button", { name: "App settings", exact: true }).click();
  await dialog.getByRole("heading", { name: "Settings" }).waitFor();
  assert.equal(await dialog.getByRole("radio", { name: "Cut" }).getAttribute("aria-checked"), "true");
  await dialog.getByRole("button", { name: "Done" }).click();
  await dialog.waitFor({ state: "detached" });

  // 3. Follow with Cut setting fades instead of flying.
  await installTransitionObserver(page);
  await followViaFinder(page, targetPerson.name);
  await page.waitForFunction((id) => {
    const el = document.querySelector<HTMLElement>(".orbit-pane");
    return el?.dataset["following"] === id && !el.dataset["cameraTransition"] && el.dataset["cameraTransitionLast"] === "cut";
  }, targetPerson.id);
  const cutLog = await readTransitionLog(page);
  assert.ok(cutLog.kinds.includes("cut"), "expected cut transition, saw " + JSON.stringify(cutLog));
  assert.ok(cutLog.maxFade > 0.5, "expected visible fade veil, maxFade=" + cutLog.maxFade);

  // 4. Minimap click moves the camera, and hiding it persists across reload.
  const beforeClick = await pane.getAttribute("data-camera");
  const minimapBox = await page.locator(".city-minimap-stage").boundingBox();
  assert.ok(minimapBox);
  // Below the V33 credit that runs across the minimap's top.
  await page.mouse.click(minimapBox.x + minimapBox.width * 0.78, minimapBox.y + minimapBox.height * 0.6);
  await page.waitForFunction((prev) => {
    const el = document.querySelector<HTMLElement>(".orbit-pane");
    return !el?.dataset["cameraTransition"] && el?.dataset["camera"] !== prev;
  }, beforeClick);
  assert.notEqual(await pane.getAttribute("data-camera"), beforeClick);

  await page.getByRole("button", { name: "Hide minimap" }).click();
  await page.locator(".city-minimap").waitFor({ state: "hidden" });
  await page.reload();
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor();
  assert.equal(await page.locator(".city-minimap").isVisible(), false);
});
