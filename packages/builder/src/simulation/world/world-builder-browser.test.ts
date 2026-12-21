import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { posix } from "node:path";
import { test } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { parse } from "yaml";
import { readDesign, STORAGE, type Society, type Workspace } from "@noopolis/model";
import { must } from "./world-test-support.ts";
import { launchChrome } from "../../../scripts/chrome-driver.ts";

// The exported Simfile's data: each part is a file beside it, named with its hash.
interface DataFile { path: string; sha256: string }
interface ExportedWorld { data: { bodies: DataFile; navigation: DataFile } }

test("the offline world builder places homes, residents and transit, then reopens the same runnable project", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 75000,
}, async t => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true, viewport: { width: 1250, height: 820 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const drawer = page.getByRole("region", { name: "World builder" });
  const stored = () => page.evaluate((key: string): Society | undefined => {
    const data: Workspace = JSON.parse(localStorage.getItem(key) ?? "null");
    return data.societies.find(p => p.id === data.active);
  }, STORAGE);
  // V33 keeps the world card hidden at rest; Edit world is an intervention in Measure, Systems, and opens the builder.
  const editWorld = async () => {
    await page.locator('[data-v33-tool="measure"]').click();
    await page.locator('[data-measure="systems"]').click();
    await page.locator('.v33-systems-panel [data-sys-card="interventions"]').click();
    await page.locator('.v33-systems-panel [data-sys-field="edit-world"]').click();
    await drawer.waitFor();
  };
  await page.goto(new URL("../../../dist/offline.html", import.meta.url).href);
  // V33 setup: New simulation, a society, its name and world, then Review setup and Create simulation.
  await page.getByRole("button", { name: "New simulation", exact: true }).first().click();
  await page.getByRole("button", { name: /^Society / }).click();
  await page.getByRole("textbox", { name: /^Simulation name/ }).fill("Union Square");
  await page.locator('[aria-controls="v33h-world"]').click();
  await page.getByRole("radio", { name: "Metropolis", exact: true }).click();
  await page.getByRole("button", { name: "Review setup ›" }).click();
  await page.locator('#blank-project[data-step="review"]').getByRole("button", { name: /^Create simulation/ }).click();
  await page.waitForURL(/[?&]project=/);
  // V33's Metropolis starts with its residents in their homes: the builder adds 2 houses and 6 residents to them.
  const created = must(await stored(), "the created society");
  assert.equal(created.name, "Union Square");
  const households = (s: Society) => s.teams.filter(t => t.groupType === "Household").length;
  const homes = households(created), people = created.people.length;
  assert.ok(homes > 0 && people > 0);
  await editWorld();
  await drawer.getByLabel("Houses", { exact: true }).fill(String(homes + 2));
  await drawer.getByLabel("Agents", { exact: true }).fill(String(people + 6));
  await drawer.getByRole("tab", { name: "Transit" }).click();
  await drawer.getByRole("checkbox", { name: "City buses" }).check();
  await drawer.getByRole("spinbutton", { name: /Buses in service/ }).fill("1");
  await drawer.getByLabel("Rail service").selectOption("tram");
  assert.deepEqual(await stored(), created, "the draft does not persist before apply");
  await drawer.getByRole("button", { name: "Apply to world" }).click();
  await drawer.waitFor({ state: "hidden" });
  const saved = must(await stored(), "the saved society");
  assert.equal(saved.people.length, people + 6);
  assert.equal(households(saved), homes + 2);
  assert.equal(saved.people.filter(p => p.trips?.length).length, people + 6);
  assert.deepEqual(saved.liveSession?.publicTransport, { buses: { count: 1 }, rail: { mode: "tram" } });
  await page.reload();
  await page.locator('.city-pane[data-live-buses="1"][data-live-trams="1"]').waitFor();
  await editWorld();
  await drawer.getByLabel("Agents", { exact: true }).fill(String(people + 7));
  await drawer.getByRole("button", { name: "Close world builder", exact: true }).click();
  assert.deepEqual(await stored(), saved);
  // Export opens its sheet; the Project ZIP tab downloads the same files the old one-click Export did.
  await button("Export").click();
  const sheet = page.getByRole("dialog", { name: /^Export / });
  await sheet.getByRole("button", { name: /^Project ZIP/ }).click();
  const downloading = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Download project ZIP" }).click();
  const zip = unzipSync(await readFile(await (await downloading).path()));
  assert.deepEqual(readDesign(strFromU8(must(zip["noopolis.json"]))), saved);
  const settings: { world: string } = JSON.parse(strFromU8(must(zip["live-session.json"])));
  const world: ExportedWorld = parse(strFromU8(must(zip[settings.world])));
  const data = <T>(file: DataFile): T => {
    const bytes = must(zip[posix.join(posix.dirname(settings.world), file.path)], file.path);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256, file.path);
    return JSON.parse(strFromU8(bytes)) as T;
  };
  // One bus and one tram run the lines the builder turned on.
  const bodies = Object.values(data<Record<string, { service?: { line: string } }>>(world.data.bodies));
  assert.deepEqual(bodies.flatMap(body => body.service ? [body.service.line.split("/")[0]] : []).sort(), ["bus-line", "rail-line"]);
  assert.ok(data<{ foot_clearance?: unknown }>(world.data.navigation).foot_clearance);
  // No resident runs on a model: they are the browser preview's organization, with no root Spawnfile.
  assert.equal(zip["Spawnfile"], undefined);
  assert.equal(saved.people.filter(p => zip["preview/organization/agents/" + p.id + "/Spawnfile"]).length, people + 6);
  assert.deepEqual(errors, []);
});
