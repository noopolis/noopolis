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
import { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import { emptyWorkspace, STORAGE, type Society } from "@noopolis/model";
import type { RoadSection } from "../layout/street-path-types.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { streetContext } from "../layout/street-paths-context.ts";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

// One line of a recorded session, as far as this test reads it.
interface Row {
  sample: {
    closedSections?: string[];
    transit: { agent: string; navigation?: string }[];
    occupancy: Record<string, string[] | undefined>;
    bodies: { service?: string; navigation?: string; lap?: number }[];
  };
}

test("clicking a street and a walkway changes their traffic in the editor, the download and the native run", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 60000,
}, async t => {
  const project = amsterdamGrid(2, { layout: "metropolis" });
  const walker = must(project.people.find(p => p.id === "pieter-de-vries"));
  for (const person of project.people) person.trips = [];
  walker.trips = [{ id: "walk-work", from: "home-de-vries", to: "zeedijk-press", departure: "08:00", minutes: 10, mode: "Walk", channels: [] }];
  project.liveSession = { ...project.liveSession, startMinute: 479.75, ticks: 18 };
  const { city } = must(streetContext(project)());
  const compiled = parse(must(liveSessionFiles(project, {})["preview/Simfile"])) as {
    navigation: { links: [number, number, string | undefined][] };
    routes: Record<string, { from: string; to: string; walk?: { via: [number, number][] } }>;
  };
  const walkVia = must(Object.values(compiled.routes).find(r => r.from === "home-de-vries" && r.to === "zeedijk-press")?.walk?.via);
  const edgeMap = new Map(compiled.navigation.links.map(([a, b, s]) => [`${a}/${b}`, s]));
  const walkSidewalkId = must(walkVia.slice(1).map(([, b], i) => edgeMap.get(`${must(walkVia[i])[1]}/${b}`)).find(s => s?.startsWith("walk/sidewalk/")));
  const road = city.streetPaths.roads.find(section => section.id === "avenue/2/1") ?? city.streetPaths.roads.find(s => !s.id.startsWith("terminal/"));
  const walkway = city.streetPaths.walkways.find(section => section.id === walkSidewalkId);
  assert.ok(road && walkway);
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-road-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true, reducedMotion: "reduce", viewport: { width: 1240, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", err => errors.push(err.message));
  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  url.hash = "world";
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const pane = page.locator(".orbit-pane");
  async function planView() {
    await button("Fit view").first().click();
    const plan = button("Street plan");
    if (await plan.getAttribute("aria-pressed") !== "true") await plan.click();
  }
  async function toggle(section: RoadSection, closed: boolean) {
    const kind = section.kind;
    await openIntervene(page);
    const tool = button("Close " + kind);
    if (await tool.getAttribute("aria-pressed") !== "true") await tool.click();
    const box = must(await pane.locator("#orbit").boundingBox());
    const camera = cityCamera(city.bounds, city.height, { yaw: 0, tilt: 0, zoom: 1, orbitPan: { x: 0, y: 0 } }, box.width, box.height, true);
    const first = must(section.points[0]), last = must(section.points.at(-1));
    const point = camera.project(first.map((n, i) => (n + (last[i] ?? 0)) / 2));
    const x = box.x + point.x, y = box.y + point.y;
    await page.mouse.move(x, y);
    await page.waitForFunction((id: string) => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["highlightedSection"] === id, section.id);
    await page.mouse.click(x, y);
    const status = page.getByLabel("Street edit status");
    await page.waitForFunction(({ cls, value }: { cls: string; value: string }) => document.querySelector(".orbit-pane")?.getAttribute(cls) === value,
      { cls: "data-closed-" + kind + "s", value: closed ? "1" : "0" });
    return status;
  }
  await planView();
  await toggle(road, true);
  await toggle(walkway, true);
  assert.equal(await pane.getAttribute("data-live-tick"), "0");
  await button("Play live simulation").click();
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= 5);
  await button("Pause live simulation").click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor();
  const held = Number(await page.locator(".live-dock").getAttribute("data-live-tick"));
  await toggle(road, false);
  await toggle(walkway, false);
  assert.equal(Number(await pane.getAttribute("data-live-tick")), held);
  const edits: [number, boolean][] = [[1, true], [held + 1, false]];
  const changes = edits.flatMap(([tick, closed]) =>
    [road, walkway].map(section => ({ tick, section: section.id, closed })));
  const stored = await page.evaluate((key: string): Society => JSON.parse(localStorage.getItem(key) ?? "null").societies[0], STORAGE);
  assert.deepEqual(stored.liveSession?.roadChanges, changes);
  await page.keyboard.press("Escape");
  await button("Show session activity").click();
  async function download(name: string) {
    const pending = page.waitForEvent("download");
    await button(name).click();
    return readFile(await (await pending).path());
  }
  const recording = await download("Download session");
  const files = unzipSync(await download("Export"));
  const settings: { world: string; ticks: number } = JSON.parse(strFromU8(must(files["live-session.json"])));
  assert.deepEqual(parse(strFromU8(must(files[settings.world]))).navigation.changes, changes);
  const rows: Row[] = recording.toString().trim().split("\n").map(row => JSON.parse(row));
  assert.deepEqual(rows.map(row => row.sample.closedSections ?? []),
    rows.map((_, tick) => tick >= 1 && tick <= held ? [road.id, walkway.id] : []));
  assert.ok(rows.some(row => row.sample.transit.some(trip => trip.agent === "pieter-de-vries" && trip.navigation === "detour")));
  assert.ok(rows.some(row => row.sample.occupancy["zeedijk-press"]?.includes("pieter-de-vries")));
  assert.ok(rows.some(row => row.sample.bodies.some(body => body.service && body.navigation === "blocked")));
  assert.ok(rows.slice(held + 1).some(row => row.sample.bodies.some(body => body.service && (body.lap ?? 0) > 0)));
  for (const [name, bytes] of Object.entries(files)) {
    const local = path.join(dir, name);
    await mkdir(path.dirname(local), { recursive: true });
    await writeFile(local, bytes);
  }
  const run = (...args: string[]) => promisify(execFile)(process.execPath, args, { cwd: dir });
  await run("preview/play.mjs", "--verify", "--record", "--acts");
  assert.deepEqual(await readFile(path.join(dir, "session.jsonl")), recording);
  const { NOOPOLIS_LIVE_SPAWNFILE: spawn, NOOPOLIS_LIVE_SIMFILE: sim } = process.env;
  if (spawn && sim) {
    await run(spawn, "compile", ".", "--out", "cast");
    await run(sim, "run", settings.world, "--local", "--ticks", String(settings.ticks), "--run-id", "noopolis-live",
      "--acts", "session-acts.json", "--spawnfile-report", "cast/spawnfile-report.json", "--out", "native");
    const telemetry: { samples: unknown } = JSON.parse(await readFile(path.join(dir, "native/telemetry.json"), "utf8"));
    assert.deepEqual(telemetry.samples, rows.map(row => row.sample));
  }
  await page.reload();
  await button("Show session activity").click();
  await page.getByLabel("Loop", { exact: true }).uncheck();
  await page.getByLabel("Speed").selectOption("4");
  await button("Close session panel").click();
  // At speed 4 a tick shows for under a second, about one Playwright polling interval on a slow runner, so record
  // every tick and closure the pane shows instead of sampling them.
  const record = () => page.evaluateHandle(() => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane"), seen: string[] = [];
    const note = (): void => {
      const shown = String(pane?.dataset["liveTick"]) + ":" + String(pane?.dataset["closedRoads"]);
      if (seen.at(-1) !== shown) seen.push(shown);
    };
    note();
    if (pane) new MutationObserver(note).observe(pane, { attributeFilter: ["data-live-tick", "data-closed-roads"] });
    return seen;
  });
  await page.waitForSelector('.orbit-pane[data-live-tick="0"]');
  const replay = await record();
  await button("Play live simulation").click();
  await page.waitForSelector('.orbit-pane[data-live-tick="17"]');
  assert.deepEqual(await replay.jsonValue(), rows.map((_, tick) => tick + ":" + (tick >= 1 && tick <= held ? 1 : 0)));
  await button("Play live simulation").waitFor();
  await planView();
  const status = await toggle(road, true);
  await status.filter({ hasText: "next pass" }).waitFor();
  assert.equal(Number(await pane.getAttribute("data-live-tick")), 17);
  const restart = await record();
  await button("Play live simulation").click();
  await page.waitForSelector('.orbit-pane[data-live-tick="1"][data-closed-roads="1"]');
  const restarted = await restart.jsonValue();
  assert.ok(restarted.indexOf("0:1") > 0 && restarted.indexOf("0:1") < restarted.indexOf("1:1"), restarted.join(" "));
  assert.doesNotMatch(String(await status.textContent()), /next pass/);
  assert.deepEqual(errors, []);
});
