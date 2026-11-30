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
import { emptyWorkspace, STORAGE, type Society, type Workspace } from "@noopolis/model";
import type { RoadSection } from "../layout/street-path-types.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { streetContext } from "../layout/street-paths-context.ts";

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
  const project = canalMetropolis(2), { city } = must(streetContext(project)());
  const road = city.streetPaths.roads.find(section => section.id === "avenue/2/1");
  const walkway = city.streetPaths.walkways.find(section => section.id === "walk/sidewalk/-afu.0/-afu.8wa");
  assert.ok(road && walkway);
  must(project.liveSession).ticks = 18;
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-road-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const { chromium } = (await import(process.env.NOOPOLIS_PLAYWRIGHT ?? "playwright-core")) as typeof import("playwright-core");
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true, reducedMotion: "reduce", viewport: { width: 1240, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.addInitScript(({ key, workspace }: { key: string; workspace: Workspace }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
  }, { key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } });
  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  url.hash = "world";
  await page.goto(url.href);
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
  assert.ok(rows.some(row => row.sample.transit.some(trip => trip.agent === "relay-001" && trip.navigation === "detour")));
  assert.ok(rows.some(row => row.sample.occupancy["lockside-school"]?.includes("relay-001")));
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
  // At speed 4 the replay holds the closure for under a second, about one Playwright polling
  // interval on a slow runner, so record every tick the pane shows instead of sampling it.
  await page.waitForSelector('.orbit-pane[data-live-tick="0"]');
  const replay = await page.evaluateHandle(() => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane"), seen: string[] = [];
    const note = (): void => {
      const shown = String(pane?.dataset["liveTick"]) + ":" + String(pane?.dataset["closedRoads"]);
      if (seen.at(-1) !== shown) seen.push(shown);
    };
    note();
    if (pane) new MutationObserver(note).observe(pane, { attributeFilter: ["data-live-tick", "data-closed-roads"] });
    return seen;
  });
  await button("Play live simulation").click();
  await page.waitForSelector('.orbit-pane[data-live-tick="17"]');
  assert.deepEqual(await replay.jsonValue(), rows.map((_, tick) => tick + ":" + (tick >= 1 && tick <= held ? 1 : 0)));
  await button("Play live simulation").waitFor();
  await planView();
  const status = await toggle(road, true);
  await status.filter({ hasText: "next pass" }).waitFor();
  assert.equal(Number(await pane.getAttribute("data-live-tick")), 17);
  await button("Play live simulation").click();
  await page.waitForSelector('.orbit-pane[data-live-tick="0"][data-closed-roads="1"]');
  assert.doesNotMatch(String(await status.textContent()), /next pass/);
  await page.waitForSelector('.orbit-pane[data-live-tick="1"][data-closed-roads="1"]');
  assert.deepEqual(errors, []);
});
