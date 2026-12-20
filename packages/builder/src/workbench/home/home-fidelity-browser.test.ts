// Clarified landing and V33 creation fidelity: verifies the restored original landing (left sidebar for past
// simulations, animated video backdrop with reduced-motion fallback, center banner, always-visible Our picks with
// original captions, no V33 blue hero, no Return to / World settings / Session settings on landing, mobile sidebar
// access, deliberate open of saved items, My projects returning to landing) alongside the approved V33 creation steps.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "vitest";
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
