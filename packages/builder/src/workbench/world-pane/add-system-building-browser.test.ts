// Build mode through Add a system's cards on the four V33 layouts (Design-Board v33 addsystem, buildservices,
// buildinstruments, buildbridge): Shared weather and its neighbours (Weather service, Visit counter) open their sheets
// with the Building bar kept, Systems chosen and the run "Paused while building" behind a lock. Back returns to Add a
// system, the Building bar's Systems too, and Done or a sheet's Close leaves build mode with the run as it was before.
// Public transport and Population open the World builder in build mode; on its own it stays the standalone editor.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openBuild, openScene, settle } from "./v33-browser-test-support.ts";

const LAYOUTS = [
  { name: "desktop", width: 1440, height: 900, playing: true },
  { name: "portrait", width: 834, height: 1194, playing: true },
  { name: "landscape", width: 1194, height: 834, playing: false },
  { name: "mobile", width: 390, height: 844, playing: false },
] as const;

const PAUSE = '.live-strip [aria-label="Pause live simulation"]', PLAY = '.live-strip [aria-label="Play live simulation"]';

/** What build mode shows: the Building bar with its chosen category, the lock and the run's state. */
async function building(page: Page): Promise<{ bar: boolean; chosen: string | null; lock: boolean; state: string; play: boolean; tools: boolean }> {
  await settle(page);
  return page.evaluate(() => {
    // On screen with a real size: the lock and its words, not merely in the page.
    const shown = (el: Element | null): boolean => {
      const box = el?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ? el.getBoundingClientRect() : null;
      return !!box && box.width >= 16 && box.height >= 12 && box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth;
    };
    const bar = document.querySelector(".v33-building-bar");
    return {
      bar: !!bar,
      chosen: bar?.querySelector('[aria-pressed="true"]')?.getAttribute("data-build-category") ?? null,
      lock: shown(document.querySelector(".live-dock[data-building] .v33-build-lock")) && shown(document.querySelector(".live-dock[data-building] .live-run-state")),
      state: document.querySelector(".live-strip .live-run-state")?.textContent?.trim() ?? "",
      play: !!document.querySelector(".live-strip .live-play"),
      tools: !!document.querySelector('nav.v33-tools-bar[aria-label="World tools"]'),
    };
  });
}

/** The World builder's controls that something outside it covers at their middle. */
async function covered(page: Page): Promise<string[]> {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.world-builder-drawer :is(button, input, [role="tab"])')]
    .filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    .filter((el) => {
      const box = el.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
      const top = document.elementFromPoint(x, y);
      return !top?.closest(".world-builder-drawer");
    })
    .map((el) => el.getAttribute("aria-label") ?? el.textContent?.trim() ?? el.tagName));
}

/** With NOOPOLIS_SHOTS set, keeps a picture of each step there for the board comparison. */
const shot = async (page: Page, name: string): Promise<void> => {
  const dir = process.env["NOOPOLIS_SHOTS"];
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
};

const BUILDING = { bar: true, chosen: "systems", lock: true, state: "Paused while building", play: false, tools: false };

async function addSystem(page: Page): Promise<void> {
  await openBuild(page);
  await page.locator('.v33-tool-dock-build [data-build-category="systems"]').click();
  await page.getByRole("region", { name: "Add a system" }).waitFor();
}

describe.skipIf(!driver)("Build mode through Add a system's cards", () => {
  let browser: Browser;
  let site: StaticSite;
  const amsterdam = validateSociety(registryDocument("society/amsterdam"));

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  for (const layout of LAYOUTS) {
    test(`${layout.name}: the cards keep build mode, Back and Systems return, Done and Close restore playback`, { timeout: 300_000 }, async () => {
      const { page, errors } = await openScene(browser, site.origin, amsterdam, layout.width, layout.height);
      try {
        if (layout.playing) { await page.locator(PLAY).click(); await page.locator(PAUSE).waitFor(); }
        else await page.locator(PLAY).waitFor();
        const before = layout.playing ? "Running" : "Paused";

        await addSystem(page);
        assert.deepEqual(await building(page), BUILDING, "Add a system");
        await shot(page, layout.name + "-add-system");
        assert.equal(await page.locator(PAUSE).count(), 0, "the run holds while building");

        // Shared weather, then Back to Add a system.
        await page.locator('[data-sys-card="linked"]').click();
        await page.getByRole("region", { name: "Linked simulations" }).waitFor();
        assert.deepEqual(await building(page), BUILDING, "Shared weather");
        await shot(page, layout.name + "-shared-weather");
        await page.getByRole("button", { name: "Back to Add a system" }).click();
        await page.getByRole("region", { name: "Add a system" }).waitFor();
        assert.deepEqual(await building(page), BUILDING, "Back from Shared weather");

        // Visit counter opens the Measure library; the Building bar's Systems comes back to Add a system.
        await page.locator('[data-sys-card="visits"]').click();
        await page.locator(".v33-tool-dock-measure").waitFor();
        assert.deepEqual(await building(page), BUILDING, "Visit counter");
        await shot(page, layout.name + "-visits");
        // Phones show only Building and Done (board mobile); there Done and Build's Systems reopen the sheet.
        const systems = page.locator('.v33-building-bar [data-build-category="systems"]');
        if (await systems.isVisible()) await systems.click();
        else { await page.locator(".v33-building-bar .v33-build-done").click(); await page.locator(".v33-building-bar").waitFor({ state: "detached" }); await addSystem(page); }
        await page.getByRole("region", { name: "Add a system" }).waitFor();
        assert.equal(await page.locator(".v33-tool-dock-measure").count(), 0, "Systems closes the card's sheet");
        assert.deepEqual(await building(page), BUILDING, "Systems from Visit counter");

        // Weather service opens the run's weather settings, then Done leaves build mode as the run was.
        await page.locator('[data-sys-card="weather"]').click();
        await page.locator('.live-panel[data-view="activity"]').waitFor();
        assert.deepEqual(await building(page), BUILDING, "Weather service");
        await shot(page, layout.name + "-weather");
        await page.locator(".v33-building-bar .v33-build-done").click();
        await page.locator('.live-panel[data-view="activity"]').waitFor({ state: "detached" });
        await page.locator(layout.playing ? PAUSE : PLAY).waitFor();
        assert.deepEqual(await building(page), { bar: false, chosen: null, lock: false, state: before, play: true, tools: true }, "Done");

        // A sheet's Close ends build mode too, and Escape on Add a system.
        await addSystem(page);
        await page.locator('[data-sys-card="linked"]').click();
        await page.getByRole("button", { name: "Close Linked simulations" }).click();
        await page.locator(layout.playing ? PAUSE : PLAY).waitFor();
        assert.deepEqual(await building(page), { bar: false, chosen: null, lock: false, state: before, play: true, tools: true }, "Close");
        await addSystem(page);
        await page.keyboard.press("Escape");
        await page.getByRole("region", { name: "Add a system" }).waitFor({ state: "detached" });
        await page.locator(layout.playing ? PAUSE : PLAY).waitFor();
        assert.equal((await building(page)).bar, false, "Escape");
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    });

    test(`${layout.name}: Public transport and Population keep build mode in the World builder; Back, Close and Apply`, { timeout: 300_000 }, async () => {
      const { page, errors } = await openScene(browser, site.origin, amsterdam, layout.width, layout.height);
      const builder = page.getByRole("region", { name: "World builder" });
      const tab = (): Promise<string> => builder.locator('.wb-tabs [role="tab"][aria-selected="true"]').innerText();
      try {
        if (layout.playing) { await page.locator(PLAY).click(); await page.locator(PAUSE).waitFor(); }
        else await page.locator(PLAY).waitFor();
        const before = layout.playing ? "Running" : "Paused";
        const after = { bar: false, chosen: null, lock: false, state: before, play: true, tools: true };

        // Standalone: the World builder from the world's own edit control has no Back and no build mode.
        await page.evaluate(() => document.querySelector<HTMLElement>('[data-action="world-mode"][data-id="edit"]')?.click());
        await builder.waitFor();
        assert.equal(await builder.getByRole("button", { name: "Back to Add a system" }).count(), 0, "no Back when standalone");
        // It pauses for the edit as it always has, with its own play button and no lock, and plays again on close.
        assert.deepEqual(await building(page), { ...after, state: "Paused" }, "standalone World builder");
        await builder.getByRole("button", { name: "Close world builder" }).click();
        await builder.waitFor({ state: "detached" });
        await page.locator(layout.playing ? PAUSE : PLAY).waitFor();
        assert.deepEqual(await building(page), after, "standalone World builder closed");

        // Public transport: build mode stays; Back returns to Add a system.
        await addSystem(page);
        await page.locator('[data-sys-card="transit"]').click();
        await builder.waitFor();
        assert.equal(await tab(), "Transit");
        assert.deepEqual(await building(page), BUILDING, "Public transport");
        assert.deepEqual(await covered(page), [], "the lock covers no World builder control");
        // The world overview the World builder brings in sits below the Building bar, never under it.
        const overlap = await page.evaluate(() => {
          const bar = document.querySelector(".v33-building-bar")?.getBoundingClientRect(), hud = document.querySelector(".orbit-pane > .world-hud");
          const box = hud instanceof HTMLElement && hud.offsetParent ? hud.getBoundingClientRect() : null;
          return bar && box && box.width && box.left < bar.right && box.top < bar.bottom ? bar.bottom - box.top : 0;
        });
        assert.equal(overlap, 0, "the world overview clears the Building bar");
        await shot(page, layout.name + "-transit");
        await builder.getByRole("button", { name: "Back to Add a system" }).click();
        await page.getByRole("region", { name: "Add a system" }).waitFor();
        assert.equal(await builder.count(), 0);
        assert.deepEqual(await building(page), BUILDING, "Back from Public transport");

        // Population: Close (cancel) drops the draft and leaves build mode with the run as it was.
        await page.locator('[data-sys-field="population"]').click();
        await builder.waitFor();
        assert.equal(await tab(), "Population");
        assert.deepEqual(await building(page), BUILDING, "Population");
        assert.deepEqual(await covered(page), [], "the lock covers no World builder control");
        const count = builder.locator('section[aria-label="Population counts"] input').first();
        const start = Number(await count.inputValue());
        await count.fill(String(start + 1));
        await builder.getByRole("button", { name: "Close world builder" }).click();
        await builder.waitFor({ state: "detached" });
        await page.locator(layout.playing ? PAUSE : PLAY).waitFor();
        assert.deepEqual(await building(page), after, "Close");

        // Population again: the draft starts over, and Apply saves it and leaves build mode the same way.
        await addSystem(page);
        await page.locator('[data-sys-field="population"]').click();
        await builder.waitFor();
        assert.equal(Number(await count.inputValue()), start, "a closed draft is not kept");
        await count.fill(String(start + 1));
        await builder.getByRole("button", { name: /Apply to world/ }).click();
        await builder.waitFor({ state: "detached", timeout: 120_000 });
        await page.locator(layout.playing ? PAUSE : PLAY).waitFor();
        assert.deepEqual(await building(page), after, "Apply");
        await page.evaluate(() => document.querySelector<HTMLElement>('[data-action="world-mode"][data-id="edit"]')?.click());
        await builder.waitFor();
        await builder.getByRole("tab", { name: "Population" }).click();
        assert.equal(Number(await count.inputValue()), start + 1, "Apply saved the count");
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    });
  }
});
