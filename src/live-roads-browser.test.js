import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { unzipSync, strFromU8 } from "fflate";
import { parse } from "yaml";
import { canalMetropolis } from "./canal-ward.js";
import { emptyWorkspace, STORAGE } from "./model.js";

test("a street can close and reopen without restarting, and the downloaded day reproduces both interventions", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 60000,
}, async t => {
  const project = canalMetropolis(2), section = "avenue/2/1";
  project.liveSession.ticks = 18;
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-road-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { chromium } = await import(process.env.NOOPOLIS_PLAYWRIGHT);
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true, reducedMotion: "reduce", viewport: { width: 1240, height: 800 } });
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.addInitScript(({ key, workspace }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
  }, { key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } });
  const url = new URL("../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  url.hash = "world";
  await page.goto(url.href);
  const button = name => page.getByRole("button", { name, exact: true });
  const pane = page.locator(".orbit-pane");
  await button("Roads").click();
  await page.getByRole("combobox", { name: "Road section" }).selectOption(section);
  await button("Close road").click();
  await page.waitForSelector('.orbit-pane[data-closed-roads="1"]');
  assert.equal(await pane.getAttribute("data-live-tick"), "0");
  await button("Play live simulation").click();
  await page.waitForFunction(() => Number(document.querySelector(".live-dock")?.dataset.liveTick) >= 5);
  await button("Pause live simulation").click();
  const held = Number(await page.locator(".live-dock").getAttribute("data-live-tick"));
  await button("Reopen road").click();
  await page.waitForSelector('.orbit-pane[data-closed-roads="0"]');
  assert.equal(Number(await pane.getAttribute("data-live-tick")), held);
  const changes = [{ tick: 1, section, closed: true }, { tick: held + 1, section, closed: false }];
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).societies[0], STORAGE);
  assert.deepEqual(stored.liveSession.roadChanges, changes);
  await button("Close road controls").click();
  await button("Show session activity").click();
  async function download(name) {
    const pending = page.waitForEvent("download");
    await button(name).click();
    return readFile(await (await pending).path());
  }
  const recording = await download("Download session");
  const files = unzipSync(await download("Export"));
  const settings = JSON.parse(strFromU8(files["live-session.json"]));
  assert.deepEqual(parse(strFromU8(files[settings.world])).navigation.changes, changes);
  const rows = recording.toString().trim().split("\n").map(row => JSON.parse(row));
  assert.deepEqual(rows.map(row => row.sample.closedSections ?? []),
    rows.map((_, tick) => tick >= 1 && tick <= held ? [section] : []));
  assert.ok(rows.some(row => row.sample.bodies.some(body => body.service && body.navigation === "blocked")));
  assert.ok(rows.slice(held + 1).some(row => row.sample.bodies.some(body => body.service && body.lap > 0)));
  for (const [name, bytes] of Object.entries(files)) {
    const local = path.join(dir, name);
    await mkdir(path.dirname(local), { recursive: true });
    await writeFile(local, bytes);
  }
  const run = (...args) => promisify(execFile)(process.execPath, args, { cwd: dir });
  await run("preview/play.mjs", "--verify", "--record", "--acts");
  assert.deepEqual(await readFile(path.join(dir, "session.jsonl")), recording);
  const { NOOPOLIS_LIVE_SPAWNFILE: spawn, NOOPOLIS_LIVE_SIMFILE: sim } = process.env;
  if (spawn && sim) {
    await run(spawn, "compile", ".", "--out", "cast");
    await run(sim, "run", settings.world, "--local", "--ticks", String(settings.ticks), "--run-id", "noopolis-live",
      "--acts", "session-acts.json", "--spawnfile-report", "cast/spawnfile-report.json", "--out", "native");
    const telemetry = JSON.parse(await readFile(path.join(dir, "native/telemetry.json"), "utf8"));
    assert.deepEqual(telemetry.samples, rows.map(row => row.sample));
  }
  await page.reload();
  await button("Show session activity").click();
  await page.getByLabel("Loop", { exact: true }).uncheck();
  await page.getByLabel("Speed").selectOption("4");
  await button("Close session panel").click();
  await button("Play live simulation").click();
  await page.waitForSelector('.orbit-pane[data-closed-roads="1"]');
  await page.waitForSelector('.orbit-pane[data-closed-roads="0"]');
  await page.waitForSelector('.orbit-pane[data-live-tick="17"]');
  await button("Play live simulation").waitFor();
  await button("Roads").click();
  await page.getByRole("combobox", { name: "Road section" }).selectOption(section);
  await button("Close road").click();
  const status = page.getByRole("region", { name: "Road controls" }).locator("output");
  await status.filter({ hasText: "next pass" }).waitFor();
  assert.equal(Number(await pane.getAttribute("data-live-tick")), 17);
  await button("Play live simulation").click();
  await page.waitForSelector('.orbit-pane[data-live-tick="0"][data-closed-roads="1"]');
  assert.doesNotMatch(await status.textContent(), /next pass/);
  await page.waitForSelector('.orbit-pane[data-live-tick="1"][data-closed-roads="1"]');
  assert.deepEqual(errors, []);
});
