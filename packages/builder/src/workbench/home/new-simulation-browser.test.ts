// End-to-end headless Chrome checks for New simulation cleanup and optional, non-forced onboarding across
// real cities, Empty town, Metropolis, and Robot mind.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "vitest";
import { STORAGE, agentBody, type Society, type Workspace } from "@noopolis/model";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";

const opts = { skip: !driver, timeout: 120000 };
// NOOPOLIS_DIST tests another build folder, as serveDist does.
const dist = process.env["NOOPOLIS_DIST"];
const offlineUrl = (dist ? pathToFileURL(path.resolve(dist, "offline.html")) : new URL("../../../dist/offline.html", import.meta.url)).href;

async function activeSociety(page: import("playwright-core").Page): Promise<Society | undefined> {
  return page.evaluate((key) => {
    const ws = JSON.parse(localStorage.getItem(key) ?? "{}") as Workspace;
    return ws.societies?.find((s) => s.id === ws.active);
  }, STORAGE);
}

// Home, New simulation, a kind, then the world button that opens where it starts.
async function openNewSim(page: import("playwright-core").Page, kind = "Society"): Promise<void> {
  await page.goto(offlineUrl);
  await page.getByRole("button", { name: "New simulation", exact: true }).first().click();
  await page.getByRole("button", { name: new RegExp("^" + kind + " ") }).click();
  await page.locator('#blank-project[data-step="configure"]').waitFor();
  await page.locator('[aria-controls="v33h-world"]').click();
  await page.locator("#v33h-world .ui-cover-picker").waitFor();
}

// Review setup, then the review's create button.
async function create(page: import("playwright-core").Page): Promise<void> {
  await page.getByRole("button", { name: "Review setup ›" }).click();
  await page.locator('#blank-project[data-step="review"] .v33h-primary').click();
}

test("New simulation removes Hierarchy, World Summit, and Office building and still creates an empty organization", opts, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: "reduce", offline: true });
  await openNewSim(page);

  for (const removed of ["Hierarchy", "World Summit", "Office building"]) {
    assert.equal(await page.getByRole("radio", { name: removed, exact: true }).count(), 0, removed + " must be absent");
  }
  for (const kept of ["Empty town", "Metropolis", "Robot mind"]) {
    assert.equal(await page.getByRole("radio", { name: kept, exact: true }).count(), 1, kept + " must remain");
  }

  // Amsterdam under Real cities defaults to its standard preseeded population.
  await page.getByRole("group", { name: "Real cities" }).getByRole("radio", { name: "Amsterdam", exact: true }).click();
  const checkedStart = page.locator('.new-simulation-start [role="radio"][aria-checked="true"]');
  assert.match((await checkedStart.textContent()) ?? "", /Amsterdam · \d+ people/);

  // The Organization toggle still creates an empty organization standing in its office.
  await page.getByRole("group", { name: "What you are building" }).getByRole("button", { name: "Organization", exact: true }).click();
  await page.locator('#blank-project[data-kind="organization"]').waitFor();
  await page.locator('[aria-controls="v33h-world"]').click();
  await page.getByRole("radio", { name: "Empty organization", exact: true }).click();
  await create(page);
  await page.waitForURL(/[?&]project=/);
  await page.locator(".map-panel").first().waitFor();
  const org = await activeSociety(page);
  assert.equal(org?.projectType, "organization");
  assert.ok((org?.people.length ?? 0) >= 3);
});

test("a real city starts preseeded with mechanical residents, no forced gate, and optional Tour / Explore / Help card", opts, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: "reduce", offline: true });
  await openNewSim(page);

  await page.getByRole("group", { name: "Real cities" }).getByRole("radio", { name: "Amsterdam NDSM Wharf", exact: true }).click();
  await create(page);
  await page.waitForURL(/[?&]project=/);

  const card = page.locator(".city-story-card");
  await card.waitFor({ state: "visible", timeout: 45000 });
  assert.equal(await page.getByRole("button", { name: "Place your first group" }).count(), 0, "no forced setup gate");
  assert.equal(await card.getByRole("button", { name: "Take a tour" }).count(), 1);
  assert.equal(await card.getByRole("button", { name: "Explore by myself" }).count(), 1);
  const help = card.getByRole("button", { name: "Help me add an agent or org" });
  assert.equal(await help.count(), 1);

  const society = await activeSociety(page);
  assert.ok(society && society.people.length > 0, "real city starts preseeded");
  assert.ok(society.people.every((person) => agentBody(society, person) === "mechanical"), "all default residents are mechanical");

  await help.click();
  await card.waitFor({ state: "hidden" });
  await page.getByRole("complementary", { name: "Component palette" }).waitFor({ state: "visible" });
});

test("Empty town offers setup help only with no tour, and Metropolis offers tour, explore, and help", opts, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: "reduce", offline: true });

  // Empty town: no tour, only optional setup help + Explore by yourself.
  await openNewSim(page);
  await page.getByRole("radio", { name: "Empty town", exact: true }).click();
  await create(page);
  await page.waitForURL(/[?&]project=/);
  const emptyCard = page.locator('[data-start-offer="empty-town"]');
  await emptyCard.waitFor({ state: "visible" });
  assert.equal(await page.getByRole("button", { name: "Place your first group" }).count(), 0);
  assert.equal(await emptyCard.getByRole("button", { name: /tour/i }).count(), 0, "Empty town must not offer a tour");
  assert.equal(await page.locator("[data-city-tour-button]").count(), 0);
  assert.equal(await emptyCard.getByRole("button", { name: "Help me set it up" }).count(), 1);
  await emptyCard.getByRole("button", { name: "Explore by yourself" }).click();
  await emptyCard.waitFor({ state: "hidden" });

  // Metropolis: preseeded mechanical residents + optional Tour / Explore / Help card.
  await openNewSim(page);
  await page.getByRole("radio", { name: "Metropolis", exact: true }).click();
  await create(page);
  await page.waitForURL(/[?&]project=/);
  const metroCard = page.locator(".city-story-card");
  await metroCard.waitFor({ state: "visible", timeout: 45000 });
  assert.equal(await page.getByRole("button", { name: "Place your first group" }).count(), 0);
  const metro = await activeSociety(page);
  assert.ok(metro && metro.people.length > 0 && metro.people.every((p) => agentBody(metro, p) === "mechanical"));
  assert.equal(await metroCard.getByRole("button", { name: "Explore by myself" }).count(), 1);
  assert.equal(await metroCard.getByRole("button", { name: "Help me add an agent or org" }).count(), 1);
  await metroCard.getByRole("button", { name: "Take a tour" }).click();
  await page.locator('.orbit-pane[data-tour="playing"]').waitFor();
});

test("Robot mind runs 100% LLM agents, offers tour and setup help, and prompts to configure Providers with a direct action", opts, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: "reduce", offline: true });
  await openNewSim(page);

  await page.getByRole("radio", { name: "Robot mind", exact: true }).click();
  await create(page);
  await page.waitForURL(/[?&]project=/);

  const card = page.locator('[data-start-offer="robot-mind"]');
  await card.waitFor({ state: "visible" });
  const society = await activeSociety(page);
  assert.ok(society && society.people.length > 0, "Robot mind starts with Unit 7");
  assert.ok(society.people.every((person) => agentBody(society, person) === "llm"), "Robot mind agents are 100% LLM");

  assert.equal(await card.getByRole("button", { name: "Take a tour" }).count(), 1);
  assert.equal(await card.getByRole("button", { name: "Setup help" }).count(), 1);
  assert.equal(await card.getByRole("button", { name: "Explore by yourself" }).count(), 1);

  const prompt = card.locator('[data-providers-prompt="true"]');
  await prompt.waitFor({ state: "visible" });
  const text = (await prompt.textContent()) ?? "";
  assert.match(text, /Providers/i);
  assert.match(text, /local browser model/i);

  await prompt.getByRole("button", { name: "Open Providers" }).click();
  await page.locator('#dialog[open] [data-settings-tab="providers"]').waitFor({ state: "visible" });
  await page.locator('#dialog[open] .providers-panel[data-source="browser"]').waitFor({ state: "visible" });
  // V33: the docked Settings sheet opens straight on Local / Browser models.
  await page.locator("#dialog[open] .app-settings-form.v33-settings").waitFor();
  await page.locator("#dialog[open]").getByRole("tab", { name: "Local / Browser", exact: true, selected: true }).waitFor();
  await page.locator('#dialog[open]').getByRole("button", { name: "Done" }).click();
  await card.getByRole("button", { name: "Take a tour" }).click();
  await card.waitFor({ state: "hidden" });
  await page.locator('.city-pane[data-cutaway]:not([data-cutaway=""])').waitFor();
});
