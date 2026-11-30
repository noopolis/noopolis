import { openPlaceFinder } from "../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { promisify } from "node:util";
import { unzipSync, strFromU8 } from "fflate";
import { parse } from "yaml";
import { canalMetropolis } from "../presets/index.js";
import { emptyWorkspace, STORAGE } from "@noopolis/model";

test("a city can install a bus fleet, change rail, download its running day and remove the stations", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 65000,
}, async t => {
  const project = canalMetropolis(2);
  project.liveSession.publicTransport = {};
  project.liveSession.ticks = 80;
  const { chromium } = await import(process.env.NOOPOLIS_PLAYWRIGHT);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true, viewport: { width: 1360, height: 900 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(({ key, state }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state));
  }, { key: STORAGE, state: { ...emptyWorkspace(), active: project.id, societies: [project] } });
  const url = new URL("../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas"); url.searchParams.set("project", project.id); url.hash = "world";
  await page.goto(url.href);
  const button = name => page.getByRole("button", { name, exact: true });
  const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)).societies[0].liveSession.publicTransport, STORAGE);
  const counts = async (buses, trains, trams) => {
    await page.locator(`.city-pane[data-live-buses="${buses}"][data-live-trains="${trains}"][data-live-trams="${trams}"]`).waitFor();
    const places = await openPlaceFinder(page);
    for (const [mode, count] of [["Bus", buses], ["Train", trains], ["Tram", trams]]) {
      const stations = places.getByRole("option", { name: mode + " station", exact: true });
      assert.equal(await stations.count(), count > 0 ? 1 : 0);
    }
    await places.getByRole("button", { name: "Close finder" }).click();
  };
  async function configure(buses, rail) {
    await button("Edit live session").click();
    await page.getByLabel("City buses").setChecked(buses > 0);
    if (buses) await page.getByLabel("Buses in service").fill(String(buses));
    await page.getByRole("combobox", { name: "Rail service", exact: true }).selectOption(rail);
    await button("Apply and restart").click();
    await page.getByRole("region", { name: "Session settings" }).waitFor({state:"hidden"});
    await counts(buses, Number(rail === "train"), Number(rail === "tram"));
  }
  await counts(0, 0, 0);
  await configure(2, "train");
  assert.deepEqual(await stored(), { buses: { count: 2 }, rail: { mode: "train" } });
  await page.reload();
  await counts(2, 1, 0);
  await configure(1, "tram");
  const pause = button("Pause live simulation");
  if (await pause.isVisible()) await pause.click();
  await button("Show session activity").click();
  await button("Restart").click();
  await page.locator('.live-dock[data-live-tick="0"]').waitFor();
  for (const [selector, name] of [[".live-buses", "Bus"], [".live-trams", "Tram"]]) {
    const list = page.locator(selector);
    await list.locator("summary").click();
    assert.match(await list.innerText(), new RegExp(name + " station · Layover, departs in "));
  }
  const download = async name => {
    const saved = page.waitForEvent("download");
    await button(name).click();
    return readFile(await (await saved).path());
  };
  const day = await download("Download session");
  const zip = unzipSync(await download("Export"));
  const settings = JSON.parse(strFromU8(zip["live-session.json"]));
  assert.deepEqual(settings.publicTransport, await stored());
  const world = parse(strFromU8(zip[settings.world]));
  const rows = day.toString().trim().split("\n").map(JSON.parse);
  const vehicles = Object.entries(world.bodies).filter(([, body]) => body.service);
  assert.equal(vehicles.length, 2);
  for (const [id, { service }] of vehicles) {
    const { terminal, stops } = world.services[service.line];
    const dwell = stops.find(stop => stop.id === terminal).dwell_ticks;
    const fleet = rows.map(row => row.sample.bodies.find(body => body.id === id));
    const arrival = fleet.findIndex(body => body.stop === terminal && body.lap === 1);
    assert.ok(arrival > 0, id + " returns after a full lap");
    assert.equal(fleet[arrival].layoverUntil, arrival + dwell);
    assert.deepEqual(fleet[arrival + dwell - 1].at, fleet[arrival].at);
    assert.ok(fleet.slice(arrival + dwell).some(body => !body.stop));
  }
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-transit-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  for (const [name, bytes] of Object.entries(zip)) {
    const file = path.join(dir, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
  const run = (...args) => promisify(execFile)(process.execPath, args, { cwd: dir });
  await run("preview/play.mjs", "--verify", "--record", "--acts");
  assert.deepEqual(await readFile(path.join(dir, "session.jsonl")), day);
  const { NOOPOLIS_LIVE_SPAWNFILE: spawn, NOOPOLIS_LIVE_SIMFILE: sim } = process.env;
  if (spawn && sim) {
    await run(spawn, "compile", ".", "--out", "cast");
    await run(sim, "run", settings.world, "--local", "--ticks", String(settings.ticks), "--run-id", "noopolis-live",
      "--acts", "session-acts.json", "--spawnfile-report", "cast/spawnfile-report.json", "--out", "native");
    assert.deepEqual(JSON.parse(await readFile(path.join(dir, "native/telemetry.json"), "utf8")).samples, rows.map(row => row.sample));
  }
  await button("Close session panel").click();
  await configure(0, "");
  await page.reload();
  await counts(0, 0, 0);
  assert.deepEqual(await stored(), {});
  assert.deepEqual(errors, []);
});
