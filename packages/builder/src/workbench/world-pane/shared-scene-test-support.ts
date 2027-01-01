// A city the camera tests share while it stays as it opened (shared-page-driver.ts). Its state is the saved design, the
// run's tick, the world's view, every panel, canvas and switched on control in the page, what the browser keeps, and the frame listeners.
import assert from "node:assert/strict";
import type { Browser, BrowserContextOptions, Page } from "playwright-core";
import { onTestFinished } from "vitest";
import type { Society } from "@noopolis/model";
import { sharedPage, type SharedPage, type SharedPageRules } from "../../../scripts/shared-page-driver.ts";
import { showScene } from "./v33-browser-test-support.ts";

export interface Scene { page: Page; errors: string[] }

/** How many live frame listeners were added since the city opened; none may outlive the panel that added them. */
export const listeners = (page: Page): Promise<number> => page.evaluate(() => Number(Reflect.get(window, "__liveListeners") ?? 0));
const countListeners = (page: Page): Promise<void> => page.evaluate(() => {
  Reflect.set(window, "__liveListeners", 0);
  const add = window.addEventListener.bind(window), remove = window.removeEventListener.bind(window);
  const count = (by: number): void => { Reflect.set(window, "__liveListeners", Number(Reflect.get(window, "__liveListeners")) + by); };
  window.addEventListener = (type: string, ...rest: [EventListenerOrEventListenerObject, (boolean | AddEventListenerOptions)?]) => {
    if (type === "noopolis-live-frame") count(1);
    add(type, ...rest);
  };
  window.removeEventListener = (type: string, ...rest: [EventListenerOrEventListenerObject, (boolean | EventListenerOptions)?]) => {
    if (type === "noopolis-live-frame") count(-1);
    remove(type, ...rest);
  };
});

/** Waits until the world's own view stands still for a few frames. */
const still = (page: Page): Promise<void> => page.evaluate(async () => {
  const pose = (): string => {
    const pane = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
    return pane?.dataset["cameraTransition"] !== undefined ? "" : pane?.dataset["camera"] ?? "";
  };
  for (let i = 0, same = 0, last = ""; i < 120 && same < 4; i++) {
    await new Promise((done) => requestAnimationFrame(done));
    const now = pose();
    same = now && now === last ? same + 1 : 0;
    last = now;
  }
});

const stateOf = async ({ page, errors }: Scene) => {
  await still(page);
  return { errors: [...errors], ...await page.evaluate(() => {
    const pane = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));
    const { camera, cutaway, cutDepth, liveTick, worldLayer, following } = pane?.dataset ?? {};
    const kept = (store: Storage): Record<string, unknown> => Object.fromEntries(Object.keys(store).sort().map((key) => {
      const text = store.getItem(key) ?? "";
      try { return [key, JSON.parse(text) as unknown]; } catch { return [key, text]; }
    }));
    return {
      address: location.href, saved: kept(localStorage), session: kept(sessionStorage),
      view: { camera, cutaway, cutDepth, worldLayer, following, low: pane?.hasAttribute("data-camera-low") }, tick: liveTick,
      playing: !!document.querySelector('[aria-label="Pause live simulation"]'),
      panels: [".v33-systems-panel", "#inspector", '[class*="v33-tool-dock-"]', "dialog[open]", '.live-timeline-toggle[aria-expanded="true"]', "html[data-camera-focus]", ".v33-cam-render"]
        .filter((selector) => document.querySelector(selector)),
      // Every control that is on or open, by its name, and whether the world's own card shows.
      on: [...document.querySelectorAll('[aria-pressed="true"], [aria-expanded="true"], [aria-checked="true"], [aria-selected="true"], details[open]')]
        .filter((el) => !el.closest(".v33-cam-render")).map((el) => el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 40) ?? "").sort(),
      card: getComputedStyle(document.querySelector(".orbit-pane > .world-hud") ?? document.body).display,
      canvases: document.querySelectorAll("canvas").length, listeners: Number(Reflect.get(window, "__liveListeners") ?? 0),
    };
  }) };
};

/** Closes what a viewer can have opened, by the controls a viewer has, and goes back to the whole city. */
async function tidy({ page }: Scene): Promise<void> {
  const close = page.getByRole("button", { name: "Close Systems overview", exact: true });
  if (await close.isVisible()) await close.click();
  await page.locator(".v33-systems-panel").waitFor({ state: "detached" });
  const trends = page.locator('.world-kpis-expand[aria-expanded="true"]').first();
  if (await trends.isVisible()) await trends.click({ timeout: 5_000 });
  const inspector = page.locator('#inspector [data-action="close-inspector"]').first();
  if (await inspector.isVisible()) await inspector.click({ timeout: 5_000 });
  const tool = page.locator('[data-v33-tool][aria-pressed="true"], [data-v33-tool][aria-expanded="true"]').first();
  if (await tool.isVisible()) await tool.click({ timeout: 5_000 });
  // A phone does not show this button: there a moved view stays moved, and the next test opens its own city.
  const fit = page.getByRole("button", { name: "Fit view", exact: true, includeHidden: true }).first();
  const dock = page.locator(".map-dock");
  if (await fit.count() && await dock.isVisible() && await page.locator("[data-zoom]").first().getAttribute("data-zoom-level") !== "100") {
    await dock.hover({ timeout: 5_000 });
    if (await fit.isVisible()) await fit.click({ timeout: 5_000 });
  }
}

export interface SharedScenes { take(society: Society, size?: BrowserContextOptions): Promise<Scene>; close(): Promise<void> }

/** `take` gives a test the city of `society`, in a window as `size` says. The next test gets the same one only if nothing was left on it. */
export function sharedScenes(browser: () => Browser, origin: () => string): SharedScenes {
  const shared: SharedPage = sharedPage((why) => console.log(`This test opens its own city, as the one before cannot serve: ${why}.`));
  return {
    async take(society, size = { viewport: { width: 1440, height: 900 } }) {
      const rules: SharedPageRules<Scene, Awaited<ReturnType<typeof stateOf>>> = {
        async open() {
          const scene = await showScene(await browser().newPage({ deviceScaleFactor: 1, reducedMotion: "reduce", ...size }), origin(), society);
          await countListeners(scene.page);
          return scene;
        },
        state: stateOf, tidy, close: ({ page }) => page.close(),
      };
      const scene = await shared.take(JSON.stringify([size, society]), rules);
      onTestFinished(async ({ task }) => {
        const passed = task.result?.state !== "fail";
        await shared.give(passed);
        if (passed) assert.deepEqual(scene.errors, [], "errors after the test");
      });
      return scene;
    },
    close: () => shared.close(),
  };
}
