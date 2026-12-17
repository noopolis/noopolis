import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { parse } from "yaml";
import { readDesign, STORAGE, type Society, type Workspace } from "@noopolis/model";
import { must } from "./world-test-support.ts";
import { launchChrome } from "../../../scripts/chrome-driver.ts";

// The exported world parts this test reads.
interface ExportedWorld { bodies: Record<string, { service?: unknown }>; navigation: { foot_clearance?: unknown } }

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
  await page.goto(new URL("../../../dist/offline.html", import.meta.url).href);
  await page.getByRole("group", { name: "Start a project" }).getByRole("button", { name: "New simulation" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Union Square");
  await page.getByRole("radio", { name: "Metropolis", exact: true }).click();
  await button("Create simulation").click();
  await button("Edit world").click();
  await drawer.getByLabel("Houses", { exact: true }).fill("2");
  await drawer.getByLabel("Agents", { exact: true }).fill("6");
  await drawer.getByRole("tab", { name: "Transit" }).click();
  await drawer.getByRole("checkbox", { name: "City buses" }).check();
  await drawer.getByRole("spinbutton", { name: /Buses in service/ }).fill("1");
  await drawer.getByLabel("Rail service").selectOption("tram");
  assert.equal(must(await stored()).people.length, 0, "the draft does not persist before apply");
  await drawer.getByRole("button", { name: "Apply to world" }).click();
  await drawer.waitFor({ state: "hidden" });
  const saved = must(await stored(), "the saved society");
  assert.equal(saved.people.length, 6);
  assert.equal(saved.teams.filter(t => t.groupType === "Household").length, 2);
  assert.equal(saved.people.filter(p => p.trips?.length).length, 6);
  assert.deepEqual(saved.liveSession?.publicTransport, { buses: { count: 1 }, rail: { mode: "tram" } });
  await page.reload();
  await page.locator('.city-pane[data-live-buses="1"][data-live-trams="1"]').waitFor();
  await button("Edit world").click();
  await drawer.getByLabel("Agents", { exact: true }).fill("7");
  await drawer.getByRole("button", { name: "Close world builder", exact: true }).click();
  assert.deepEqual(await stored(), saved);
  const downloading = page.waitForEvent("download");
  await button("Export").click();
  const zip = unzipSync(await readFile(await (await downloading).path()));
  assert.deepEqual(readDesign(strFromU8(must(zip["noopolis.json"]))), saved);
  const settings: { world: string } = JSON.parse(strFromU8(must(zip["live-session.json"])));
  const world: ExportedWorld = parse(strFromU8(must(zip[settings.world])));
  assert.equal(Object.values(world.bodies).filter(body => body.service).length, 2);
  assert.ok(world.navigation.foot_clearance);
  // No resident runs on a model: they are the browser preview's organization, with no root Spawnfile.
  assert.equal(zip["Spawnfile"], undefined);
  assert.equal(saved.people.filter(p => zip["preview/organization/agents/" + p.id + "/Spawnfile"]).length, 6);
  assert.deepEqual(errors, []);
});
