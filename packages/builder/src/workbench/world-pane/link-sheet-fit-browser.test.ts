// The Linked simulations sheet fits each phone and tablet with the Building bar up (Design-Board v33 buildbridge): no
// part of it runs past the screen or past the sheet, the bar and the "Paused while building" lock stay, and Back,
// tapped on touch screens, returns to Add a system with build mode kept. Every button of every view takes a real tap.
// In Split on tablets the sheet opens under Find, Build and Measure, which stay in reach with the header and the pins.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { openBuild, settle } from "./v33-browser-test-support.ts";

const LAYOUTS = [
  { name: "phone 320", width: 320, height: 640, touch: true },
  { name: "phone 390", width: 390, height: 844, touch: true },
  { name: "tablet portrait", width: 834, height: 1194, touch: true },
  { name: "tablet landscape", width: 1194, height: 834, touch: true },
] as const;

/** What sticks out: the sheet past the screen, and anything inside past the sheet's own box. */
async function overflow(page: Page): Promise<{ sheet: string[]; inside: string[]; scroll: boolean }> {
  await settle(page);
  return page.locator(".v33-link-sheet").evaluate((sheet) => {
    const box = sheet.getBoundingClientRect(), width = document.documentElement.clientWidth;
    const name = (el: Element): string => el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : "")
      + (el.textContent ? ` "${el.textContent.trim().slice(0, 24)}"` : "");
    const inside = [...sheet.querySelectorAll("*")].filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && (rect.right > box.right + 0.5 || rect.left < box.left - 0.5);
    }).map(name);
    return { sheet: box.left < 0 || box.right > width + 0.5 ? [`${Math.round(box.left)}..${Math.round(box.right)} of ${width}`] : [], inside,
      scroll: [...sheet.querySelectorAll<HTMLElement>(".v33-sys-body")].some((body) => body.scrollWidth > body.clientWidth + 1) };
  });
}

const building = (page: Page): Promise<{ bar: boolean; lock: boolean }> => page.evaluate(() => ({
  bar: !!document.querySelector(".v33-building-bar"), lock: !!document.querySelector(".live-dock[data-building] .v33-build-lock"),
}));

/** Whether a tap at the middle of each element named reaches it, by name. */
const reached = (page: Page, selector: string): Promise<Record<string, boolean>> => page.evaluate((query) => Object.fromEntries(
  [...document.querySelectorAll<HTMLElement>(query)].filter((el) => el.offsetWidth > 0).map((el) => {
    const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return [el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "", !!top && el.contains(top)];
  })), selector);
const all = (names: readonly string[]): Record<string, boolean> => Object.fromEntries(names.map((name) => [name, true]));

describe.skipIf(!driver)("Linked simulations sheet on phones and tablets", () => {
  let browser: Browser;
  let site: StaticSite;
  const amsterdam = validateSociety(registryDocument("society/amsterdam")), berlin = validateSociety(registryDocument("society/berlin"));
  const review = { ...berlin, id: "review-world", name: "Review world" };

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  for (const layout of LAYOUTS) {
    test(`${layout.name}: the sheet fits with the Building bar, and Back keeps build mode`, { timeout: 300_000 }, async () => {
      const page = await browser.newPage({ viewport: { width: layout.width, height: layout.height }, deviceScaleFactor: 1, reducedMotion: "reduce", hasTouch: layout.touch });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam, berlin] });
        await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
        await openBuild(page);
        await page.locator('.v33-tool-dock-build [data-build-category="systems"]').tap();
        await page.getByRole("region", { name: "Add a system" }).locator('[data-sys-card="linked"]:enabled').tap();
        const sheet = page.getByRole("region", { name: "Linked simulations" });
        await sheet.locator('[data-link-update="sample"]').waitFor({ timeout: 120_000 });
        assert.deepEqual(await building(page), { bar: true, lock: true }, "the Building bar and its lock stay");
        // Each view fits and each of its buttons is on the screen and takes a real tap: setup, waiting, paused, then
        // Berlin's request and receiving, and Back to Add a system.
        const fits = async (view: string, buttons: readonly string[]): Promise<void> => {
          await page.locator(`[data-link-sheet="${view}"]`).waitFor();
          assert.deepEqual(await overflow(page), { sheet: [], inside: [], scroll: false }, view + " fits");
          for (const name of buttons) {
            const box = await sheet.getByRole("button", { name, exact: true }).boundingBox();
            assert.ok(box && box.x >= 0 && box.x + box.width <= layout.width + 0.5 && box.y >= 0 && box.y + box.height <= layout.height + 0.5, `${view} ${name} ${JSON.stringify(box)}`);
          }
        };
        await fits("setup", ["Activate link"]);
        await sheet.getByRole("button", { name: "Activate link" }).tap();
        await fits("waiting", ["Pause link", "Disconnect"]);
        await sheet.getByRole("button", { name: "Pause link" }).tap();
        await fits("paused", ["Resume link", "Disconnect"]);
        await sheet.getByRole("button", { name: "Resume link" }).tap();
        await page.locator('[data-link-sheet="waiting"]').waitFor();
        await sheet.getByRole("button", { name: "Back to Add a system" }).tap();
        await page.getByRole("region", { name: "Add a system" }).waitFor();
        assert.deepEqual(await building(page), { bar: true, lock: true }, "Back keeps build mode");

        await page.goto(`${site.origin}canvas/?project=${berlin.id}#world`);
        await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
        await openBuild(page);
        await page.locator('.v33-tool-dock-build [data-build-category="systems"]').tap();
        await page.getByRole("region", { name: "Add a system" }).locator('[data-sys-card="linked"]:enabled').tap();
        await fits("request", ["Accept weather", "Decline"]);
        assert.deepEqual(await building(page), { bar: true, lock: true }, "Berlin's sheet keeps build mode");
        await sheet.getByRole("button", { name: "Accept weather" }).tap();
        await fits("receiving", ["Stop receiving", "Disconnect"]);
        await sheet.getByRole("button", { name: "Stop receiving" }).tap();
        await fits("request", ["Accept weather", "Decline"]);
        await sheet.getByRole("button", { name: "Decline" }).tap();
        await page.locator('[data-link-sheet="setup"]').waitFor();
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    });
  }

  for (const layout of LAYOUTS.filter(({ width }) => width > 700)) {
    test(`${layout.name} Split: the sheet leaves Find, Build, Measure, the header and the pins in reach, and build mode`, { timeout: 300_000 }, async () => {
      const page = await browser.newPage({ viewport: { width: layout.width, height: layout.height }, deviceScaleFactor: 1, reducedMotion: "reduce", hasTouch: true, isMobile: true });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam, berlin, review] });
        await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
        await page.getByRole("group", { name: "Workspace view" }).getByRole("button", { name: "Split", exact: true }).tap();
        await page.locator('.editor-deck[data-view="split"]').waitFor();
        await page.locator(".city-building.pinned").first().waitFor();
        const pins = await page.locator(".city-building.pinned").count();
        const sheet = page.getByRole("region", { name: "Linked simulations" });
        const open = async (): Promise<void> => {
          await page.evaluate(() => window.dispatchEvent(new Event("noopolis:open-links")));
          await sheet.locator('[data-link-update="sample"]').waitFor({ timeout: 120_000 });
          await settle(page);
        };
        await open();
        assert.deepEqual(await overflow(page), { sheet: [], inside: [], scroll: false }, "the sheet fits its pane");
        assert.deepEqual(await reached(page, ".v33-tool-btn"), all(["Find", "Build", "Measure"]), "the tools are not under the sheet");
        assert.deepEqual(await reached(page, ".v33-topbar .header-picker button"), all(["World", "Team graph", "Split"]), "the header is not under it");
        const controls = await reached(page, ".v33-link-sheet button");
        assert.ok("Activate link" in controls && "Back to Add a system" in controls, Object.keys(controls).join());
        assert.deepEqual(Object.keys(controls).filter((name) => !controls[name]), [], "its own controls");
        assert.equal(await page.locator(".city-building.pinned").count(), pins, "the pins stay");
        // A tool opened from the row takes the sheet's place, and the sheet comes back when it closes, with its draft,
        // its destination and focus on the control it left: by touch (two taps) and by keyboard (Enter, then Escape).
        const target = sheet.getByRole("combobox", { name: "Send to" }), speed = sheet.getByRole("button", { name: "15 min", exact: true });
        await target.selectOption(review.id);
        const focused = (): Promise<string> => page.evaluate(() => {
          const at = document.activeElement;
          return at instanceof HTMLElement && at !== document.body ? (at.getAttribute("aria-label") ?? at.textContent?.trim() ?? at.tagName) : "";
        });
        const back = async (how: string): Promise<void> => {
          await sheet.waitFor({ state: "visible" });
          assert.deepEqual([await target.inputValue(), await speed.getAttribute("aria-pressed"), await focused()], [review.id, "true", "15 min"], how);
        };
        for (const [tool, region] of [["find", "Find people and places"], ["measure", "Measure and activity"]] as const) {
          const button = page.locator(`.v33-tool-btn[data-v33-tool="${tool}"]`);
          await speed.tap();
          await button.tap();
          await page.getByRole("region", { name: region }).waitFor();
          await sheet.waitFor({ state: "hidden" });
          await button.tap();
          await page.getByRole("region", { name: region }).waitFor({ state: "detached" });
          await back(`${tool} by touch`);
          await button.focus();
          await page.keyboard.press("Enter");
          await page.getByRole("region", { name: region }).waitFor();
          await page.keyboard.press("Escape");
          await page.getByRole("region", { name: region }).waitFor({ state: "detached" });
          await back(`${tool} by keyboard`);
        }
        // Focus moved to another control while a tool was open stays there, whether Escape or its close button shuts it.
        const split = page.getByRole("group", { name: "Workspace view" }).getByRole("button", { name: "Split", exact: true });
        for (const [tool, region] of [["find", "Find people and places"], ["measure", "Measure and activity"]] as const) {
          await speed.tap();
          await page.locator(`.v33-tool-btn[data-v33-tool="${tool}"]`).tap();
          await page.getByRole("region", { name: region }).waitFor();
          for (let i = 0; i < 120 && (await focused()) !== "Split"; i++) await page.keyboard.press("Shift+Tab");
          assert.equal(await focused(), "Split", "the keyboard reaches Split");
          await page.keyboard.press("Escape");
          await page.getByRole("region", { name: region }).waitFor({ state: "detached" });
          await sheet.waitFor({ state: "visible" });
          assert.equal(await focused(), "Split", `${tool}: Escape keeps focus moved to another control`);
        }
        await page.locator('.v33-tool-btn[data-v33-tool="find"]').tap();
        await split.focus();
        await page.getByRole("button", { name: "Close Find" }).dispatchEvent("click");
        await sheet.waitFor({ state: "visible" });
        assert.equal(await focused(), "Split", "another control keeps focus");
        // When the control it left is gone (another tab activated the link meanwhile), focus goes to the sheet's first one.
        const activate = sheet.getByRole("button", { name: "Activate link" });
        await activate.focus();
        await page.locator('.v33-tool-btn[data-v33-tool="find"]').focus();
        await page.keyboard.press("Enter");
        await page.getByRole("region", { name: "Find people and places" }).waitFor();
        await page.evaluate(([source, to]) => {
          const key = "noopolis.world-links.v1", saved = JSON.parse(localStorage.getItem(key) ?? "{}") as { links?: unknown[] };
          localStorage.setItem(key, JSON.stringify({ ...saved, links: [{ id: "wfocus1", source, target: to, carries: "weather", every: 15, state: "active" }] }));
          window.dispatchEvent(new StorageEvent("storage", { key }));
        }, [amsterdam.id, review.id]);
        await page.keyboard.press("Escape");
        await page.locator('[data-link-sheet="waiting"]').waitFor();
        assert.equal(await page.evaluate(() => {
          const at = document.activeElement;
          return at instanceof HTMLElement && !!at.closest(".v33-link-sheet .v33-sys-body") && at.checkVisibility();
        }), true, "the fallback is a visible control of the sheet");
        await sheet.getByRole("button", { name: "Disconnect" }).tap();
        await page.locator('[data-link-sheet="setup"]').waitFor();
        // From Build, the sheet keeps the Building bar and its lock in reach; its buttons take real taps and Back keeps build mode.
        await page.locator('.v33-tool-btn[data-v33-tool="build"]').tap();
        await page.getByRole("region", { name: "Build tools" }).waitFor();
        await sheet.waitFor({ state: "hidden" });
        await page.locator('.v33-tool-dock-build [data-build-category="systems"]').tap();
        await page.getByRole("region", { name: "Add a system" }).locator('[data-sys-card="linked"]:enabled').tap();
        await sheet.locator('[data-link-update="sample"]').waitFor({ timeout: 120_000 });
        await settle(page);
        assert.deepEqual(await building(page), { bar: true, lock: true }, "the Building bar and its lock stay");
        // The bar may wrap in a narrow pane; none of its buttons is under the sheet, and Done takes taps.
        assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".v33-building-bar button")].filter((el) => {
          const r = el.getBoundingClientRect();
          return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".v33-link-sheet");
        }).map((el) => el.textContent?.trim())), [], "the Building bar is not under the sheet");
        assert.deepEqual(await reached(page, ".v33-build-done"), { Done: true });
        await sheet.getByRole("button", { name: "Activate link" }).tap();
        await page.locator('[data-link-sheet="waiting"]').waitFor();
        await sheet.getByRole("button", { name: "Disconnect" }).tap();
        await page.locator('[data-link-sheet="setup"]').waitFor();
        await sheet.getByRole("button", { name: "Back to Add a system" }).tap();
        await page.getByRole("region", { name: "Add a system" }).waitFor();
        assert.deepEqual(await building(page), { bar: true, lock: true }, "Back keeps build mode");
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    });
  }
});
