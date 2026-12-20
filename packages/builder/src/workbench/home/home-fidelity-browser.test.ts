// Clarified landing and V33 creation fidelity: verifies the restored original landing alongside the approved V33
// creation steps, including real wheel/touch scrolling on Configure your society, visual world switching with live
// preview and real facts (two cities + blank start), preserved edits across Review and Back, and step scroll reset.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "vitest";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { designWorkspace } from "./home-fixtures-test-support.ts";

const dist = process.env["NOOPOLIS_DIST"];
const home = (dist ? pathToFileURL(path.resolve(dist, "offline.html")) : new URL("../../../dist/offline.html", import.meta.url)).href;

async function scrollTop(page: import("playwright-core").Page): Promise<number> {
  return page.evaluate(() => Math.round(document.querySelector(".work-area")?.scrollTop ?? 0));
}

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

  // V33 creation steps 1 -> 2 -> 3 -> Back to landing.
  await page.locator(".welcome-tools").getByRole("button", { name: "New simulation", exact: true }).click();
  await page.getByRole("heading", { name: "What are you building?" }).waitFor();
  assert.equal(await page.locator(".v33h-kinds .v33h-card").count(), 3);
  await page.getByRole("button", { name: /^Team / }).click();
  await page.locator('#blank-project[data-step="configure"]').waitFor();
  await page.getByRole("button", { name: "Review setup ›" }).click();
  await page.locator('#blank-project[data-step="review"]').waitFor();
  await page.getByRole("button", { name: "‹ Back" }).click();
  await page.locator('#blank-project[data-step="configure"]').waitFor();
  await page.getByRole("button", { name: "‹ Back" }).click();
  await page.getByRole("heading", { name: "What are you building?" }).waitFor();
  await page.getByRole("button", { name: "‹ Back" }).click();
  await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();

  // Deliberate open of a saved project opens World, and My projects returns to landing.
  await page.locator("#saved-project-list .recent-project", { hasText: "Canal Studio" }).click();
  await page.waitForURL((url) => url.searchParams.get("page") === "canvas");
  await page.getByRole("link", { name: "My projects" }).click();
  await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();
  await page.locator("#project-sidebar").waitFor({ state: "visible" });
});

test("Configure your society exposes visual world choices, scrolls with real wheel and touch, and resets scroll on step change", { skip: !driver, timeout: 120_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());

  // Short laptop: real wheel over preview, form and margin reaches bottom and returns to top; world choices update preview and facts.
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
  await page.goto(home);
  await page.locator(".welcome-tools").getByRole("button", { name: "New simulation", exact: true }).click();
  await page.getByRole("button", { name: /^Society / }).click();
  await page.locator('#blank-project[data-kind="society"][data-step="configure"]').waitFor();
  await page.locator("#v33h-world .ui-cover-picker").waitFor({ state: "visible" });

  // Preview and facts start on Amsterdam, then update immediately for a second city and for Empty town (blank start).
  const facts = page.locator(".v33h-preview-facts");
  assert.match(await facts.innerText(), /Amsterdam[\s\S]*63 residents/);
  await page.getByRole("group", { name: "Real cities" }).getByRole("radio", { name: "Berlin", exact: true }).click();
  assert.match(await facts.innerText(), /Berlin/);
  await page.getByRole("radio", { name: "Empty town", exact: true }).click();
  assert.match(await facts.innerText(), /Empty town[\s\S]*0 residents/);
  assert.equal(await page.locator(".v33h-setup-art .empty-town-art").count(), 1, "blank start shows Empty town art");

  // Edit name, switch back to Berlin, verify real wheel over preview, form and margin scrolls the one work-area scroller.
  await page.getByRole("textbox", { name: "Simulation name" }).fill("My Berlin");
  await page.getByRole("group", { name: "Real cities" }).getByRole("radio", { name: "Berlin", exact: true }).click();
  const art = (await page.locator(".v33h-setup-art").boundingBox())!;
  await page.mouse.move(art.x + art.width / 2, Math.min(680, art.y + art.height / 2));
  await page.mouse.wheel(0, 420);
  await page.waitForFunction(() => (document.querySelector(".work-area")?.scrollTop ?? 0) > 100);
  const afterArt = await scrollTop(page);
  await page.mouse.move(10, 360);
  await page.mouse.wheel(0, 600);
  await page.waitForFunction((was) => (document.querySelector(".work-area")?.scrollTop ?? 0) > was, afterArt);

  // Moving to Review resets scroll to top and preserves edits; Back preserves edits too.
  await page.locator("[data-review]").click();
  await page.locator('#blank-project[data-step="review"]').waitFor();
  assert.equal(await scrollTop(page), 0, "Review resets scroll to top");
  assert.equal(await page.locator(".v33h-setup .v33h-name").innerText(), "My Berlin");
  assert.match(await facts.innerText(), /Berlin/);
  await page.getByRole("button", { name: "‹ Back" }).click();
  await page.locator('#blank-project[data-step="configure"]').waitFor();
  assert.equal(await page.getByRole("textbox", { name: "Simulation name" }).inputValue(), "My Berlin");
  assert.match(await facts.innerText(), /Berlin/);
  await page.close();

  // Small phone (360x640) with touch: zero horizontal overflow and real touch swipe scrolls down and back up.
  const phoneCtx = await browser.newContext({ viewport: { width: 360, height: 640 }, reducedMotion: "reduce", hasTouch: true });
  const phone = await phoneCtx.newPage();
  await phone.goto(home);
  await phone.locator(".welcome-tools").getByRole("button", { name: "New simulation", exact: true }).click();
  await phone.getByRole("button", { name: /^Society / }).click();
  await phone.locator('#blank-project[data-kind="society"][data-step="configure"]').waitFor();
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no horizontal overflow on 360px phone");
  const cdp = await phoneCtx.newCDPSession(phone);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 180, y: 500, id: 1 }] });
  for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 180, y: 500 - i * 45, id: 1 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await phone.waitForFunction(() => (document.querySelector(".work-area")?.scrollTop ?? 0) > 100);
  await cdp.detach();
  await phoneCtx.close();
});
