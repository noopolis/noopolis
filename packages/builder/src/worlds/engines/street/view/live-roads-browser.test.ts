// @ts-nocheck
import { openIntervene } from "../../../../../scripts/world-toolbox-driver.ts";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { promisify } from "node:util";
import { unzipSync, strFromU8 } from "fflate";
import { parse } from "yaml";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import { emptyWorkspace, STORAGE } from "@noopolis/model";
import { streetContext } from "./street-paths-context.ts";

test("clicking a street and a walkway changes their traffic in the editor, the download and the native run", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 60000,
}, async t => {
  const project = canalMetropolis(2), { city } = streetContext(project)();
  const road = city.streetPaths.roads.find(section => section.id === "avenue/2/1");
  const walkway = city.streetPaths.walkways.find(section => section.id === "walk/sidewalk/-afu.0/-afu.8wa");
  assert.ok(road && walkway);
  project.liveSession.ticks = 18;
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-road-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const { chromium } = await import(process.env.NOOPOLIS_PLAYWRIGHT);
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true, reducedMotion: "reduce", viewport: { width: 1240, height: 800 } });
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.addInitScript(({ key, workspace }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
  }, { key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } });
  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  url.hash = "world";
  await page.goto(url.href);
  const button = name => page.getByRole("button", { name, exact: true });
  const pane = page.locator(".orbit-pane");
  async function planView() {
    await button("Fit view").first().click();
    const plan = button("Street plan");
    if (await plan.getAttribute("aria-pressed") !== "true") await plan.click();
  }
  async function toggle(section, closed) {
    const kind = section.kind;
    await openIntervene(page);
    const tool = button("Close " + kind);
    if (await tool.getAttribute("aria-pressed") !== "true") await tool.click();
    const box = await pane.locator("#orbit").boundingBox();
    const camera = cityCamera(city.bounds, city.height, { zoom: 1, orbitPan: { x: 0, y: 0 } }, box.width, box.height, true);
    const first = section.points[0], last = section.points.at(-1);
    const point = camera.project(first.map((n, i) => (n + last[i]) / 2));
    const x = box.x + point.x, y = box.y + point.y;
    await page.mouse.move(x, y);
    await page.waitForFunction(id => document.querySelector(".orbit-pane")?.dataset.highlightedSection === id, section.id);
    await page.mouse.click(x, y);
    const status = page.getByLabel("Street edit status");
    await page.waitForFunction(({ cls, value }) => document.querySelector(".orbit-pane")?.getAttribute(cls) === value,
      { cls: "data-closed-" + kind + "s", value: closed ? "1" : "0" });
    return status;
  }
  await planView();
  await toggle(road, true);
  await toggle(walkway, true);
  assert.equal(await pane.getAttribute("data-live-tick"), "0");
  await button("Play live simulation").click();
  await page.waitForFunction(() => Number(document.querySelector(".live-dock")?.dataset.liveTick) >= 5);
  await button("Pause live simulation").click();
  const held = Number(await page.locator(".live-dock").getAttribute("data-live-tick"));
  await toggle(road, false);
  await toggle(walkway, false);
  assert.equal(Number(await pane.getAttribute("data-live-tick")), held);
  const changes = [[1, true], [held + 1, false]].flatMap(([tick, closed]) =>
    [road, walkway].map(section => ({ tick, section: section.id, closed })));
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).societies[0], STORAGE);
  assert.deepEqual(stored.liveSession.roadChanges, changes);
  await page.keyboard.press("Escape");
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
    rows.map((_, tick) => tick >= 1 && tick <= held ? [road.id, walkway.id] : []));
  assert.ok(rows.some(row => row.sample.transit.some(trip => trip.agent === "relay-001" && trip.navigation === "detour")));
  assert.ok(rows.some(row => row.sample.occupancy["lockside-school"]?.includes("relay-001")));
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
  await planView();
  const status = await toggle(road, true);
  await status.filter({ hasText: "next pass" }).waitFor();
  assert.equal(Number(await pane.getAttribute("data-live-tick")), 17);
  await button("Play live simulation").click();
  await page.waitForSelector('.orbit-pane[data-live-tick="0"][data-closed-roads="1"]');
  assert.doesNotMatch(await status.textContent(), /next pass/);
  await page.waitForSelector('.orbit-pane[data-live-tick="1"][data-closed-roads="1"]');
  assert.deepEqual(errors, []);
});
