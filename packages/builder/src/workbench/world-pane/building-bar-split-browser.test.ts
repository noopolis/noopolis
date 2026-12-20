// The Building bar in Split on tablets (Design-Board v33 split, addsystem, buildbridge): the world pane is too narrow for
// the bar in one row, so it wraps, and nothing covers a category or Done. A real touch at the middle of each visible
// category and of Done lands on it, with Add a system open and with the Linked simulations sheet open under the bar.
// Government and Systems then switch the open sheet, and Done ends build mode with the run as it was.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { settle } from "./v33-browser-test-support.ts";

const LAYOUTS = [
  { name: "tablet landscape", width: 1194, height: 834 },
  { name: "tablet portrait", width: 834, height: 1194 },
] as const;

const BAR = '.v33-building-bar :is(.v33-building-tab, .v33-build-done)';

/** Taps the middle of each visible category and Done with a real touch, the click held back so nothing changes, and
 * names what each tap reached; also whether any of them sits outside the screen or the world pane. */
async function touches(page: Page): Promise<{ reached: Record<string, string>; outside: string[] }> {
  await settle(page);
  const targets = await page.evaluate((query) => [...document.querySelectorAll<HTMLElement>(query)].filter((el) => el.checkVisibility()).map((el) => {
    const r = el.getBoundingClientRect(), pane = el.closest(".map-panel")?.getBoundingClientRect();
    const out = r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight || (!!pane && (r.left < pane.left || r.right > pane.right));
    return { name: el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "", x: r.left + r.width / 2, y: r.top + r.height / 2, out };
  }), BAR);
  await page.evaluate(() => {
    const hold = (event: Event): void => {
      const hit = event.target instanceof Element ? event.target.closest("button") : null;
      document.body.dataset["tapped"] = hit?.getAttribute("aria-label") ?? hit?.textContent?.trim() ?? "nothing";
      event.preventDefault(); event.stopImmediatePropagation();
    };
    window.addEventListener("click", hold, { capture: true });
    document.body.dataset["holdTaps"] = "";
    window.addEventListener("noopolis:release-taps", () => window.removeEventListener("click", hold, { capture: true }), { once: true });
  });
  const reached: Record<string, string> = {};
  for (const target of targets) {
    await page.evaluate(() => { delete document.body.dataset["tapped"]; });
    await page.touchscreen.tap(target.x, target.y);
    reached[target.name] = await page.evaluate(() => document.body.dataset["tapped"] ?? "no click");
  }
  await page.evaluate(() => window.dispatchEvent(new Event("noopolis:release-taps")));
  return { reached, outside: targets.filter((target) => target.out).map((target) => target.name) };
}

/** With NOOPOLIS_SHOTS set, keeps a picture of each state there for the board comparison. */
const shot = async (page: Page, name: string): Promise<void> => {
  const dir = process.env["NOOPOLIS_SHOTS"];
  if (dir) await page.screenshot({ path: `${dir}/split-${name}.png` });
};

const pressed = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.querySelector('.v33-building-bar [aria-pressed="true"]')?.getAttribute("data-build-category") ?? null);
const locked = (page: Page): Promise<boolean> => page.evaluate(() => !!document.querySelector(".live-dock[data-building] .v33-build-lock"));

describe.skipIf(!driver)("Building bar in Split on tablets", () => {
  let browser: Browser;
  let site: StaticSite;
  const amsterdam = validateSociety(registryDocument("society/amsterdam")), berlin = validateSociety(registryDocument("society/berlin"));

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  for (const layout of LAYOUTS) {
    test(`${layout.name}: a real touch reaches every category and Done, with and without the Linked simulations sheet`, { timeout: 300_000 }, async () => {
      const page = await browser.newPage({ viewport: { width: layout.width, height: layout.height }, deviceScaleFactor: 1, reducedMotion: "reduce", hasTouch: true, isMobile: true });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam, berlin] });
        await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
        await page.getByRole("group", { name: "Workspace view" }).getByRole("button", { name: "Split", exact: true }).tap();
        await page.locator('.editor-deck[data-view="split"]').waitFor();
        const play = page.locator('.live-strip [aria-label="Play live simulation"]');
        await play.waitFor();
        const addSystem = async (): Promise<void> => {
          await page.locator('.v33-tool-btn[data-v33-tool="build"]').tap();
          await page.getByRole("region", { name: "Build tools" }).waitFor();
          await page.locator('.v33-tool-dock-build [data-build-category="systems"]').tap();
          await page.getByRole("region", { name: "Add a system" }).waitFor();
        };
        const names = ["Office", "Home", "Shop", "Person", "Government", "Systems", "Done"];
        const every = Object.fromEntries(names.map((name) => [name, name]));

        await addSystem();
        assert.equal(await pressed(page), "systems");
        await shot(page, layout.width + "-add-system");
        assert.deepEqual(await touches(page), { reached: every, outside: [] }, "Add a system");
        // The taps were real: Government opens its sheet in the bar, Systems comes back to Add a system.
        await page.touchscreen.tap(...await middle(page, '[data-build-category="government"]'));
        await page.locator('.v33-building-bar[data-building-open="government"]').waitFor();
        await shot(page, layout.width + "-government");
        assert.deepEqual(await touches(page), { reached: every, outside: [] }, "Government");
        await page.touchscreen.tap(...await middle(page, '.v33-building-bar [data-build-category="systems"]'));
        await page.getByRole("region", { name: "Add a system" }).waitFor();
        assert.equal(await pressed(page), "systems");

        // Linked simulations opens under the bar: every category and Done still take the touch, and the lock stays.
        await page.getByRole("region", { name: "Add a system" }).locator('[data-sys-card="linked"]:enabled').tap();
        const sheet = page.getByRole("region", { name: "Linked simulations" });
        await sheet.locator('[data-link-update="sample"]').waitFor({ timeout: 120_000 });
        assert.ok(await locked(page), "the lock stays");
        await shot(page, layout.width + "-linked");
        assert.deepEqual(await touches(page), { reached: every, outside: [] }, "Linked simulations");
        await sheet.getByRole("button", { name: "Back to Add a system" }).tap();
        await page.getByRole("region", { name: "Add a system" }).waitFor();
        assert.ok(await locked(page), "Back keeps build mode");
        // Done takes the touch and ends build mode with the run paused, as it was.
        await page.touchscreen.tap(...await middle(page, ".v33-building-bar .v33-build-done"));
        await page.locator(".v33-building-bar").waitFor({ state: "detached" });
        await play.waitFor();
        assert.equal(await locked(page), false);
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    });
  }
});

async function middle(page: Page, selector: string): Promise<[number, number]> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw Error("Not on screen: " + selector);
  return [box.x + box.width / 2, box.y + box.height / 2];
}
