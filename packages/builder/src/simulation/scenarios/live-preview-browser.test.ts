import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { promisify } from "node:util";
import { unzipSync } from "fflate";
import { cityLimit, launchChrome } from "../../../scripts/chrome-driver.ts";
import { idleFor, installPacedClock, playToTick } from "../../../scripts/time-driver.ts";
import { downloadProjectZip, sessionDownload } from "../../../scripts/session-download-driver.ts";
import { openWithWorkspace, technicalDetails } from "../../../scripts/workspace-driver.ts";
import { emptyWorkspace } from "@noopolis/model";
import { pressShiftProject } from "../catalog/press-shift-test-support.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const exec = promisify(execFile);

interface SessionRow {
  sample: { variables: Record<string, number>; occupancy: Record<string, string[]> };
  messages: { text: string }[];
  events: unknown[];
}

test("offline World plays, records, edits and ends the same project that it downloads", { skip: !driver, timeout: cityLimit(120_000) }, async t => {
  const userDir = process.env.NOOPOLIS_LIVE_PROOF;
  const dir = userDir || await mkdtemp(path.join(tmpdir(), "noopolis-browser-session-"));
  await mkdir(dir, { recursive: true });
  if (!userDir) t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1250, height: 850 }, offline: true, acceptDownloads: true });
  const page = await context.newPage(), errors: string[] = [], remote: string[] = [];
  page.on("pageerror", err => errors.push(err.message));
  page.on("request", req => { if (/^https?:/.test(req.url())) remote.push(req.url()); });
  await installPacedClock(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  // Press shift, the two-agent Amsterdam newsroom, as the Library made it, saved and opened in the World. The tick fields
  // show with technical details on (Settings > General).
  const design = pressShiftProject(), url = new URL("../../../dist/offline.html", import.meta.url);
  url.search = new URLSearchParams({ page: "canvas", project: design.id }).toString();
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: design.id, societies: [design] }, {}, technicalDetails);
  const dock = page.locator(".live-dock");
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset.liveTick) >= 1);
  // The world pane draws the frame after the dock shows its tick.
  const pane = page.locator("[data-pane=world] .orbit-pane");
  await page.locator("[data-pane=world] .orbit-pane[data-live]").waitFor();
  assert.equal(await pane.getAttribute("data-live"), "weather");
  await button("Pause live simulation").click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor();
  const held = await dock.getAttribute("data-live-tick");
  const picture = () => page.locator("#orbit").screenshot();
  // Longer than a playback step: a paused session schedules none.
  await idleFor(page, 1000);
  assert.equal(await dock.getAttribute("data-live-tick"), held);
  await button("Show session activity").click();
  async function download(name: string, filename: string): Promise<Buffer> {
    const promise = page.waitForEvent("download");
    await button(name).click();
    const saved = await promise;
    await saved.saveAs(path.join(dir, filename));
    return readFile(path.join(dir, filename));
  }
  await page.getByRole("tab", { name: "Systems", exact: true }).click();
  const browserRows = sessionDownload(await download("Download session", "press-shift-run.zip"));
  const bytes = await downloadProjectZip(page, path.join(dir, "press-shift.zip"));
  const files = unzipSync(bytes), project = path.join(dir, "project");
  for (const [filename, body] of Object.entries(files)) {
    const to = path.join(project, filename);
    await mkdir(path.dirname(to), { recursive: true });
    await writeFile(to, body);
  }
  const rows = browserRows.toString().trim().split("\n").map(s => JSON.parse(s) as SessionRow);
  assert.equal(rows.length, 30);
  assert.equal(rows[8]?.sample.variables.printed, 1);
  assert.equal(rows[9]?.messages[0]?.text, "Rain at the desk. Keep the bundles under cover.");
  await exec(process.execPath, ["preview/play.mjs", "--verify", "--record", "--acts"], { cwd: project });
  assert.equal(await readFile(path.join(project, "session.jsonl"), "utf8"), browserRows.toString("utf8"));
  await exec(process.execPath, ["--test", "checks/project.test.mjs"], { cwd: project });
  if (process.env.NOOPOLIS_LIVE_SPAWNFILE && process.env.NOOPOLIS_LIVE_SIMFILE) {
    const native = await mkdtemp(path.join(dir, "native-"));
    await exec(process.execPath, [process.env.NOOPOLIS_LIVE_SPAWNFILE, "compile", ".", "--out", path.join(native, "cast")], { cwd: project });
    const out = path.join(native, "world");
    await exec(process.execPath, [process.env.NOOPOLIS_LIVE_SIMFILE, "run", "Simfile", "--local", "--ticks", String(rows.length),
      "--run-id", "noopolis-live", "--acts", "session-acts.json", "--spawnfile-report", path.join(native, "cast/spawnfile-report.json"), "--out", out], { cwd: project });
    assert.deepEqual((JSON.parse(await readFile(path.join(out, "telemetry.json"), "utf8")) as { samples: unknown }).samples, rows.map(row => row.sample));
    const ledger = (await readFile(path.join(out, "ledger.jsonl"), "utf8")).trim().split("\n").map(s => JSON.parse(s) as unknown);
    assert.deepEqual(ledger, rows.flatMap(row => row.events));
  }
  await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio", { name: /^60×/ }).click();
  await button("Close session panel").click();
  // At 60x a 15 s tick comes every 250 ms, faster than a loaded runner can see the rain (ticks 8 to 11) and
  // click Pause.
  await playToTick(page, 8, 250);
  assert.match(await page.locator(".live-world-status").innerText(), /rain/);
  const storm = await picture();
  assert.ok(storm.length > 1500);
  if (userDir) await page.screenshot({ path: path.join(dir, "newsroom-rain.png") });
  await button("Edit live session").click();
  const originalWorld = await page.locator("#orbit").elementHandle();
  await page.getByText("Travel times", { exact: true }).click();
  await page.getByLabel("Copy desk to Print works (ticks)").fill("11");
  await page.getByLabel("Weather", { exact: true }).selectOption("weighted");
  await page.getByLabel("Chance of rain per forecast (%)").fill("0");
  await button("Apply and restart").click();
  await page.getByRole("region", { name: "Session settings" }).waitFor({ state: "hidden" });
  assert.ok(await originalWorld.evaluate(node => node.isConnected), "A timing edit must preserve the world camera");
  await page.locator('.live-dock[aria-busy="false"]').waitFor();
  await button("Pause live simulation").click();
  await button("Show session activity").click();
  await page.getByRole("tab", { name: "Systems", exact: true }).click();
  const edited = sessionDownload(await download("Download session", "edited-session"));
  const editedRows = edited.toString().trim().split("\n").map(s => JSON.parse(s) as SessionRow);
  assert.deepEqual(editedRows[13]?.sample.occupancy.press, ["kit"]);
  assert.ok(editedRows.every(r => r.sample.variables.printed === 0 && r.sample.variables.weather_rain === 0));
  assert.notDeepEqual(await picture(), storm);
  await button("Edit live session").click();
  await page.getByLabel("Stop after (ticks)").fill("4");
  await button("Apply and restart").click();
  await page.getByRole("region", { name: "Session settings" }).waitFor({ state: "hidden" });
  await page.locator('.live-dock[aria-busy="false"]').waitFor();
  // Apply plays the new session, which stops at its end instead of looping.
  await button("Play live simulation").waitFor();
  assert.equal(await dock.getAttribute("data-live-tick"), "3");
  await page.reload();
  await button("Edit live session").click();
  assert.equal(await page.getByLabel("Stop after (ticks)").inputValue(), "4");
  const mode = page.getByLabel("Agent decisions", { exact: true });
  const actionChance = page.getByLabel("Chance of taking each scripted action (%)");
  await mode.selectOption("weighted");
  await actionChance.fill("0");
  for (const nextMode of ["scripted", "weighted"]) {
    await button("Apply and restart").click();
    await page.getByRole("region", { name: "Session settings" }).waitFor({ state: "hidden" });
    await button("Edit live session").click();
    await mode.selectOption(nextMode);
  }
  assert.equal(await actionChance.inputValue(), "0");
  await page.setViewportSize({ width: 390, height: 800 });
  const popup = await page.locator(".live-panel").boundingBox();
  assert.ok(popup && popup.x >= 0 && popup.x + popup.width <= 390);
  assert.deepEqual(errors, []);
  assert.deepEqual(remote, []);
});
