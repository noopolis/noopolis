// End-to-end fidelity checks for Builder landing and the scrolling New simulation page:
// filter tabs with live counts, accordion row selection, keyboard navigation without focus traps, scrolling to the
// last option, inline options (rename, residents, clock/area), deep links, compact covers, and phone reachability.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "vitest";
import { STORAGE } from "@noopolis/model";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import {
  assertCompactCovers, openRowOptions, openWorldRow, waitForNewSimulation, worldRowTrigger,
} from "../../../scripts/new-simulation-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { designWorkspace } from "./home-fixtures-test-support.ts";

const dist = process.env["NOOPOLIS_DIST"];
const home = (dist ? pathToFileURL(path.resolve(dist, "offline.html")) : new URL("../../../dist/offline.html", import.meta.url)).href;

test("landing restores sidebar, scene loop and Our picks on fresh and saved states, and opens scrolling New simulation", { skip: !driver, timeout: 120_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());

  const freshPage = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await freshPage.goto(home);
  await freshPage.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();
  assert.equal(await freshPage.locator(".v33h-hero").count(), 0);
  assert.equal(await freshPage.locator(".v33h-return").count(), 0);
  assert.equal(await freshPage.getByRole("link", { name: /World settings|Session settings/ }).count(), 0);
  await freshPage.locator("#project-sidebar").waitFor({ state: "visible" });
  await freshPage.locator("#saved-project-list").getByText("No saved projects yet.").waitFor();
  const captions = await freshPage.locator(".our-picks .pick-card .preset-desc").allTextContents();
  assert.equal(captions.length, 4);
  assert.ok(captions.every((line) => line.length > 15 && !line.includes("Ready to run")));
  assert.equal(await freshPage.locator(".home-video video").getAttribute("src"), null, "reduced motion keeps the poster");
  await freshPage.close();

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await openWithWorkspace(page, home, designWorkspace());
  await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();
  assert.equal(await page.locator(".our-picks .pick-card").count(), 4);
  assert.equal(await page.locator("#saved-project-list .project-row").count(), 6);
  assert.equal(await page.locator(".v33h-return").count(), 0);

  await page.locator(".welcome-tools").getByRole("button", { name: "New simulation", exact: true }).click();
  const stage = await waitForNewSimulation(page);
  assert.equal(await page.locator(".v34-switcher").count(), 0, "no design-study switcher");
  assert.equal(await page.getByRole("button", { name: /Review setup/ }).count(), 0, "no review step");
  assert.equal(await stage.getByRole("button", { name: /^Start / }).filter({ visible: true }).count(), 1, "one visible Start CTA");
  await assertCompactCovers(page);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();

  await page.locator("#saved-project-list .recent-project", { hasText: "Canal Studio" }).click();
  await page.waitForURL((url) => url.searchParams.get("page") === "canvas");
  await page.getByRole("link", { name: "My projects" }).click();
  await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();
  await page.locator("#project-sidebar").waitFor({ state: "visible" });
});

test("scrolling New simulation verifies filters, counts, keyboard, last option, inline options, deep links and phone", { skip: !driver, timeout: 120_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());

  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
  await page.goto(home);
  await page.locator(".welcome-tools").getByRole("button", { name: "New simulation", exact: true }).click();
  const stage = await waitForNewSimulation(page);

  // Default state: Amsterdam open with #starter-title, compact covers, single visible Start button, and inert collapsed panels.
  const amsterdam = await openWorldRow(page, "Amsterdam");
  assert.equal((await page.locator("#starter-title").textContent())?.trim(), "Amsterdam");
  assert.match((await amsterdam.textContent()) ?? "", /63 residents/);
  await assertCompactCovers(page);
  assert.equal(await stage.getByRole("button", { name: /^Start / }).filter({ visible: true }).count(), 1);
  const collapsedAudit = await stage.evaluate((root) => {
    const closedPanels = [...root.querySelectorAll('[aria-hidden="true"]')];
    let tabbable = 0;
    let activatable = 0;
    for (const panel of closedPanels) {
      const controls = [...panel.querySelectorAll("a[href], button, input, select, textarea")];
      for (const el of controls) {
        const html = el as HTMLElement;
        const style = getComputedStyle(html);
        const inert = html.hasAttribute("inert") || Boolean(html.closest("[inert]"));
        const disabled = (html as HTMLButtonElement).disabled === true;
        if (!inert && !disabled && html.tabIndex >= 0 && style.visibility !== "hidden" && style.display !== "none") tabbable++;
        const rect = html.getBoundingClientRect();
        if (!inert && !disabled && rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.pointerEvents !== "none") activatable++;
      }
    }
    return { tabbable, activatable };
  });
  assert.deepEqual(collapsedAudit, { tabbable: 0, activatable: 0 }, "collapsed panels must not expose tabbable or activatable controls");

  // Filter tabs: keyboard navigation switches tabs and each tab's displayed count matches rendered rows.
  const tabs = stage.getByRole("tablist", { name: "Filter worlds" }).getByRole("tab");
  const tabCount = await tabs.count();
  assert.ok(tabCount >= 3, `expected at least 3 filter tabs, got ${tabCount}`);
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  if ((await tabs.nth(1).getAttribute("aria-selected")) !== "true") await page.keyboard.press("Enter");
  assert.equal(await tabs.nth(1).getAttribute("aria-selected"), "true", "keyboard switches filter tab");
  const secondMatch = ((await tabs.nth(1).textContent()) ?? "").match(/(\d+)/);
  assert.ok(secondMatch, "keyboard-selected filter tab must display its count");
  assert.equal(await stage.getByRole("listitem").count(), Number(secondMatch[1]), "keyboard-selected tab count must match rows");
  for (let i = 0; i < tabCount; i++) {
    const tab = tabs.nth(i);
    await tab.click();
    assert.equal(await tab.getAttribute("aria-selected"), "true");
    const match = ((await tab.textContent()) ?? "").match(/(\d+)/);
    assert.ok(match, `filter tab ${i} must display its count`);
    assert.equal(await stage.getByRole("listitem").count(), Number(match[1]), `tab ${await tab.textContent()} count must match rows`);
  }
  await tabs.first().click();

  // Keyboard navigation: ArrowDown moves and opens next row, Home/End jump to first/last, Escape collapses row without leaving page.
  const triggers = stage.locator("button[aria-expanded][aria-controls]");
  const firstTrigger = triggers.first();
  await firstTrigger.focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await triggers.nth(1).getAttribute("aria-expanded"), "true", "ArrowDown opens second row");
  assert.equal(await firstTrigger.getAttribute("aria-expanded"), "false", "opening second row collapses first");
  await page.keyboard.press("End");
  const lastTrigger = triggers.last();
  assert.equal(await lastTrigger.getAttribute("aria-expanded"), "true", "End opens last row");
  await lastTrigger.scrollIntoViewIfNeeded();
  const lastBox = (await lastTrigger.boundingBox())!;
  assert.ok(lastBox.y >= 0 && lastBox.y + lastBox.height <= 720, "last option must scroll cleanly into viewport");
  await page.keyboard.press("Escape");
  assert.equal(await lastTrigger.getAttribute("aria-expanded"), "false", "Escape collapses open row");
  assert.equal(await stage.count(), 1, "Escape on row must not leave New simulation");
  await page.keyboard.press("Home");

  // Inline Options: rename (Enter must not launch/persist), residents toggle, clock/area, long title layout, presets/folder links.
  const savedCount = () => page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? ((JSON.parse(raw) as { societies?: unknown[] }).societies?.length ?? 0) : 0;
  }, STORAGE);
  const pompeii = await openWorldRow(page, /^Pompeii/);
  assert.match((await pompeii.textContent()) ?? "", /98 residents/);
  await openRowOptions(pompeii);
  const nameInput = pompeii.getByRole("textbox", { name: "Simulation name" });
  const longName = "A Very Long Custom Simulation Title That Must Stay Reachable Without Pushing Actions Offscreen";
  await nameInput.fill(longName);
  await nameInput.press("Enter");
  assert.equal(await stage.count(), 1, "Enter in Simulation name must not launch");
  assert.equal(await savedCount(), 0, "Enter in Simulation name must not persist a project");
  const startBox = (await pompeii.getByRole("button", { name: /^Start / }).boundingBox())!;
  assert.ok(startBox.x + startBox.width <= 1280, `long name pushed Start offscreen: ${JSON.stringify(startBox)}`);

  const residents = pompeii.getByRole("group", { name: "Residents" });
  await residents.getByRole("button", { name: "Empty map", exact: true }).click();
  await residents.getByRole("button", { name: /^With residents \(98\)/ }).click();
  // Clock / start time or area controls when present remain interactive without launching.
  const timeGroup = pompeii.getByRole("group", { name: "Start time" });
  if (await timeGroup.count()) {
    await timeGroup.getByRole("button").nth(1).click();
    assert.equal(await savedCount(), 0);
  }
  const areaSelect = pompeii.getByRole("combobox", { name: /Area|District/i });
  if (await areaSelect.count()) {
    const opts = await areaSelect.locator("option").count();
    assert.ok(opts >= 1);
  }
  await stage.getByRole("button", { name: /^(Browse all presets|Presets)$/ }).first().waitFor({ state: "visible" });
  await stage.getByRole("button", { name: "Open folder", exact: true }).first().waitFor({ state: "visible" });

  // Deep links (?start=organization, ?start=presets, ?start=folder) remain functional.
  const orgUrl = new URL(home);
  orgUrl.searchParams.set("start", "organization");
  await page.goto(orgUrl.href);
  await waitForNewSimulation(page);
  assert.equal(await worldRowTrigger(page, "Starter organization").count(), 1);
  const presetsUrl = new URL(home);
  presetsUrl.searchParams.set("start", "presets");
  await page.goto(presetsUrl.href);
  await page.locator(".starter-presets").waitFor({ state: "visible" });
  const folderUrl = new URL(home);
  folderUrl.searchParams.set("start", "folder");
  await page.goto(folderUrl.href);
  await page.locator("#open-folder-panel").waitFor({ state: "visible" });
  await page.close();

  // Short desktop (1024x480): inline Options and Start stay reachable by natural scrolling, not clipped behind header.
  const shortPage = await browser.newPage({ viewport: { width: 1024, height: 480 }, reducedMotion: "reduce" });
  await shortPage.goto(home);
  await shortPage.locator(".welcome-tools").getByRole("button", { name: "New simulation", exact: true }).click();
  await waitForNewSimulation(shortPage);
  const shortPanel = await openWorldRow(shortPage, "Amsterdam");
  await openRowOptions(shortPanel);
  const shortName = shortPanel.getByRole("textbox", { name: "Simulation name" });
  await shortName.scrollIntoViewIfNeeded();
  const shortRects = await shortPage.evaluate(() => {
    const tb = document.querySelector(".topbar")!.getBoundingClientRect();
    const input = document.querySelector('#blank-project input[type="text"], #blank-project input:not([type])')!.getBoundingClientRect();
    return { tbBottom: Math.round(tb.bottom), inputTop: Math.round(input.top), vh: window.innerHeight };
  });
  assert.ok(shortRects.inputTop >= shortRects.tbBottom - 2, `short-screen option input behind header: ${JSON.stringify(shortRects)}`);
  await shortPage.close();

  // Small phone (360x640) with touch: zero horizontal overflow, inert closed drawer, full standard titles (wrap ok, no ellipsis clip), scroll to last option.
  const phoneCtx = await browser.newContext({ viewport: { width: 360, height: 640 }, reducedMotion: "reduce", hasTouch: true, isMobile: true });
  const phone = await phoneCtx.newPage();
  await phone.goto(home);
  await phone.locator(".welcome-tools").getByRole("button", { name: "New simulation", exact: true }).click();
  const phoneStage = await waitForNewSimulation(phone);
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no horizontal overflow on 360px phone");
  assert.equal(await phone.locator("#project-sidebar").evaluate((el) => (el as HTMLElement).inert), true, "closed phone drawer is inert");
  await assertCompactCovers(phone);
  for (const title of ["Amsterdam", "Brewed Awakening, Berlin"]) {
    const label = worldRowTrigger(phone, title).locator("strong, h2, h3").first();
    const fit = await label.evaluate((el) => ({
      text: el.textContent?.trim() ?? "",
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    assert.ok(fit.scrollWidth <= fit.clientWidth + 1, `phone title truncated horizontally: ${JSON.stringify(fit)}`);
  }
  const phonePanel = await openWorldRow(phone, "Amsterdam", true);
  await openRowOptions(phonePanel, true);
  await phonePanel.getByRole("textbox", { name: "Simulation name" }).fill("Phone Study");
  const phoneLast = phoneStage.locator("button[aria-expanded][aria-controls]").last();
  await phoneLast.scrollIntoViewIfNeeded();
  await phoneLast.tap();
  assert.equal(await phoneLast.getAttribute("aria-expanded"), "true", "phone can scroll to and open last option");
  await phoneCtx.close();
});
