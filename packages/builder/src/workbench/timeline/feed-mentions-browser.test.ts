// Clicking structured agent and place mentions in the live chronological feed, the agent cognitive
// stream and the law history (both live and replay) reuses the world's follow and place navigation.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { gridSociety } from "../../simulation/cities/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { installPacedClock, painted, playToTick } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { pressShiftWorld } from "../../simulation/catalog/press-shift-test-support.ts";

const options = { skip: !driver, timeout: 90000 };
const axeSource = readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

interface AxeResult { violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] }
interface AxeGlobal { run(context: string, options: object): Promise<AxeResult> }

async function axeViolations(page: Page, selector: string): Promise<{ id: string; impact: string; nodes: string[] }[]> {
  await page.evaluate(() => document.fonts.ready);
  await page.addScriptTag({ content: await axeSource });
  return page.evaluate(async (scope) => {
    const axe = (window as Window & { axe?: AxeGlobal }).axe;
    if (!axe) throw Error("axe-core did not load");
    const result = await axe.run(scope, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return result.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ id: v.id, impact: v.impact ?? "", nodes: v.nodes.map((n) => n.target.join(" ")) }));
  }, selector);
}

async function openWorld(t: TestContext, project: Society): Promise<Page> {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({
    viewport: { width: 1360, height: 860 },
    reducedMotion: "reduce",
    offline: true,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.onTestFinished(() => assert.deepEqual(errors, []));
  await installPacedClock(page);
  const url = new URL("../../../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"]').waitFor();
  await page.locator('.live-dock[data-live-tick="0"][aria-busy="false"]').waitFor();
  return page;
}

/** Opens session activity on the clock; it stays open while an agent is followed or a place is opened. */
async function showActivity(page: Page): Promise<void> {
  const clock = page.getByRole("button", { name: "Show session activity" });
  if (await clock.getAttribute("aria-expanded") !== "true") await clock.click();
}

async function stepToTick(page: Page, tick: number): Promise<void> {
  const raw = await page.locator(".live-dock").getAttribute("data-live-step-ms");
  const stepMs = Math.max(650, Number(raw) || 650);
  await playToTick(page, tick, stepMs);
  await page.locator('.live-dock[aria-busy="false"]').waitFor();
}

test("clicking agent and place mentions in the live feed and POV timeline follows agents and opens places", options, async (t) => {
  const project = validateSociety(pressShiftWorld());
  const page = await openWorld(t, project);
  const pane = page.locator("[data-pane=world] .orbit-pane");

  // Tick 6 has presence.left (Copy desk), presence.arrived (Print works) and room messages.
  await stepToTick(page, 6);

  await showActivity(page);
  const sidebar = page.getByRole("region", { name: "Session activity" });
  const feed = sidebar.locator(".live-log");
  await feed.waitFor();

  const agentMention = feed.getByRole("button", { name: "Follow Spool-8" }).first();
  const placeMention = feed.getByRole("button", { name: "Go to Print works" }).first();
  await agentMention.waitFor();
  await placeMention.waitFor();

  // Both mentions have visible underline non-colour cues at rest and pass axe in dark and light themes.
  assert.match(await agentMention.evaluate((el) => getComputedStyle(el).textDecorationLine), /underline/);
  assert.match(await placeMention.evaluate((el) => getComputedStyle(el).textDecorationLine), /underline/);
  assert.deepEqual(await axeViolations(page, ".live-panel"), [], "session activity feed passes axe in dark mode");
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  assert.deepEqual(await axeViolations(page, ".live-panel .live-log"), [], "feed mentions pass axe in light mode");
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });

  // Keyboard activation of an agent mention selects it and engages the existing Following behavior.
  await agentMention.focus();
  await page.keyboard.press("Enter");
  await page.locator('.orbit-pane[data-following="kit"]').waitFor();
  await page.locator('#inspector[data-entity="kit"]').waitFor();
  const followBanner = page.getByRole("button", { name: "Following Spool-8", exact: true });
  await followBanner.waitFor();
  assert.equal(await followBanner.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("#inspector").getByRole("button", { name: "Stop following Spool-8", exact: true }).getAttribute("aria-pressed"), "true");

  // Clicking a place mention in the feed clears follow, flies to the place and opens its panel.
  await showActivity(page);
  await feed.getByRole("button", { name: "Go to Print works" }).first().click();
  await page.locator('.orbit-pane[data-city-scope="press"]').waitFor();
  await page.locator('#inspector[data-entity="press"]').waitFor();
  await painted(page);
  assert.equal(await pane.getAttribute("data-following"), null);
  assert.match(String(await pane.locator(".orbit-path").textContent()), /Print works/);

  // Clicking a place mention inside the Inspector Live POV timeline navigates to that place too.
  await showActivity(page);
  await feed.getByRole("button", { name: "Follow Pica-4" }).first().click();
  await page.locator('.orbit-pane[data-following="mara"]').waitFor();
  await page.locator('#inspector[data-entity="mara"]').waitFor();
  await page.locator('#inspector button[data-action="tab"][data-id="live"]').first().click();
  const povTimeline = page.getByRole("list", { name: "Agent cognitive stream" });
  await povTimeline.getByRole("button", { name: "Go to Copy desk" }).first().click();
  await page.locator('.orbit-pane[data-city-scope="desk"]').waitFor();
  await page.locator('#inspector[data-entity="desk"]').waitFor();
  assert.equal(await pane.getAttribute("data-following"), null);
});

test("clicking an agent mention in law history works during recorded session replay", options, async (t) => {
  const city = validateSociety(gridSociety(5, { layout: "metropolis", government: true }));
  city.liveSession = { ...city.liveSession, ticks: 24 };
  assert.ok(city.civics);
  city.civics.agenda = [{
    kind: "enact",
    id: "enact-water-fountains",
    // The grid opens at 07:29:45 with 5-second ticks: 07:30 is tick 3.
    day: 0,
    time: "07:30",
    by: "nora-lin",
    rule: {
      id: "water-fountains",
      title: "Water for the fountains",
      attributes: [],
      deontic: "must-not",
      aim: "draw water from the aqueducts for private baths",
      conditions: "",
      orElse: "a fine of a hundred denarii",
    },
  }];
  const page = await openWorld(t, city);

  await stepToTick(page, 4);

  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-feed-replay-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  await showActivity(page);
  await page.getByRole("tab", { name: "Systems", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download session" }).click();
  // Law history opens the download as it was saved: a run zip.
  const saved = await download;
  const file = path.join(dir, saved.suggestedFilename());
  await saved.saveAs(file);

  await page.getByRole("button", { name: "Show law history" }).click();
  const lawRegion = page.getByRole("region", { name: "Law history" });
  await lawRegion.getByLabel("Recorded session file").setInputFiles(file);
  await lawRegion.getByLabel("Replay tick").fill("3");
  const lawHistory = lawRegion.getByRole("list", { name: "Law history" });
  assert.deepEqual(await axeViolations(page, ".law-history"), [], "law history replay mentions pass axe");
  await lawHistory.getByRole("button", { name: "Follow Nora Lin" }).click();

  await page.locator('.orbit-pane[data-following="nora-lin"]').waitFor();
  await page.locator('#inspector[data-entity="nora-lin"]').waitFor();
  await page.getByRole("button", { name: "Following Nora Lin", exact: true }).waitFor();
});
