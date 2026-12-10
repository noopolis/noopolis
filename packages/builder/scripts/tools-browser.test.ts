// Networks in the built app: two housemates on the scripted model, one posts on the home network and the other
// reads it; and the install and edit screens, in headless Chrome.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyWorkspace, setAgentMind, setPlaceNetwork, validateSociety, type Society } from "@noopolis/model";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWithWorkspace, testProviders } from "./workspace-driver.ts";

const shots = process.env.NOOPOLIS_SHOTS ?? await mkdtemp(path.join(tmpdir(), "noopolis-networks-"));
const shot = (name: string): string => path.join(shots, name);
const HOME = "home-4";

/** The metropolis with one home of two (David and Ingrid) on the scripted model, its home network installed. */
async function household(): Promise<Society> {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  const society = validateSociety(registryDocument("skin/metropolis"));
  const home = society.teams.find((team) => team.id === HOME);
  assert.ok(home);
  setPlaceNetwork(society, home, "household", true);
  for (const person of society.people) if (person.teamIds.includes(HOME)) setAgentMind(person, { body: "llm" });
  return society;
}

async function open(society: Society, hash: string): Promise<{ page: Page; close: () => Promise<void> }> {
  const browser = await launchChrome();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const url = new URL("../dist/offline.html?page=canvas&project=" + society.id + "#" + hash, import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] }, {}, testProviders());
  return { page, close: () => browser.close() };
}

test("a housemate reads what another posted on the home network", { skip: !driver, timeout: 240000 }, async (t) => {
  const society = await household();
  const { page, close } = await open(society, "world");
  t.onTestFinished(close);
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.first().click();
  await page.getByRole("button", { name: "Open mind run" }).click();
  await page.locator("form[aria-label='Mind run']").waitFor();
  await page.getByRole("radio", { name: "Profiles" }).click();
  // The clock waits while the housemates think, so they are still home when they wake.
  await page.locator("input[name=wait]").check();
  await page.getByRole("button", { name: "Start mind run" }).click();
  const lines = page.locator("[data-mind-lines]");
  await lines.filter({ hasText: "posts on Household 4 home network" }).waitFor({ timeout: 90000 });
  await lines.filter({ hasText: "We are out of milk. Can someone pick some up?" }).filter({ hasText: "reads Household 4 home network" }).waitFor({ timeout: 90000 });
  await lines.filter({ hasText: "reads Household 4 home network" }).first().scrollIntoViewIfNeeded();
  await page.locator("section[aria-label='Mind run']").screenshot({ path: shot("run-post-and-read.png") });
  assert.match(await lines.innerText(), /posts on Household 4 home network/);
});

test("networks install from the Library and switch on and off in a place's Tools tab", { skip: !driver, timeout: 240000 }, async (t) => {
  const society = await household();
  const { page, close } = await open(society, "canvas");
  t.onTestFinished(close);
  // The place's Tools tab: one switch per network that fits it.
  await page.locator(".viewport").waitFor({ timeout: 90000 });
  await page.evaluate((id) => {
    const select = document.createElement("button");
    select.dataset["action"] = "select";
    select.dataset["id"] = id;
    document.querySelector(".viewport")?.append(select);
    select.click();
    select.remove();
  }, HOME);
  await page.locator("#inspector").getByRole("button", { name: "Tools", exact: true }).click();
  const networks = page.locator("section[aria-label='Networks']");
  await networks.waitFor();
  assert.equal(await networks.getByRole("switch", { name: /Household intranet/ }).getAttribute("aria-checked"), "true");
  await networks.getByRole("switch", { name: /Internet/ }).click();
  await networks.getByRole("switch", { name: /Internet/ }).and(page.locator("[aria-checked=true]")).waitFor();
  await page.locator("#inspector").screenshot({ path: shot("edit-place-tools.png") });
  // An agent's Tools tab: its phone and the networks it reaches.
  await page.evaluate(() => {
    const select = document.createElement("button");
    select.dataset["action"] = "select";
    select.dataset["id"] = "david-okafor";
    document.querySelector(".viewport")?.append(select);
    select.click();
    select.remove();
  });
  await page.locator("#inspector").getByRole("button", { name: "Tools", exact: true }).click();
  await page.locator("ul[aria-label='Networks this agent reaches']").waitFor();
  await page.locator("#inspector").screenshot({ path: shot("edit-agent-tools.png") });
  // The Library lists the three recipes and installs one on a place.
  await page.goto(new URL("../dist/offline.html?page=library&project=" + society.id, import.meta.url).href);
  await page.getByRole("button", { name: /^Networks/ }).first().click();
  await page.getByRole("article", { name: "Organization intranet" }).waitFor();
  await page.screenshot({ path: shot("library-networks.png") });
  await page.getByRole("article", { name: "Internet" }).getByRole("button", { name: "Install on…" }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByLabel("Place").waitFor();
  await dialog.screenshot({ path: shot("install-dialog.png") });
});
