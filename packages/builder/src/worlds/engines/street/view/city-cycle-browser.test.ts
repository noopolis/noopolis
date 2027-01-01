import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { promisify } from "node:util";
import { unzipSync } from "fflate";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { emptyWorkspace } from "@noopolis/model";
import { driver, launchChrome as launch } from "../../../../../scripts/chrome-driver.ts";
import { idleFor, installPacedClock, painted, playToTick } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";
import { downloadProjectZip, sessionDownload } from "../../../../../scripts/session-download-driver.ts";

// One row of the recorded session: the bodies and variables of a sample.
interface Sample { bodies: { id: string; passengers: unknown[]; lap: number }[]; variables: Record<string, number> }
test("the offline editor keeps an older city's empty bus on the street across dusk, pause and restart", { skip: !driver, timeout: 30000 }, async t => {
  const project = gridSociety(1, { layout: "metropolis" });
  assert.ok(project.liveSession);
  // Five-minute ticks carry 22 ticks from dusk into night; at 600x each one takes 500 ms.
  const session = { ...project.liveSession, startMinute: 1125, ticks: 22, simSecondsPerTick: 300, speed: 600 };
  delete session.publicTransport;
  project.liveSession = session;
  project.liveWeather = { mode: "scripted", pattern: ["sun", "rain"], interval: 3 };
  for (const person of project.people) person.trips = [];
  for (const person of project.people.slice(0, 2)) person.trips = [{ id: "evening-bus", from: "home-1", to: "north-press",
    departure: "18:50", minutes: 15, mode: "Bus", channels: [] }];
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({ offline: true, reducedMotion: "reduce", viewport: { width: 1120, height: 740 } });
  const page = await context.newPage(), errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await installPacedClock(page);
  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const pane = page.locator(".orbit-pane"), sky = page.locator(".live-sky");
  await page.waitForSelector('.orbit-pane[data-day-phase="dusk"][data-live-buses="1"]');
  const initial = await sky.textContent();
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("tab", { name: "Transit", exact: true }).click();
  const bus = page.locator("li[data-bus]");
  const lap = async (): Promise<string> => (await bus.locator("strong").textContent()) ?? "";
  const id = await bus.getAttribute("data-bus");
  assert.match(await lap(), /· Lap 1$/);
  assert.equal(await bus.locator(".activity-badge").textContent(), "0 aboard");
  assert.match((await bus.locator(".activity-row-sub").textContent()) ?? "", /Stop \d+/);
  // Night falls at tick 3, in rain until tick 6 and clear from tick 7. Clicking Pause once night shows lands a
  // tick or more late under load, past the rain; stepping to tick 3 pauses there.
  await playToTick(page, 3);
  await page.waitForSelector('.orbit-pane[data-live-tick="3"][data-day-phase="night"][data-live-buses="1"]');
  assert.match((await sky.textContent()) ?? "", /Night · (Rain|Drizzle)/);
  assert.equal(await bus.getAttribute("data-bus"), id);
  await page.locator('.live-dock[aria-busy="false"]').waitFor();
  const held = await pane.getAttribute("data-live-tick");
  // Floating panels sit over the render; mask them so only the paused city is compared. The activity sidebar is
  // glass over the canvas: under load Chrome composites it again a few seconds after the pause, with no new frame
  // or DOM change, and its control edges come out several colour levels apart.
  const overlays = page.locator(".world-hud, .live-mount, .live-panel, .v33-tools-host, .ui-tip, .view-picker, .add-wrap, .map-dock, .gesture-hint");
  const picture = () => page.locator("#orbit").screenshot({ mask: [overlays] });
  // Move the pointer off the play button so its hover tooltip does not fade in during the pause check.
  await page.mouse.move(0, 0);
  // The view draws the paused frame on its next animation frame; two frames later it is on screen.
  await painted(page);
  const rainy = await picture();
  // Longer than a playback step: a paused session schedules none.
  await idleFor(page, 1000);
  await painted(page);
  assert.equal(await pane.getAttribute("data-live-tick"), held);
  // Under load the compositor may round a colour one level differently; real motion moves far more.
  const changedPixels = async (a: Buffer, b: Buffer): Promise<number> => page.evaluate(async ([a, b]: [string, string]) => {
    const pixels = async (src: string): Promise<Uint8ClampedArray> => {
      const image = await createImageBitmap(await (await fetch(src)).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
      if (!context) throw new Error("No 2D canvas");
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height).data;
    };
    const [p, q] = await Promise.all([pixels(a), pixels(b)]);
    let n = 0;
    const off = (i: number): number => Math.max(...[0, 1, 2].map(c => Math.abs((p[i + c] ?? 0) - (q[i + c] ?? 0))));
    for (let i = 0; i < p.length; i += 4) if (off(i) > 2) n++;
    return n;
  }, [a, b].map(buffer => "data:image/png;base64," + buffer.toString("base64")) as [string, string]);
  assert.ok(await changedPixels(await picture(), rainy) <= 8, "The paused city does not change");
  await page.locator(".live-panel").getByRole("button", { name: "Reset session" }).click();
  await page.locator("#dialog").getByRole("button", { name: "Reset session" }).click();
  await page.waitForSelector('.orbit-pane[data-live-tick="0"][data-day-phase="dusk"][data-live-buses="1"]');
  assert.equal(await sky.textContent(), initial);
  assert.match(await lap(), /· Lap 1$/);
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-city-day-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const download = async (button: string, file: string): Promise<Buffer> => {
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: button, exact: true }).click();
    await (await pending).saveAs(path.join(dir, file));
    return readFile(path.join(dir, file));
  };
  await page.getByRole("tab", { name: "Systems", exact: true }).click();
  const expected = sessionDownload(await download("Download session", "browser-run"));
  const files = unzipSync(await downloadProjectZip(page, path.join(dir, "project.zip")));
  for (const [name, contents] of Object.entries(files)) {
    const local = path.join(dir, name);
    await mkdir(path.dirname(local), { recursive: true });
    await writeFile(local, contents);
  }
  await promisify(execFile)(process.execPath, ["preview/play.mjs", "--verify", "--record"], { cwd: dir });
  assert.equal(await readFile(path.join(dir, "session.jsonl"), "utf8"), expected.toString("utf8"));
  const samples = expected.toString().trim().split("\n").map(row => (JSON.parse(row) as { sample: Sample }).sample);
  assert.ok(samples.some(s => s.bodies.some(b => b.id === id && b.passengers.length === 2)));
  assert.ok(samples.at(-1)?.bodies.some(b => b.id === id && b.lap >= 2 && !b.passengers.length));
  assert.ok(samples.some(s => s.variables["daylight_light"] === 0 && (s.variables["weather_rain"] ?? 0) > .7));
  assert.deepEqual(errors, []);
});
