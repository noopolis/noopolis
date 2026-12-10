import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import { unzipSync } from "fflate";
import { parse } from "yaml";
import { metropolisGrid } from "../cities/index.ts";
import { emptyWorkspace, type Society } from "@noopolis/model";
import { launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("the offline city editor saves daylight and weather independently and downloads the edited world", {
  skip: !driver, timeout: 25000,
}, async t => {
  const project: Society = metropolisGrid(1);
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true, reducedMotion: "reduce", acceptDownloads: true });
  const errors: string[] = [], remote: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", req => { if (/^https?:/.test(req.url())) remote.push(req.url()); });
  const url = new URL("../../../dist/offline.html", import.meta.url);
  url.search = new URLSearchParams({ page: "canvas", project: project.id }).toString();
  // The tick fields show with technical details on (Settings > General).
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] }, {},
    { "noopolis.preferences.v1": JSON.stringify({ showTechnical: true }) });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByRole("combobox", { name, exact: true });
  const session = page.getByRole("region", { name: "Session settings" });
  async function save() {
    await button("Apply and restart").click();
    await session.waitFor({ state: "hidden" });
  }
  await button("Edit live session").click();
  // A generated city draws its weather from the temperate climate.
  assert.equal(await field("Weather").inputValue(), "climate");
  assert.equal(await field("Day and night").inputValue(), "on");
  assert.equal(await page.getByLabel("Stop after (ticks)").inputValue(), ""); // no length: the city plays on, day after day
  await field("Weather").selectOption("off");
  await save();
  await page.reload();
  await button("Edit live session").click();
  assert.equal(await field("Day and night").inputValue(), "on");
  assert.equal(await field("Weather").inputValue(), "off");
  await field("Day and night").selectOption("off");
  await field("Weather").selectOption("weighted");
  await page.getByLabel("Chance of rain per forecast (%)").fill("88");
  await save();
  await page.reload();
  await button("Edit live session").click();
  assert.equal(await field("Day and night").inputValue(), "off");
  assert.equal(await field("Weather").inputValue(), "weighted");
  assert.equal(await page.getByLabel("Chance of rain per forecast (%)").inputValue(), "88");
  await button("Close session panel").click();
  const incoming = page.waitForEvent("download");
  await button("Export").click();
  const files = unzipSync(await readFile(await (await incoming).path()));
  const text = (name: string) => new TextDecoder().decode(files[name]);
  const settings = JSON.parse(text("live-session.json")), world = parse(text(settings.world));
  assert.equal(settings.ticks, 17280);
  assert.equal(settings.environment.daylight, false);
  assert.equal(settings.environment.weather.chance, 88);
  assert.equal(world.variables.daylight_light, undefined);
  assert.equal(world.variables.weather_chance.initial, .88);
  assert.deepEqual(errors, []);
  assert.deepEqual(remote, []);
});
