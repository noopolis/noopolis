// axe-core over the main pages and panels: no serious or critical WCAG 2.2 A or AA violation anywhere.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { test, type TestContext } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../scripts/workspace-driver.ts";

const options = { skip: !driver, timeout: 120000 };
// NOOPOLIS_DIST tests another build folder, as serveDist does.
const dist = process.env["NOOPOLIS_DIST"];
const app = dist ? pathToFileURL(path.resolve(dist, "offline.html")) : new URL("../../dist/offline.html", import.meta.url);
const axeSource = readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

interface Violation { id: string; impact: string; nodes: string[] }
interface AxeResult { violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] }
interface Axe { run(context: object, options: object): Promise<AxeResult> }

// A canvas port is a drag handle beside the group's own controls; where two groups sit close their targets overlap.
// Add, Relationship connects the same two members at full size, the equivalent control WCAG 2.5.8 allows.
const exclude = [".port"];

async function violations(page: Page): Promise<Violation[]> {
  await page.evaluate(() => document.fonts.ready);
  await page.addScriptTag({ content: await axeSource });
  return page.evaluate(async (exclude): Promise<Violation[]> => {
    const axe = (window as Window & { axe?: Axe }).axe;
    if (!axe) throw Error("axe-core did not load");
    const result = await axe.run({ exclude: exclude.map((selector) => [selector]) },
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return result.violations.filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ id: v.id, impact: v.impact ?? "", nodes: v.nodes.map((n) => n.target.join(" ")) }));
  }, exclude);
}

async function open(t: TestContext, browser: Browser, project: Society, page = "canvas"): Promise<Page> {
  const tab = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", offline: true });
  const errors: string[] = [];
  tab.on("pageerror", (error) => errors.push(error.message));
  t.onTestFinished(async () => { await tab.close(); assert.deepEqual(errors, []); });
  const url = new URL(app);
  url.searchParams.set("page", page);
  url.searchParams.set("project", project.id);
  if (page === "canvas") url.hash = "world";
  await openWithWorkspace(tab, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  return tab;
}

async function launch(t: TestContext): Promise<Browser> {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  return browser;
}

test("home and library pass axe", options, async (t) => {
  const page = await open(t, await launch(t), registryDocument("blueprint/city"), "home");
  await page.getByRole("heading", { name: "Build a world. Watch it unfold." }).waitFor();
  assert.deepEqual(await violations(page), []);
  await page.goto(app.href + "?page=library");
  await page.getByRole("button", { name: /Worlds/ }).waitFor();
  assert.deepEqual(await violations(page), []);
});

test("the world, its trends, Add dock, outline and session panels, and the canvas pass axe", options, async (t) => {
  const page = await open(t, await launch(t), registryDocument("blueprint/city"));
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick="0"]').waitFor();
  // V33 reaches the trends through Measure and the Add panel through Build, both from the keyboard.
  await page.getByRole("button", { name: "Measure", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /^Live trends/ }).focus();
  await page.keyboard.press("Enter");
  await page.locator('.world-kpis-expand[aria-expanded="true"]').waitFor();
  await page.locator(".world-hud").waitFor({ state: "visible" });
  assert.deepEqual(await violations(page), [], "world with trends");
  await page.getByRole("button", { name: "Build", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.locator('.v33-tool-dock-build [data-build-category="office"]').focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("Search components").waitFor();
  assert.deepEqual(await violations(page), [], "Add dock");
  await page.keyboard.press("Escape");
  await page.locator(".v33-project-trigger").click();
  await page.getByRole("menuitem", { name: /^Project outline/ }).click();
  await page.getByRole("complementary", { name: "Project outline" }).waitFor();
  assert.deepEqual(await violations(page), [], "outline");
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("region", { name: "Session activity" }).waitFor();
  assert.deepEqual(await violations(page), [], "session activity");
  // The open panel stands over the pane beside it; close it before using what lies beneath.
  await page.getByRole("button", { name: "Close session panel" }).click();
  await page.getByRole("region", { name: "Session activity" }).waitFor({ state: "detached" });
  await page.getByRole("button", { name: "App settings", exact: true }).click();
  await page.locator("dialog[open]").getByRole("heading", { name: "Settings" }).waitFor();
  assert.deepEqual(await violations(page), [], "settings dialog");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Team graph", exact: true }).click();
  await page.locator("[data-graph-overview]").waitFor();
  assert.deepEqual(await violations(page), [], "team graph overview");
  await page.getByRole("button", { name: "Open all groups" }).click();
  await page.locator(".viewport").waitFor();
  await page.locator(".group-title").first().click();
  await page.locator("#inspector").waitFor();
  assert.deepEqual(await violations(page), [], "canvas and inspector");
});

test("the government section, rulebook and law history pass axe", options, async (t) => {
  const page = await open(t, await launch(t), validateSociety(registryDocument("blueprint/metropolis")));
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick="0"]').waitFor();
  await page.getByRole("button", { name: "Show law history" }).click();
  await page.locator(".live-panel").waitFor();
  assert.deepEqual(await violations(page), [], "law history");
  await page.getByRole("button", { name: "Show law history" }).click();
  await page.locator(".v33-project-trigger").click();
  await page.getByRole("menuitem", { name: /^Project outline/ }).click();
  const section = page.getByRole("complementary", { name: "Project outline" }).locator('[data-section="government"]');
  await section.locator(".civic-summary").waitFor();
  assert.deepEqual(await violations(page), [], "government section");
  await section.getByRole("button", { name: "Open government and rules" }).click();
  const government = page.getByRole("region", { name: "Government and rules" });
  await government.getByRole("button", { name: "Rule in words" }).click();
  await government.getByRole("region", { name: "New rule: Rule in words" }).waitFor();
  assert.deepEqual(await violations(page), [], "rulebook and rule form");
});

test("light mode applies cleanly and passes axe on world, home and library", options, async (t) => {
  const page = await open(t, await launch(t), registryDocument("blueprint/city"));
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick="0"]').waitFor();
  await page.evaluate(() => {
    localStorage.setItem("noopolis:theme", "light");
    document.documentElement.dataset.theme = "light";
  });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
  assert.deepEqual(await violations(page), [], "light world");
  await page.goto(app.href + "?page=home");
  await page.getByRole("heading", { name: "Build a world. Watch it unfold." }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
  assert.deepEqual(await violations(page), [], "light home");
  await page.goto(app.href + "?page=library");
  await page.getByRole("button", { name: /Worlds/ }).waitFor();
  assert.deepEqual(await violations(page), [], "light library");
  await page.evaluate(() => {
    localStorage.setItem("noopolis:theme", "dark");
    document.documentElement.dataset.theme = "dark";
  });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
});
