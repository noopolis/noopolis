import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Browser } from "playwright-core";
import { test } from "vitest";
import { promisify } from "node:util";
import { unzipSync } from "fflate";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { emptyWorkspace, STORAGE } from "@noopolis/model";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const launch = async (): Promise<Browser> => {
  const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
  return chromium.launch({ headless: true, channel: "chrome" });
};

// One row of the recorded session: the bodies and variables of a sample.
interface Sample { bodies: { id: string; passengers: unknown[]; lap: number }[]; variables: Record<string, number> }
test("the offline editor keeps an older city's empty bus on the street across dusk, pause and restart", { skip: !driver, timeout: 30000 }, async t => {
  const project = canalMetropolis(1);
  assert.ok(project.liveSession);
  const session = { ...project.liveSession, startMinute: 1125, ticks: 22 };
  delete session.publicTransport;
  project.liveSession = session;
  project.liveWeather = { mode: "scripted", pattern: ["sun", "rain"], interval: 3 };
  for (const person of project.people) person.trips = [{ id: "evening-bus", from: "home-alder", to: "lockside-works",
    departure: "18:50", minutes: 15, mode: "Bus", channels: [] }];
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({ offline: true, reducedMotion: "reduce", viewport: { width: 1120, height: 740 } });
  const page = await context.newPage(), errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(({ key, workspace }) => localStorage.setItem(key, JSON.stringify(workspace)), {
    key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] },
  });
  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  await page.goto(url.href);
  const pane = page.locator(".orbit-pane"), sky = page.locator(".live-sky");
  await page.waitForSelector('.orbit-pane[data-day-phase="dusk"][data-live-buses="1"]');
  const initial = await sky.textContent();
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.locator(".live-buses summary").click();
  const bus = page.locator(".live-buses li");
  const id = await bus.getAttribute("data-bus");
  assert.match((await bus.textContent()) ?? "", /Lap 1.*Stop \d+.*0 aboard/);
  await page.getByRole("button", { name: "Play live simulation" }).click();
  await page.waitForSelector('.orbit-pane[data-day-phase="night"][data-live-buses="1"]');
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  assert.match((await sky.textContent()) ?? "", /Night · (Rain|Drizzle)/);
  assert.equal(await bus.getAttribute("data-bus"), id);
  const held = await pane.getAttribute("data-live-tick");
  // Floating panels sit over the render; mask them so only the paused city is compared.
  const overlays = page.locator(".world-hud, .live-mount, .live-popover, .view-picker, .add-wrap, .stage-bottom, .stage-tools, .orbit-tools, .view-layers");
  const picture = () => page.locator("#orbit").screenshot({ mask: [overlays] });
  // The render may finish one last frame after the pause; capture once two frames agree.
  let rainy = await picture();
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(300);
    const next = await picture();
    if (next.equals(rainy)) break;
    rainy = next;
  }
  await page.waitForTimeout(800);
  assert.equal(await pane.getAttribute("data-live-tick"), held);
  // Under heavy load the GPU may shade a stray pixel differently; any real motion changes far more.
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
    for (let i = 0; i < p.length; i += 4) if (p[i] !== q[i] || p[i + 1] !== q[i + 1] || p[i + 2] !== q[i + 2]) n++;
    return n;
  }, [a, b].map(buffer => "data:image/png;base64," + buffer.toString("base64")) as [string, string]);
  assert.ok(await changedPixels(await picture(), rainy) <= 8, "The paused city does not change");
  await page.getByRole("button", { name: "Restart" }).click();
  await page.waitForSelector('.orbit-pane[data-live-tick="0"][data-day-phase="dusk"][data-live-buses="1"]');
  assert.equal(await sky.textContent(), initial);
  assert.match((await bus.textContent()) ?? "", /Lap 1/);
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-city-day-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const download = async (button: string, file: string): Promise<Buffer> => {
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: button, exact: true }).click();
    await (await pending).saveAs(path.join(dir, file));
    return readFile(path.join(dir, file));
  };
  const expected = await download("Download session", "browser.jsonl");
  const files = unzipSync(await download("Export", "project.zip"));
  for (const [name, contents] of Object.entries(files)) {
    const local = path.join(dir, name);
    await mkdir(path.dirname(local), { recursive: true });
    await writeFile(local, contents);
  }
  await promisify(execFile)(process.execPath, ["preview/play.mjs", "--verify", "--record"], { cwd: dir });
  assert.deepEqual(await readFile(path.join(dir, "session.jsonl")), expected);
  const samples = expected.toString().trim().split("\n").map(row => (JSON.parse(row) as { sample: Sample }).sample);
  assert.ok(samples.some(s => s.bodies.some(b => b.id === id && b.passengers.length === 2)));
  assert.ok(samples.at(-1)?.bodies.some(b => b.id === id && b.lap >= 2 && !b.passengers.length));
  assert.ok(samples.some(s => s.variables["daylight_light"] === 0 && (s.variables["weather_rain"] ?? 0) > .7));
  assert.deepEqual(errors, []);
});
