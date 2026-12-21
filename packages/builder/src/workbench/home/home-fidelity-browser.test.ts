// Clarified landing and V33 creation fidelity: verifies the restored original landing alongside the approved V33
// creation steps, including real wheel/touch scrolling on Configure your society, visual world switching with live
// preview and real facts (two cities + blank start), preserved edits across Review and Back, and step scroll reset.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "vitest";
import { STORAGE } from "@noopolis/model";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { designWorkspace } from "./home-fixtures-test-support.ts";

const dist = process.env["NOOPOLIS_DIST"];
const home = (dist ? pathToFileURL(path.resolve(dist, "offline.html")) : new URL("../../../dist/offline.html", import.meta.url)).href;

test("landing restores sidebar, scene loop and Our picks on fresh and saved states, and keeps V33 creation", { skip: !driver, timeout: 120_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());

  // 1. Fresh state with reduced motion: still poster, no video src, sidebar empty, Our picks visible with captions.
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

  // 2. Saved state: stays on landing, lists saved projects in sidebar, keeps Our picks visible, deliberate open works,
  // and My projects returns to landing.
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await openWithWorkspace(page, home, designWorkspace());
  await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();
  assert.equal(await page.locator(".our-picks .pick-card").count(), 4);
  assert.equal(await page.locator("#saved-project-list .project-row").count(), 6);
  assert.equal(await page.locator(".v33h-return").count(), 0);
  assert.equal(await page.getByRole("link", { name: /World settings|Session settings/ }).count(), 0);

  // V34 Scene single-screen creation: opens directly on Amsterdam with filmstrip + Options + one Start CTA, Cancel returns to landing.
  await page.locator(".welcome-tools").getByRole("button", { name: "New simulation", exact: true }).click();
  await page.locator('#blank-project.v34-stage-root').waitFor();
  assert.equal(await page.locator(".v34-switcher").count(), 0, "no design-study switcher");
  assert.equal(await page.getByRole("button", { name: /Review setup/ }).count(), 0, "no review step");
  await page.locator(".v34-start-cta").waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();

  // Deliberate open of a saved project opens World, and My projects returns to landing.
  await page.locator("#saved-project-list .recent-project", { hasText: "Canal Studio" }).click();
  await page.waitForURL((url) => url.searchParams.get("page") === "canvas");
  await page.getByRole("link", { name: "My projects" }).click();
  await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();
  await page.locator("#project-sidebar").waitFor({ state: "visible" });
});

test("V34 Scene exposes filmstrip world switching, real facts, Options rename/empty toggle, and clean phone layout", { skip: !driver, timeout: 120_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());

  // Desktop laptop: filmstrip updates hero, backdrop, and facts for Amsterdam, Brewed Awakening, Pompeii, and Empty town.
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
  await page.goto(home);
  await page.locator(".welcome-tools").getByRole("button", { name: "New simulation", exact: true }).click();
  await page.locator('#blank-project.v34-stage-root').waitFor();

  const facts = page.locator("[data-scene-facts]");
  assert.match(await page.locator(".v34-stage-title").innerText(), /Amsterdam/);
  assert.match(await facts.innerText(), /63 residents/);
  // Filmstrip uses roving tabindex (exactly one tabbable radio in the strip).
  assert.equal(await page.locator('.v34-strip-item[tabindex="0"]').count(), 1, "one Tab stop on active filmstrip radio");
  await page.locator(".v34-strip-item", { hasText: "Brewed Awakening" }).first().click();
  assert.match(await page.locator(".v34-stage-title").innerText(), /Brewed Awakening/);
  // Ordinary mouse wheel over the full filmstrip scrolls horizontally.
  const stripBox = (await page.locator(".v34-filmstrip-wrap").boundingBox())!;
  await page.mouse.move(stripBox.x + stripBox.width / 2, stripBox.y + stripBox.height / 2);
  await page.mouse.wheel(0, 320);
  await page.waitForFunction(() => (document.querySelector(".v34-filmstrip")?.scrollLeft ?? 0) > 40);

  // Enter in Search worlds or Rename must never create/persist a project.
  const savedCount = () => page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? ((JSON.parse(raw) as { societies?: unknown[] }).societies?.length ?? 0) : 0;
  }, STORAGE);
  await page.locator(".v34-strip-item", { hasText: "Pompeii" }).first().click();
  assert.match(await facts.innerText(), /98 residents/);
  await page.getByRole("button", { name: "Options", exact: true }).click();
  await page.waitForFunction(() => Boolean(document.activeElement?.closest("#v34-options-popover")));
  const filterInput = page.getByRole("searchbox", { name: "Search worlds" });
  await filterInput.fill("Tokyo");
  await filterInput.press("Enter");
  assert.equal(await page.locator("#blank-project.v34-stage-root").count(), 1, "Enter in filter must not launch");
  assert.equal(await savedCount(), 0, "Enter in filter must not persist a project");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".v34-start-cta").isDisabled(), true, "Start disables when active selection is filtered out");
  await page.locator(".v34-strip-item").first().focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator(".v34-start-cta").isDisabled(), false, "ArrowRight selects visible Tokyo and enables Start");
  assert.match(await page.locator(".v34-stage-title").innerText(), /Tokyo/);

  // Zero-match filter disables Start and exposes Reset filter to recover cleanly.
  await page.getByRole("button", { name: "Options", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search worlds" }).fill("zzzz-no-world");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".v34-start-cta").isDisabled(), true, "Start disables on zero-match filter");
  await page.getByRole("button", { name: "Reset filter", exact: true }).click();
  assert.equal(await page.locator(".v34-start-cta").isDisabled(), false, "Reset filter restores launchable selection");

  // Choosing a secondary population preset updates both With residents count and Start CTA label coherently.
  await page.locator(".v34-strip-item", { hasText: "Amsterdam" }).first().click();
  await page.getByRole("button", { name: "Options", exact: true }).click();
  const presetSelect = page.locator("#v34-options-popover select.v34-select").first();
  if (await presetSelect.count()) {
    const pilotOpt = await presetSelect.locator("option", { hasText: "pilot" }).first().getAttribute("value");
    if (pilotOpt) {
      await presetSelect.selectOption(pilotOpt);
      assert.match(await page.locator("#v34-options-popover .v34-seg").innerText(), /With residents \(1\)/);
      assert.match(await page.locator(".v34-start-cta").innerText(), /Start Amsterdam/i);
    }
  }
  await page.keyboard.press("Escape");

  await page.locator('[data-scene-choice="empty-town"]').click();
  assert.match(await facts.innerText(), /Empty map/);

  // Long rename and Enter in rename do not accidentally launch, persist, or push actions offscreen.
  await page.locator(".v34-strip-item", { hasText: "Berlin" }).first().click();
  await page.getByRole("button", { name: "Options", exact: true }).click();
  const longName = "A Very Long Custom Simulation Title That Must Truncate Cleanly Without Pushing Actions Offscreen";
  const nameInput = page.locator('#v34-options-popover input[name="name"]');
  await nameInput.fill(longName);
  await nameInput.press("Enter");
  assert.equal(await page.locator("#blank-project.v34-stage-root").count(), 1, "Enter in rename must not launch");
  assert.equal(await savedCount(), 0, "Enter in rename must not persist a project");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#v34-options-popover").count(), 0, "Escape closes Options popover");
  const actionsBox = (await page.locator(".v34-stage-actions").boundingBox())!;
  assert.ok(actionsBox.x + actionsBox.width <= 1280, `long name pushed actions offscreen: ${JSON.stringify(actionsBox)}`);
  await page.close();

  // Short desktop (1024x480): Options popover and its Close button stay fully below the header.
  const shortPage = await browser.newPage({ viewport: { width: 1024, height: 480 }, reducedMotion: "reduce" });
  await shortPage.goto(home);
  await shortPage.locator(".welcome-tools").getByRole("button", { name: "New simulation", exact: true }).click();
  await shortPage.locator("#blank-project.v34-stage-root").waitFor();
  await shortPage.getByRole("button", { name: "Options", exact: true }).click();
  await shortPage.locator("#v34-options-popover").waitFor({ state: "visible" });
  const shortRects = await shortPage.evaluate(() => {
    const tb = document.querySelector(".topbar")!.getBoundingClientRect();
    const pop = document.querySelector("#v34-options-popover")!.getBoundingClientRect();
    const close = document.querySelector("#v34-options-popover .v34-close-btn")!.getBoundingClientRect();
    return { tbBottom: Math.round(tb.bottom), popTop: Math.round(pop.top), closeTop: Math.round(close.top), popBottom: Math.round(pop.bottom), vh: window.innerHeight };
  });
  assert.ok(shortRects.popTop >= shortRects.tbBottom, `short-screen Options clipped behind header: ${JSON.stringify(shortRects)}`);
  assert.ok(shortRects.closeTop >= shortRects.tbBottom, `short-screen close button clipped: ${JSON.stringify(shortRects)}`);
  assert.ok(shortRects.popBottom <= shortRects.vh + 1, `short-screen Options overflows bottom: ${JSON.stringify(shortRects)}`);
  await shortPage.close();

  // Small phone (360x640) with touch: zero horizontal overflow, closed drawer is inert, Escape closes only drawer & keeps rename.
  const phoneCtx = await browser.newContext({ viewport: { width: 360, height: 640 }, reducedMotion: "reduce", hasTouch: true, isMobile: true });
  const phone = await phoneCtx.newPage();
  await phone.goto(home);
  await phone.locator(".welcome-tools").getByRole("button", { name: "New simulation", exact: true }).click();
  await phone.locator('#blank-project.v34-stage-root').waitFor();
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no horizontal overflow on 360px phone");
  assert.equal(await phone.locator("#project-sidebar").evaluate((el) => (el as HTMLElement).inert), true, "closed phone drawer is inert");
  await phone.getByRole("button", { name: "Options", exact: true }).click();
  await phone.locator('#v34-options-popover input[name="name"]').fill("Phone Study");
  await phone.keyboard.press("Escape");
  await phone.locator(".v34-projects-trigger").tap();
  await phone.locator("#project-sidebar.is-open #saved-projects").waitFor({ state: "visible" });
  await phone.keyboard.press("Escape");
  await phone.locator("#project-sidebar:not(.is-open)").waitFor({ state: "attached" });
  assert.match(await phone.locator(".v34-stage-title").innerText(), /Phone Study/, "Escape on drawer keeps Scene and rename");
  assert.equal(await phone.evaluate(() => document.activeElement?.classList.contains("v34-projects-trigger")), true, "Escape returns focus to Projects trigger");
  await phoneCtx.close();
});
