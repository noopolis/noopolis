import { openPlaceFinder } from "../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { promisify } from "node:util";
import { unzipSync, strFromU8 } from "fflate";
import { parse } from "yaml";
import { metropolisGrid } from "../cities/index.ts";
import { emptyWorkspace, STORAGE, type Society } from "@noopolis/model";
import type { SimBody } from "../live/index.ts";
import { must } from "../world/world-test-support.ts";
import { launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { downloadProjectZip, sessionDownload } from "../../../scripts/session-download-driver.ts";

// The exported world parts this test reads.
interface ExportedWorld {
  bodies: Record<string, { service?: { line: string } }>;
  services: Record<string, { terminal: string; stops: { id: string; dwell_ticks: number }[] }>;
}
// A recorded session row and the bus fields it carries.
interface Bus extends SimBody { lap?: number; layoverUntil?: number }
interface SessionRow { sample: { bodies: Bus[] } }

test("a city can install a bus fleet, change rail, download its running day and remove the stations", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 65000,
}, async t => {
  const project: Society = metropolisGrid(2), session = must(project.liveSession);
  session.publicTransport = {};
  session.ticks = 80;
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true, viewport: { width: 1360, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = new URL("../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas"); url.searchParams.set("project", project.id); url.hash = "world";
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const stored = () => page.evaluate((key: string): unknown => JSON.parse(localStorage.getItem(key) ?? "null").societies[0].liveSession.publicTransport, STORAGE);
  const counts = async (buses: number, trains: number, trams: number) => {
    await page.locator(`.city-pane[data-live-buses="${buses}"][data-live-trains="${trains}"][data-live-trams="${trams}"]`).waitFor();
    const places = await openPlaceFinder(page);
    for (const [mode, count] of [["Bus", buses], ["Train", trains], ["Tram", trams]] as const) {
      const stations = places.getByRole("option", { name: mode + " station", exact: true });
      assert.equal(await stations.count(), count > 0 ? 1 : 0);
    }
    await places.getByRole("button", { name: "Close finder" }).click();
  };
  async function configure(buses: number, rail: string) {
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
  await button("Reset session").click();
  await page.locator("#dialog").getByRole("button", { name: "Reset session" }).click();
  await page.locator('.live-dock[data-live-tick="0"]').waitFor();
  await page.getByRole("tab", { name: "Transit", exact: true }).click();
  for (const name of ["Bus", "Tram"]) {
    const list = page.getByRole("region", { name: name + " service", exact: true });
    assert.match(await list.innerText(), new RegExp(name + " station · Layover, departs in "));
  }
  const download = async (name: string) => {
    const saved = page.waitForEvent("download");
    await button(name).click();
    return readFile(await (await saved).path());
  };
  await page.getByRole("tab", { name: "Systems", exact: true }).click();
  const day = sessionDownload(await download("Download session"));
  const zip = unzipSync(await downloadProjectZip(page));
  const settings: { publicTransport: unknown; world: string; ticks: number } = JSON.parse(strFromU8(must(zip["live-session.json"])));
  assert.deepEqual(settings.publicTransport, await stored());
  const world: ExportedWorld = parse(strFromU8(must(zip[settings.world])));
  const rows = day.toString().trim().split("\n").map((line): SessionRow => JSON.parse(line));
  const vehicles = Object.entries(world.bodies).flatMap(([id, body]) => body.service ? [{ id, service: body.service }] : []);
  assert.equal(vehicles.length, 2);
  for (const { id, service } of vehicles) {
    const { terminal, stops } = must(world.services[service.line]);
    const dwell = must(stops.find(stop => stop.id === terminal)).dwell_ticks;
    const fleet = rows.map(row => row.sample.bodies.find(body => body.id === id));
    const arrival = fleet.findIndex(body => must(body).stop === terminal && must(body).lap === 1);
    assert.ok(arrival > 0, id + " returns after a full lap");
    assert.equal(must(fleet[arrival]).layoverUntil, arrival + dwell);
    assert.deepEqual(must(fleet[arrival + dwell - 1]).at, must(fleet[arrival]).at);
    assert.ok(fleet.slice(arrival + dwell).some(body => !must(body).stop));
  }
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-transit-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  for (const [name, bytes] of Object.entries(zip)) {
    const file = path.join(dir, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
  const run = (...args: string[]) => promisify(execFile)(process.execPath, args, { cwd: dir });
  await run("preview/play.mjs", "--verify", "--record", "--acts");
  assert.equal(await readFile(path.join(dir, "session.jsonl"), "utf8"), day.toString("utf8"));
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
