// The government editors in the outline, and a government agent enacting a law that then shows in the rulebook,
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
import { playToTick } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { sessionDownload } from "../../../scripts/session-download-driver.ts";

const options = { skip: !driver, timeout: 90000 };

async function open(t: TestContext, project: Society, clock = false): Promise<Page> {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", offline: true, acceptDownloads: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.onTestFinished(() => assert.deepEqual(errors, []));
  if (clock) await page.clock.install();
  const url = new URL("../../../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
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
  await page.getByRole("button", { name: "Show project outline" }).click();
  const section = page.getByRole("complementary", { name: "Project outline" }).locator('[data-section="government"]');
  await section.locator(".civic-summary").waitFor();
  return section;
}

test("the outline edits roles, ranks, permissions and holders, and rules in the ADICO grammar", options, async (t) => {
  const page = await open(t, registryDocument("society/rome"));
  const section = await government(page);
  assert.match(await section.innerText(), /Senate of Rome · seated in Curia Julia/);
  assert.match(await section.innerText(), /6 roles · 48 agents with a role · 4 rules · 3 agenda items/);
  await capture(page, "outline-government");

  await section.getByRole("button", { name: "Roles" }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByRole("button", { name: "Add a custom role" }).click();
  const tribune = dialog.getByRole("listitem", { name: "Role New role" });
  await tribune.getByLabel("Role name").fill("Tribune");
  await dialog.getByRole("listitem", { name: "Role Tribune" }).getByLabel("Rank").fill("3");
  const role = dialog.getByRole("listitem", { name: "Role Tribune" });
  await role.getByLabel("Reports to").selectOption("consul");
  await role.getByLabel("Dressed as").selectOption("government");
  await role.getByLabel("Report violations").check();
  await dialog.getByLabel("Role of Publius Ceionius Albinus").selectOption({ label: "Tribune" });
  await capture(page, "role-editor");
  await dialog.getByRole("button", { name: "Save roles" }).click();
  await dialog.waitFor({ state: "hidden" });
  const withTribune = await saved(page);
  assert.deepEqual(withTribune.civics?.roles.find((r) => r.id === "tribune"),
    { id: "tribune", name: "Tribune", rank: 3, reportsTo: "consul", dress: "government", permissions: ["read", "enforce"] });
  assert.equal(withTribune.people.find((p) => p.id === "flamen-10")?.civicRole, "tribune");

  // A role that would report to a lower rank is refused with the reason, and nothing is saved.
  await section.getByRole("button", { name: "Roles" }).click();
  await dialog.getByRole("listitem", { name: "Role Consul" }).getByLabel("Reports to").selectOption("civis");
  await dialog.getByRole("button", { name: "Save roles" }).click();
  await dialog.getByRole("alert").getByText("Consul must report to a role of higher rank than its own.").waitFor();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await section.getByRole("button", { name: "Rulebook" }).click();
  await dialog.getByText("Everyone must not drive a cart through the streets of Rome between sunrise and the tenth hour, except carts for temples and public works, or else the cart is seized by the aediles.").waitFor();
  await dialog.getByRole("button", { name: "New rule" }).click();
  await dialog.getByLabel("Title").fill("Togas in the Senate");
  await dialog.getByRole("group", { name: /Applies to/ }).getByLabel("Senator").check();
  await dialog.getByLabel("Deontic").selectOption("must");
  await dialog.getByLabel("Aim (the action)").fill("wear the toga praetexta");
  await dialog.getByLabel("Conditions (when and where)").fill("in the Curia");
  await dialog.getByLabel("Or else (the sanction)").fill("a fine of ten denarii");
  assert.equal(await dialog.getByLabel("Sentence preview").innerText(),
    "Senator must wear the toga praetexta in the Curia, or else a fine of ten denarii.");
  await capture(page, "rulebook-editor");
  await dialog.getByRole("button", { name: "Add to the opening rulebook" }).click();
  await dialog.getByRole("listitem", { name: "Rule Togas in the Senate" }).waitFor();
  await dialog.getByRole("button", { name: "Save rulebook" }).click();
  await dialog.waitFor({ state: "hidden" });
  const rule = (await saved(page)).civics?.rulebook.rules.find((r) => r.id === "togas-in-the-senate");
  assert.deepEqual(rule, { id: "togas-in-the-senate", title: "Togas in the Senate", attributes: ["senator"], deontic: "must",
    aim: "wear the toga praetexta", conditions: "in the Curia", orElse: "a fine of ten denarii", version: 1 });
  assert.match(await section.innerText(), /5 rules/);
});

test("a senator enacts a scheduled law: it shows in the history, the rulebook in force and the replay", options, async (t) => {
  const rome = registryDocument("society/rome");
  // Cities open at 1x, 30 s a tick in Rome; at 60x each tick is the half second playToTick steps the clock by.
  rome.liveSession = { ...rome.liveSession, ticks: 24, speed: 60 };
  if (rome.civics) rome.civics.agenda = [];
  const page = await open(t, rome, true);
  await page.locator('.orbit-pane[data-live-tick="0"]').waitFor();
  const section = await government(page);
  await section.getByRole("button", { name: "Rulebook" }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByRole("button", { name: "New rule" }).click();
  await dialog.getByLabel("Title").fill("Water for the fountains");
  await dialog.getByLabel("Deontic").selectOption("must-not");
  await dialog.getByLabel("Aim (the action)").fill("draw water from the aqueducts for private baths");
  await dialog.getByLabel("Or else (the sanction)").fill("a fine of a hundred denarii");
  await dialog.getByLabel("At tick").first().fill("2");
  await dialog.getByLabel("Made by").first().selectOption({ label: "Quintus Valerius Proculus" });
  await dialog.getByRole("button", { name: "Schedule enactment" }).click();
  await dialog.getByText("Tick 2 · Quintus Valerius Proculus enacts Water for the fountains (v1)").waitFor();
  await dialog.getByRole("button", { name: "Save rulebook" }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual((await saved(page)).civics?.agenda.map((c) => [c.kind, c.id, c.tick, c.by]),
    [["enact", "enact-water-for-the-fountains", 2, "toga-08"]]);

  await page.locator('.live-dock[data-live-tick="0"]').waitFor();
  await playToTick(page, 3);
  await page.locator('.live-dock[aria-busy="false"]').waitFor();
  await page.getByRole("button", { name: "Show law history" }).click();
  const panel = page.getByRole("region", { name: "Law history" });
  const history = panel.getByRole("list", { name: "Law history" });
  await history.locator('[data-change="enact-water-for-the-fountains"]').waitFor();
  assert.match(await history.innerText(), /^2\s*Quintus Valerius Proculus enacted Water for the fountains \(v1\)$/);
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
