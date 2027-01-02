// The project's own sheet and the Session panel share the right edge. At every window width the sheet ends above the
// open panel, so a mouse or a finger reaches each control of both.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { settle } from "./v33-browser-test-support.ts";

const TOUCH = [[640, 900], [768, 1024], [900, 900]] as const;
const WIDE = [[1024, 768], [1180, 820], [1280, 720], [1366, 768], [1440, 900], [1512, 982], [1680, 1050], [1920, 1080], [2560, 1440], [3440, 1440]] as const;

describe.skipIf(!driver)("Project sheet and Session panel", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => {
      await browser.close();
      await site.close();
    };
  });

  async function open(touch: boolean): Promise<Page> {
    const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce", hasTouch: touch, isMobile: touch });
    const project = validateSociety(registryDocument("society/scene-covid-couple"));
    await openWithWorkspace(page, `${site.origin}canvas/?project=${project.id}#world`, { ...emptyWorkspace(), active: project.id, societies: [project] });
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
    await page.getByRole("button", { name: "Show session activity" }).first().click();
    await page.locator(".live-dock[data-open] > .live-panel").waitFor();
    // The Simulation tab is the longest of the project's sheet.
    await page.locator("[data-action='project-settings']:not([data-project-nav])").first().dispatchEvent("click");
    await page.locator('#inspector[data-v33-sheet="society"]').waitFor();
    await page.locator("#inspector button[data-action='tab'][data-id='simulation']").first().dispatchEvent("click");
    return page;
  }

  /** What lies over the controls of the panel and over the sheet's Close, each scrolled into view first. */
  const covered = (page: Page) => page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(".live-dock[data-open] > .live-panel :is(button, [role=tab], input), #inspector [aria-label='Close inspector']")) {
      el.scrollIntoView({ block: "nearest" });
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      const own = el.closest("#inspector, .live-dock"), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!top || !own?.contains(top)) out.push(`${el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 20)} under ${(top as HTMLElement | null)?.className || top?.tagName}`);
    }
    const sheet = document.querySelector("#inspector")!.getBoundingClientRect(), panel = document.querySelector(".live-dock[data-open] > .live-panel")!.getBoundingClientRect();
    if (sheet.height < 120 || panel.height < 120) out.push(`too little left: sheet ${Math.round(sheet.height)}, panel ${Math.round(panel.height)}`);
    return out;
  });

  async function check(page: Page, sizes: readonly (readonly [number, number])[], use: (page: Page, size: string) => Promise<void>): Promise<void> {
    const faults: Record<string, string[]> = {};
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await settle(page);
      const found = await covered(page);
      if (found.length) faults[width + "x" + height] = found;
      else await use(page, width + "x" + height);
    }
    assert.deepEqual(faults, {});
  }

  test("every control of both is free at each desktop width, and a click changes the panel's tab", { timeout: 240_000 }, async () => {
    const page = await open(false);
    await check(page, [...TOUCH, ...WIDE], async (at, size) => {
      for (const name of ["Weather", "People"]) {
        const tab = at.locator(".live-panel").getByRole("tab", { name }).first();
        await tab.click({ timeout: 5_000 });
        assert.equal(await tab.getAttribute("aria-selected"), "true", `${name} at ${size}`);
      }
    });
    await page.close();
  });

  test("a finger reaches the panel beside the sheet on small tablets", { timeout: 240_000 }, async () => {
    const page = await open(true);
    await check(page, TOUCH, async (at, size) => {
      for (const name of ["Weather", "People"]) {
        const tab = at.locator(".live-panel").getByRole("tab", { name }).first();
        await tab.tap({ timeout: 5_000 });
        assert.equal(await tab.getAttribute("aria-selected"), "true", `${name} at ${size}`);
      }
    });
    await page.close();
  });
});
