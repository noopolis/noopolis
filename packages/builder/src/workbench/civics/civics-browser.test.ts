// The government panel opened from the outline, and a government agent enacting a law that then shows in the rulebook,
// the live law history and the recorded session's replay.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "vitest";
import type { Page } from "playwright-core";
import { civicRecording, emptyWorkspace, STORAGE, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { installPacedClock, playToTick } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { sessionDownload } from "../../../scripts/session-download-driver.ts";
import { distFile } from "../../../scripts/dist-driver.ts";

const options = { skip: !driver, timeout: 90000 };

async function open(t: TestContext, project: Society, clock = false): Promise<Page> {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", offline: true, acceptDownloads: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.onTestFinished(() => assert.deepEqual(errors, []));
  if (clock) await installPacedClock(page);
  const url = new URL("?page=canvas&project=" + project.id + "#world", distFile("offline.html"));
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  return page;
}

const saved = (page: Page): Promise<Society> =>
  page.evaluate((key: string): Society => JSON.parse(localStorage.getItem(key) ?? "null").societies[0], STORAGE);
// Screenshots for review when NOOPOLIS_GOVERNMENT_ARTIFACTS names a folder.
async function capture(page: Page, name: string): Promise<void> {
  const dir = process.env["NOOPOLIS_GOVERNMENT_ARTIFACTS"];
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name + ".png") });
}

async function government(page: Page) {
  await page.locator(".v33-project-trigger").click();
  await page.getByRole("menuitem", { name: /^Project outline/ }).click();
  const section = page.getByRole("complementary", { name: "Project outline" }).locator('[data-section="government"]');
  await section.locator(".civic-summary").waitFor();
  return section;
}

async function openGovernment(page: Page) {
  const section = await government(page);
  await section.getByRole("button", { name: "Open government and rules" }).click();
  const region = page.getByRole("region", { name: "Government and rules" });
  await region.waitFor();
  return { section, region };
}

test("the government panel beside the city edits roles, ranks, permissions and holders, and rules in plain words", options, async (t) => {
  const page = await open(t, registryDocument("society/rome"));
  const { section, region } = await openGovernment(page);
  assert.match(await section.innerText(), /Senate of Rome · meets in Curia Julia/);
  assert.match(await section.innerText(), /4 rules/);
  await capture(page, "outline-government");

  await region.getByText("Roles and permissions").click();
  await region.getByRole("button", { name: "Add a custom role" }).click();
  await region.getByRole("listitem", { name: "Role New role" }).getByLabel("Role name").fill("Tribune");
  const role = region.getByRole("listitem", { name: "Role Tribune" });
  await role.getByLabel("Rank").fill("3");
  await role.getByLabel("Reports to").selectOption("consul");
  await role.getByLabel("Dressed as").selectOption("government");
  await role.getByLabel("Report violations").check();
  await region.getByLabel("Role of Publius Ceionius Albinus").selectOption({ label: "Tribune" });
  await capture(page, "role-editor");
  await region.getByRole("button", { name: "Save roles" }).click();
  await page.waitForFunction((key: string) => JSON.parse(localStorage.getItem(key) ?? "null")?.societies[0]?.civics?.roles.some((r: { id: string }) => r.id === "tribune"), STORAGE);
  const withTribune = await saved(page);
  assert.deepEqual(withTribune.civics?.roles.find((r) => r.id === "tribune"),
    { id: "tribune", name: "Tribune", rank: 3, reportsTo: "consul", dress: "government", permissions: ["read", "enforce"] });
  assert.equal(withTribune.people.find((p) => p.id === "flamen-10")?.civicRole, "tribune");

  // A role that would report to a lower rank is refused with the reason, and nothing is saved.
  await region.getByRole("listitem", { name: "Role Consul" }).getByLabel("Reports to").selectOption("civis");
  await region.getByRole("button", { name: "Save roles" }).click();
  await region.getByRole("alert").getByText("Consul must report to a role of higher rank than its own.").waitFor();
  assert.equal((await saved(page)).civics?.roles.find((r) => r.id === "consul")?.reportsTo, withTribune.civics?.roles.find((r) => r.id === "consul")?.reportsTo);

  await region.getByText("Everyone must not drive a cart through the streets of Rome between sunrise and the tenth hour, except carts for temples and public works, or else the cart is seized by the aediles.").waitFor();
  await region.getByRole("button", { name: "+ Rule in words" }).click();
  const editor = region.getByRole("region", { name: "New rule: Rule in words" });
  await editor.getByLabel("Name of the rule").fill("Togas in the Senate");
  await editor.getByRole("group", { name: /Who it applies to/ }).getByLabel("Senator").check();
  await editor.getByLabel("They").selectOption("must");
  await editor.getByLabel("Do what").fill("wear the toga praetexta");
  await editor.getByLabel("When and where").fill("in the Curia");
  await editor.getByLabel("Or else (optional)").fill("a fine of ten denarii");
  assert.match(await editor.getByLabel("Preview").innerText(), /^Senator must wear the toga praetexta in the Curia, or else a fine of ten denarii\./);
  await capture(page, "rulebook-editor");
  await editor.getByRole("button", { name: "Add to the rulebook" }).click();
  await region.getByRole("listitem", { name: "Rule Togas in the Senate" }).waitFor();
  const rule = (await saved(page)).civics?.rulebook.rules.find((r) => r.id === "togas-in-the-senate");
  assert.deepEqual(rule, { id: "togas-in-the-senate", title: "Togas in the Senate", attributes: ["senator"], deontic: "must",
    aim: "wear the toga praetexta", conditions: "in the Curia", orElse: "a fine of ten denarii", version: 1 });
  assert.match(await section.innerText(), /5 rules/);
});

test("a senator enacts a law scheduled by day and clock time: it shows in the history, the rulebook in force and the replay", options, async (t) => {
  const rome = registryDocument("society/rome");
  // Start before the agenda, since Rome now opens at 10:30 (#126). At 06:15 the vote is two ticks away. Cities open at 1x; at 60x each tick is the half second
  // playToTick steps the clock by.
  rome.liveSession = { ...rome.liveSession, startMinute: 375, ticks: 24, speed: 60 };
  if (rome.civics) rome.civics.agenda = [];
  const page = await open(t, rome, true);
  await page.locator('.orbit-pane[data-live-tick="0"]').waitFor();
  const { region } = await openGovernment(page);
  await region.getByRole("button", { name: "+ Rule in words" }).click();
  const editor = region.getByRole("region", { name: "New rule: Rule in words" });
  await editor.getByLabel("Name of the rule").fill("Water for the fountains");
  await editor.getByLabel("They").selectOption("must-not");
  await editor.getByLabel("Do what").fill("draw water from the aqueducts for private baths");
  await editor.getByLabel("Or else (optional)").fill("a fine of a hundred denarii");
  await editor.getByLabel("Later in the session").check();
  await editor.getByLabel("Day", { exact: true }).selectOption({ label: "Monday" });
  await editor.getByLabel("Time", { exact: true }).fill("06:16");
  await editor.getByLabel("Made by").selectOption({ label: "Quintus Valerius Proculus" });
  await editor.getByRole("button", { name: "Schedule it" }).click();
  await region.getByText("Scheduled changes").click();
  await region.getByText("Monday 06:16 · Quintus Valerius Proculus enacts Water for the fountains (version 1)").waitFor();
  assert.deepEqual((await saved(page)).civics?.agenda.map((c) => [c.kind, c.id, c.day, c.time, c.by]),
    [["enact", "enact-water-for-the-fountains", 0, "06:16", "toga-08"]]);
  await page.getByRole("button", { name: "Close government and rules" }).click();

  await page.locator('.live-dock[data-live-tick="0"]').waitFor();
  await playToTick(page, 3);
  await page.locator('.live-dock[aria-busy="false"]').waitFor();
  await page.getByRole("button", { name: "Show law history" }).click();
  const panel = page.getByRole("region", { name: "Law history" });
  const history = panel.getByRole("list", { name: "Law history" });
  await history.locator('[data-change="enact-water-for-the-fountains"]').waitFor();
  assert.match(await history.innerText(), /^Monday 06:16\s*Quintus Valerius Proculus enacted Water for the fountains \(v1\)$/);
  const inForce = panel.getByRole("list", { name: "Rulebook in force" });
  assert.match(await inForce.locator('[data-rule="water-for-the-fountains"]').innerText(),
    /Everyone must not draw water from the aqueducts for private baths, or else a fine of a hundred denarii\./);
  await capture(page, "law-history-live");

  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-law-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("list").filter({ hasText: "Quintus Valerius Proculus enacted Water for the fountains" }).first().waitFor();
  await page.getByRole("tab", { name: "Systems", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download session" }).click();
  const file = path.join(dir, "rome-session");
  await (await download).saveAs(file);
  const recorded = civicRecording(await saved(page), sessionDownload(await readFile(file)).toString());
  assert.deepEqual(recorded.map(({ tick, event }) => [tick, event.change.id, event.version]), [[2, "enact-water-for-the-fountains", 1]]);

  await page.getByRole("button", { name: "Show law history" }).click();
  await panel.getByLabel("Recorded session file").setInputFiles(file);
  const scrub = panel.getByLabel("Replay tick");
  await scrub.fill("1");
  await history.getByText("No changes yet at this tick.").waitFor();
  assert.equal(await inForce.locator('[data-rule="water-for-the-fountains"]').count(), 0);
  await scrub.fill("2");
  await history.locator('[data-change="enact-water-for-the-fountains"]').waitFor();
  await inForce.locator('[data-rule="water-for-the-fountains"]').waitFor();
  await capture(page, "law-history-replay");
});
