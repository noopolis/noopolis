import { openIntervene, planProjector } from "../../../../../scripts/world-toolbox-driver.ts";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { promisify } from "node:util";
import { unzipSync, strFromU8 } from "fflate";
import { parse } from "yaml";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { emptyWorkspace, STORAGE, type Society } from "@noopolis/model";
import type { RoadSection } from "../layout/street-path-types.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { streetContext } from "../layout/street-paths-context.ts";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { playToTick } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";
import { downloadProjectZip, sessionDownload } from "../../../../../scripts/session-download-driver.ts";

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
  const project = gridSociety(2, { layout: "metropolis" });
  const walker = must(project.people.find(p => p.id === "mina-lin"));
  for (const person of project.people) person.trips = [];
  walker.trips = [{ id: "walk-work", from: "home-1", to: "north-school", departure: "08:00", minutes: 10, mode: "Walk", channels: [] }];
  project.liveSession = { ...project.liveSession, startMinute: 479.75, ticks: 18 };
  const { city } = must(streetContext(project)());
  const compiled = parse(must(liveSessionFiles(project, {})["preview/Simfile"])) as {
    navigation: { links: [number, number, string | undefined][] };
    routes: Record<string, { from: string; to: string; walk?: { via: [number, number][] } }>;
    services: Record<string, { mode: string; stops: { via?: [number, number][] }[] }>;
  };
  const walkVia = must(Object.values(compiled.routes).find(r => r.from === "home-1" && r.to === "north-school")?.walk?.via);
  const edgeMap = new Map(compiled.navigation.links.map(([a, b, s]) => [`${a}/${b}`, s]));
  const sidewalkIds = walkVia.slice(1).map(([, b], i) => edgeMap.get(`${must(walkVia[i])[1]}/${b}`)).filter(s => s?.startsWith("walk/sidewalk/"));
  // The first street the bus drives out of its terminal: closing it holds the bus.
  const busVia = must(Object.values(compiled.services).find(service => service.mode === "bus")?.stops[0]?.via);
  const busRoad = busVia.slice(1).map(([, b], i) => edgeMap.get(`${must(busVia[i])[1]}/${b}`)).find(id => id && !id.startsWith("terminal/"));
  const road = city.streetPaths.roads.find(section => section.id === busRoad);
  const sidewalks = sidewalkIds.map(id => city.streetPaths.walkways.find(section => section.id === id)).filter(section => section !== undefined);
  assert.ok(road && sidewalks.length);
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
  // Where on screen to point at a section: the point nearest its middle that the world toolbox and other panels
  // leave uncovered.
  async function spotOf(section: RoadSection): Promise<[number, number] | undefined> {
    const project = await planProjector(pane);
    const first = must(section.points[0]), last = must(section.points.at(-1));
    const screen = (t: number) => project(first.map((n, i) => n + ((last[i] ?? 0) - n) * t));
    const spots = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9].map(screen);
    const open = await page.evaluate((points) => points.findIndex(([px, py]) => !!document.elementFromPoint(px, py)?.closest(".orbit-space")), spots);
    return spots[open];
  }
  async function toggle(section: RoadSection, closed: boolean) {
    const kind = section.kind;
    await openIntervene(page);
    const tool = button("Close " + kind);
    if (await tool.getAttribute("aria-pressed") !== "true") await tool.click();
    const [x, y] = must(await spotOf(section));
    await page.mouse.move(x, y);
    await page.waitForFunction((id: string) => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["highlightedSection"] === id, section.id);
    await page.mouse.click(x, y);
    const status = page.getByLabel("Street edit status");
    await page.waitForFunction(({ cls, value }: { cls: string; value: string }) => document.querySelector(".orbit-pane")?.getAttribute(cls) === value,
      { cls: "data-closed-" + kind + "s", value: closed ? "1" : "0" });
    return status;
  }
  await planView();
  await openIntervene(page);
  // The world toolbox covers the west of the plan, where the walk starts: drag the plan east to clear it.
  const canvas = must(await pane.locator("#orbit").boundingBox());
  await page.mouse.move(canvas.x + canvas.width * 0.6, canvas.y + canvas.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width * 0.6 + 260, canvas.y + canvas.height * 0.4, { steps: 8 });
  await page.mouse.up();
  // A sidewalk past the front door, so the walk can go round it; the front door's own sidewalk has no way round.
  let walkway: RoadSection | undefined;
  for (const section of sidewalks.slice(1)) if (!walkway && await spotOf(section)) walkway = section;
  assert.ok(walkway, "a sidewalk on the walk to school is in view");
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
  await page.getByRole("tab", { name: "Systems", exact: true }).click();
  const recording = sessionDownload(await download("Download session"));
  const files = unzipSync(await downloadProjectZip(page));
  const settings: { world: string; ticks: number } = JSON.parse(strFromU8(must(files["live-session.json"])));
  assert.deepEqual(parse(strFromU8(must(files[settings.world]))).navigation.changes, changes);
  const rows: Row[] = recording.toString().trim().split("\n").map(row => JSON.parse(row));
  assert.deepEqual(rows.map(row => row.sample.closedSections ?? []),
    rows.map((_, tick) => tick >= 1 && tick <= held ? [road.id, walkway.id] : []));
  assert.ok(rows.some(row => row.sample.transit.some(trip => trip.agent === "mina-lin" && trip.navigation === "detour")));
  assert.ok(rows.some(row => row.sample.occupancy["north-school"]?.includes("mina-lin")));
  // A grid street always has a way round, so the bus line detours while its street is closed.
  assert.ok(rows.slice(1, held + 1).some(row => row.sample.bodies.some(body => body.service && body.navigation === "detour")));
  assert.ok(rows.slice(held + 1).some(row => row.sample.bodies.some(body => body.service && (body.lap ?? 0) > 0)));
  for (const [name, bytes] of Object.entries(files)) {
    const local = path.join(dir, name);
    await mkdir(path.dirname(local), { recursive: true });
    await writeFile(local, bytes);
  }
  const run = (...args: string[]) => promisify(execFile)(process.execPath, args, { cwd: dir });
  await run("preview/play.mjs", "--verify", "--record", "--acts");
  assert.equal(await readFile(path.join(dir, "session.jsonl"), "utf8"), recording.toString("utf8"));
  const { NOOPOLIS_LIVE_SPAWNFILE: spawn, NOOPOLIS_LIVE_SIMFILE: sim } = process.env;
  if (spawn && sim) {
    await run(spawn, "compile", ".", "--out", "cast");
    await run(sim, "run", settings.world, "--local", "--ticks", String(settings.ticks), "--run-id", "noopolis-live",
      "--acts", "session-acts.json", "--spawnfile-report", "cast/spawnfile-report.json", "--out", "native");
    const telemetry: { samples: unknown } = JSON.parse(await readFile(path.join(dir, "native/telemetry.json"), "utf8"));
    assert.deepEqual(telemetry.samples, rows.map(row => row.sample));
  }
  await page.reload();
  await page.locator('.orbit-pane[data-live-tick="' + held + '"]').waitFor();
  await button("Show session activity").click();
  await button("Reset session").click();
  await page.getByRole("dialog", { name: "Reset session?" }).getByRole("button", { name: "Reset session" }).click();
  await page.getByRole("region", { name: "Session activity" }).getByRole("radio", { name: /^10×/ }).click();
  await button("Close session panel").click();
  // At speed 10 a tick shows for under a second, about one Playwright polling interval on a slow runner, so record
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
  // Tick by tick, so the pane shows each one however slowly it draws; the last tick ends the session by itself.
  await playToTick(page, 16, 500);
  await button("Play live simulation").click();
  await page.waitForSelector('.orbit-pane[data-live-tick="17"]');
  assert.deepEqual(await replay.jsonValue(), rows.map((_, tick) => tick + ":" + (tick >= 1 && tick <= held ? 1 : 0)));
  await button("Play live simulation").waitFor();
  await planView();
  const status = await toggle(road, true);
  await status.filter({ hasText: "next pass" }).waitFor();
  assert.equal(Number(await pane.getAttribute("data-live-tick")), 17);
  const restart = await record();
  await playToTick(page, 1, 500);
  const restarted = await restart.jsonValue();
  assert.ok(restarted.indexOf("0:1") > 0 && restarted.indexOf("0:1") < restarted.indexOf("1:1"), restarted.join(" "));
  assert.doesNotMatch(String(await status.textContent()), /next pass/);
  assert.deepEqual(errors, []);
});
