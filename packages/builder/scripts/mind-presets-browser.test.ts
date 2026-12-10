// The Library's voices and starting memories, picked in an agent's Mind tab: the starting memory lands in the
// agent's Mneme memory list when a browser mind run starts. Headless Chrome on the built app.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyWorkspace, memoryEntries, validateSociety, type Society } from "@noopolis/model";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWithWorkspace, testProviders } from "./workspace-driver.ts";

const SHOTS = process.env.NOOPOLIS_SHOTS ?? mkdtempSync(path.join(tmpdir(), "noopolis-presets-shots-"));
const shot = (name: string): string => path.join(SHOTS, name);
const app = (query: string): string => new URL("../dist/offline.html?" + query, import.meta.url).href;

async function library(page: Page, tab: string): Promise<void> {
  await openWithWorkspace(page, app("page=library&tab=" + tab), emptyWorkspace());
  await page.locator("article.preset-card").first().waitFor({ timeout: 60000 });
}

test("the Library lists voices and starting memories, and no single-preset page link", { skip: !driver, timeout: 180000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await library(page, "personality");
  for (const name of ["Plain speaker", "Noir narrator", "Field reporter", "Town chronicler"])
    await page.getByRole("article", { name, exact: true }).waitFor();
  await page.screenshot({ path: shot("library-voices-1440.png"), animations: "disabled" });
  await library(page, "memory");
  for (const name of ["Field notebook", "Corner shopkeeper", "Night-shift nurse", "Close family"])
    await page.getByRole("article", { name, exact: true }).waitFor();
  await page.screenshot({ path: shot("library-memories-1440.png"), animations: "disabled" });
  await library(page, "organizations");
  assert.equal(await page.getByText("Explore bulletin distribution").count(), 0);
  await page.screenshot({ path: shot("library-organizations-1440.png"), animations: "disabled" });
  await library(page, "teams");
  await page.getByRole("article", { name: "Luna", exact: true }).waitFor();
  assert.equal(await page.getByRole("article", { name: "Selene" }).count(), 0);
  await page.screenshot({ path: shot("library-teams-1440.png"), animations: "disabled" });
});

test("a starting memory picked in the Mind tab lands in the agent's memory list when a run starts", { skip: !driver, timeout: 300000 }, async (t) => {
  const { registryDocument, profilePresets } = await import("../src/simulation/catalog/index.ts");
  const project: Society = validateSociety(registryDocument("skin/metropolis"));
  project.liveSession = { ...project.liveSession, speed: 30 };
  const agent = project.people[1];
  assert.ok(agent);
  const seed = profilePresets({}, "memory").find((preset) => preset.id === "corner-shopkeeper")?.text ?? "";
  const points = memoryEntries(seed);
  assert.equal(points.length, 4);

  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await openWithWorkspace(page, app("page=canvas&project=" + project.id + "#world"),
    { ...emptyWorkspace(), active: project.id, societies: [project] }, {}, testProviders());
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
  await page.getByRole("button", { name: "Find a place" }).click();
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(agent.name);
  await page.locator(".place-finder-result[data-type='agent'][data-place-id='" + agent.id + "']").click();
  await page.locator("#inspector[data-entity='" + agent.id + "']").waitFor();
  // A tab that does not fit the panel sits under More, out of sight; its button still takes the press.
  const openTab = (id: string): Promise<void> => page.locator("#inspector button[data-action='tab'][data-id='" + id + "']").dispatchEvent("click");
  await openTab("memories");
  const memory = page.locator("#inspector");
  await memory.locator("[data-mind-memories='0']").waitFor({ timeout: 60000 });

  // The narrator voice puts the agent in the run; the voice and the starting memories come from the Library.
  await page.getByRole("combobox", { name: "Starting memories", exact: true }).selectOption({ label: "Corner shopkeeper" });
  await memory.locator("[data-starting-memories='4']").waitFor();
  await openTab("memory");
  const mind = page.locator("section[aria-label='Mind of " + agent.name + "']");
  await page.getByRole("switch", { name: "Narrator" }).click();
  await page.getByRole("combobox", { name: "Voice", exact: true }).selectOption({ label: "Noir narrator" });
  await mind.getByRole("region", { name: "Voice", exact: true }).scrollIntoViewIfNeeded();
  await page.locator("#inspector").screenshot({ path: shot("mind-voice-memory-1440.png"), animations: "disabled" });

  // No run to start: the minds wake with these profile settings while the session plays. The run plants the starting
  // memories, which the one list still shows once each, as starting memories.
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.click();
  await openTab("memories");
  await memory.locator("[data-mind-memories='4']").waitFor({ timeout: 60000 });
  const list = memory.getByRole("list", { name: "Memories", exact: true });
  const listed = await list.locator(".mind-memory p").allInnerTexts();
  assert.deepEqual([...listed].sort(), [...points].sort());
  await list.scrollIntoViewIfNeeded();
  await page.locator("#inspector").screenshot({ path: shot("mind-memories-after-run-1440.png"), animations: "disabled" });
});
