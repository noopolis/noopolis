// The map header's view tabs (World, Team graph, Split) and the tools beside them stay whole, apart and pressable by
// touch on phones and tablets: with a short or a long project name, in every view, with the Linked simulations sheet
// open or closed where the world shows. A 390 pixel phone keeps the board's positions.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../scripts/workspace-driver.ts";

const LAYOUTS = [[320, 568], [390, 844], [834, 1194]] as const;
const LONG = "Covid 2020 couple, Almagro: the first lockdown week over Avenida Rivadavia";
const VIEWS = ["World", "Team graph", "Split"] as const;
// The 390 pixel board: left and right of each view tab.
const BOARD_390 = [[199.1, 251.7], [251.7, 332.2], [332.2, 378]];

interface Box { name: string; left: number; right: number; top: number; bottom: number; text: [number, number] | null; hit: boolean }

// Every header control shown: its box, the box of its visible words, and whether a tap at its middle reaches it.
// Phones carry the tools in the header's second row; wider screens float them over the world.
const header = (page: Page): Promise<Box[]> => page.evaluate(() => {
  const selectors = [".v33-back", ".v33-project-trigger", ".v33-export-btn", ".v33-settings-btn", ".v33-topbar .header-picker button",
    ...innerWidth <= 600 ? [".v33-tool-btn"] : []];
  return selectors.flatMap((selector) => [...document.querySelectorAll<HTMLElement>(selector)]).filter((el) => el.offsetWidth > 0).map((el) => {
    const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const words = [...el.childNodes].flatMap((node) => node.nodeType === Node.TEXT_NODE ? [node]
      : node instanceof HTMLElement && node.offsetWidth > 0 && !node.matches("svg, .icon") ? [node] : []);
    let text: [number, number] | null = null;
    // A text node's own extent; an element's box, which a shortened name clips.
    for (const node of words) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const t = node instanceof HTMLElement ? node.getBoundingClientRect() : range.getBoundingClientRect();
      if (t.width) text = text ? [Math.min(text[0], t.left), Math.max(text[1], t.right)] : [t.left, t.right];
    }
    return { name: el.getAttribute("aria-label") ?? el.textContent!.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, text,
      hit: el === top || el.contains(top) };
  });
});

describe.skipIf(!driver)("Map header view tabs", () => {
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

  for (const [width, height] of LAYOUTS) {
    test(`${width}px: view tabs and tools stay whole, apart and tappable in every view, sheet open or closed`, { timeout: 300_000 }, async () => {
      const amsterdam = validateSociety(registryDocument("society/amsterdam")), berlin = validateSociety(registryDocument("society/berlin"));
      for (const name of [amsterdam.name, LONG]) {
        const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
        try {
          const society = { ...amsterdam, name }, grant = { [berlin.id]: [society.id] };
          const links = { links: [{ id: "wtabs1", source: society.id, target: berlin.id, carries: "weather", every: 60, state: "active" }], accepts: grant, allows: grant, received: {} };
          await page.addInitScript((value) => { if (!sessionStorage.getItem("linked")) { localStorage.setItem("noopolis.world-links.v1", value); sessionStorage.setItem("linked", "1"); } }, JSON.stringify(links));
          await openWithWorkspace(page, `${site.origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society, berlin] });
          await page.locator('.orbit-pane[data-world-layer="meshes"]').waitFor({ timeout: 120_000 });
          await page.evaluate(() => document.fonts.ready);
          for (const view of VIEWS) {
            const tab = page.getByRole("group", { name: "Workspace view" }).getByRole("button", { name: view, exact: true });
            const box = (await tab.boundingBox())!;
            await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
            await page.waitForFunction((label) => [...document.querySelectorAll(".v33-topbar .header-picker button")]
              .some((el) => el.getAttribute("aria-pressed") === "true" && (el.getAttribute("aria-label") ?? el.textContent!.trim()) === label), view, { timeout: 15_000 });
            // The sheet lives over the world, so Team graph, which hides the world, shows it closed only.
            const world = await page.locator('[data-pane="world"] .orbit-pane').isVisible();
            for (const sheet of world ? ["closed", "open"] as const : ["closed"] as const) {
              if (sheet === "open") {
                await page.evaluate(() => window.dispatchEvent(new Event("noopolis:open-links")));
                await page.getByRole("region", { name: "Linked simulations" }).waitFor();
              }
              const at = `${width}px ${view}, sheet ${sheet}, "${name.slice(0, 12)}"`;
              const boxes = await header(page);
              assert.ok(boxes.filter((b) => VIEWS.includes(b.name as typeof VIEWS[number])).length === 3, `${at}: three view tabs`);
              for (const b of boxes) {
                assert.ok(b.left >= 0 && b.right <= width && b.top >= 0, `${at}: ${b.name} on screen`);
                assert.ok(b.hit, `${at}: a tap on ${b.name} reaches it`);
                assert.ok(b.right - b.left >= 44 - 0.5 && b.bottom - b.top >= 44 - 0.5, `${at}: ${b.name} is a 44px target`);
                if (b.text) assert.ok(b.text[0] >= b.left - 0.5 && b.text[1] <= b.right + 0.5, `${at}: ${b.name} words ${b.text} inside ${b.left}-${b.right}`);
              }
              for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
                const apart = a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
                assert.ok(apart, `${at}: ${a.name} overlaps ${b.name}`);
              }
              if (width === 390) {
                const tabs = boxes.filter((b) => VIEWS.includes(b.name as typeof VIEWS[number])).map((b) => [b.left, b.right]);
                for (const [i, [l, r]] of tabs.entries()) assert.ok(Math.abs(l! - BOARD_390[i]![0]!) < 1 && Math.abs(r! - BOARD_390[i]![1]!) < 1, `${at}: tab ${i} at ${l}-${r}`);
              }
              if (sheet === "open") {
                await page.getByRole("button", { name: "Close Linked simulations" }).click();
                await page.getByRole("region", { name: "Linked simulations" }).waitFor({ state: "hidden" });
              }
            }
          }
        } finally {
          await page.close();
        }
      }
    });
  }
});
