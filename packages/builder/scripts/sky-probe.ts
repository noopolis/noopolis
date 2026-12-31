// Measures how the sky looks and what it costs, the same way on any branch: each city in each weather state, at street
// level (a real eye) and at tour height. Usage (from packages/builder, with Chrome; NOOPOLIS_GPU=1 on a GPU machine):
//   node --conditions=noopolis-source scripts/sky-probe.ts shots <origin|dist> <out-dir>
//   node --conditions=noopolis-source scripts/sky-probe.ts frames <origin|dist> <out.json>
// PROBE_CITIES (amsterdam,berlin,buenos-aires) and PROBE_STATES (clear,hazy,overcast,drizzle,rain,fog,lowcloud) choose;
// PROBE_POSES and PROBE_TIMES narrow the shots. PROBE_LEGACY=1 maps the states onto the four older forecast steps
// for a branch without them. `dist` serves the static build.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright-core";
import { emptyWorkspace, type Society } from "@noopolis/model";
import { amsterdamSociety, berlinSociety, buenosAiresAlmagroSociety } from "../src/simulation/cities/index.ts";
import { configureWeather } from "../src/simulation/world/index.ts";
import { arm } from "./amsterdam-look-probe.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

interface Pose { anchor: [number, number, number]; yaw: number; tilt: number; zoom: number; captureFov?: number }
interface City { society: () => Society; street: Pose; tour: Pose; extra?: Record<string, Pose> }
const CITIES: Readonly<Record<string, City>> = {
  amsterdam: {
    society: amsterdamSociety,
    street: { anchor: [-20, 1.7, 0], yaw: 0, tilt: -0.05, zoom: 1, captureFov: 60 },
    tour: { anchor: [-150, 7, -38], yaw: -0.12, tilt: 0.08, zoom: 4 },
  },
  // Map units east and south of the Schlossplatz: the Fernsehturm stands at (317, -103), Alexanderplatz at (424, -154).
  berlin: {
    society: berlinSociety,
    street: { anchor: [424, 1.7, -154], yaw: 2.015, tilt: -0.12, zoom: 1, captureFov: 60 },
    tour: { anchor: [200, 7, -80], yaw: -0.12, tilt: 0.08, zoom: 4 },
    extra: {
      tower: { anchor: [424, 1.7, -154], yaw: 2.015, tilt: -0.3, zoom: 1, captureFov: 75 },
      above: { anchor: [317, 40, -103], yaw: 2.4, tilt: 0.2, zoom: 9 },
    },
  },
  "buenos-aires": {
    society: buenosAiresAlmagroSociety,
    street: { anchor: [0, 1.7, 0], yaw: -1.5708, tilt: -0.25, zoom: 1, captureFov: 70 },
    tour: { anchor: [0, 7, 0], yaw: -0.12, tilt: 0.08, zoom: 4 },
  },
};
const STATES = ["clear", "hazy", "overcast", "drizzle", "rain", "fog", "lowcloud"] as const;
const LEGACY: Readonly<Record<string, string>> = { clear: "sun", hazy: "sun", overcast: "cloud", drizzle: "rain", rain: "rain", fog: "cloud", lowcloud: "cloud" };
const TIMES: Readonly<Record<string, number>> = { dawn: 6 * 60 + 5, noon: 13 * 60, dusk: 17 * 60 + 55, night: 22 * 60 + 30 };
const list = (name: string, all: readonly string[]): string[] => (process.env[name] ? process.env[name]!.split(",") : [...all]);

function society(city: City, state: string): Society {
  const project = city.society();
  const step = process.env["PROBE_LEGACY"] ? LEGACY[state] ?? "sun" : ({ clear: "sun", hazy: "haze" } as Record<string, string>)[state] ?? state;
  configureWeather(project, { mode: "scripted", pattern: [step], interval: 1440, chance: 0 });
  return project;
}

async function open(page: Page, origin: string, project: Society, pose: Pose): Promise<void> {
  if (process.env["PROBE_DEBUG"]) {
    page.on("console", (m) => console.error("[page]", m.type(), m.text().slice(0, 600)));
    page.on("pageerror", (e) => console.error("[pageerror]", String(e).slice(0, 600)));
    page.on("worker", (w) => console.error("[worker]", w.url().slice(0, 200)));
  }
  const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, selected: project.rootGroupId || project.id,
    cityAnchor: pose.anchor, yaw: pose.yaw, tilt: pose.tilt, zoom: pose.zoom, orbitPan: { x: 0, y: 0 }, outline: false,
    inspectorOpen: false, cityTourSeen: true };
  await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), { key: "noopolis.view.v2." + project.id, value: JSON.stringify(view) });
  await page.addInitScript(arm);
  const url = origin + "canvas/?project=" + project.id + "&quality=high&look=current&capture=landing#world";
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 240000 }).catch(async (error: unknown) => {
    const pane = await page.locator(".orbit-pane").evaluate((el) => JSON.stringify((el as HTMLElement).dataset)).catch(() => "no pane");
    await page.screenshot({ path: "sky-probe-stuck.png" }).catch(() => undefined);
    throw Error("The world never drew (" + pane + "), see sky-probe-stuck.png: " + String(error));
  });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 240000 });
}

const setPose = (page: Page, pose: Pose): Promise<void> => page.evaluate((p) => {
  window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: { cityAnchor: p.anchor, yaw: p.yaw, tilt: p.tilt, zoom: p.zoom, captureFov: p.captureFov, orbitPan: { x: 0, y: 0 } } }));
}, pose);
const settled = (page: Page): Promise<unknown> => page.waitForFunction(
  () => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0", undefined, { timeout: 90000 });
const hideChrome = ".topbar,.rail,.inspector,.outline-panel,.workspace-sidebar,.live-mount,.view-dock,.city-minimap,.map-dock,.gesture-hint,.stage-tools,.world-hud,.add-wrap,.orbit-nodes,.map-credit,.load-progress,[class*='traffic-']{visibility:hidden!important}";

// The session clock moves to a minute, so the weather has run some hours into its state.
async function jumpTo(page: Page, minute: number): Promise<void> {
  const clock = page.getByRole("button", { name: "Show session activity" });
  if (await clock.getAttribute("aria-expanded") !== "true") await clock.click();
  await page.locator(".activity-time-chip:not([disabled])").click();
  await page.locator(".activity-time-input").fill(String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0"));
  await page.locator(".activity-jump-btn").click();
  await page.waitForFunction((want) => {
    const dock = document.querySelector<HTMLElement>(".live-dock");
    const match = /(\d{2}):(\d{2})/.exec(dock?.querySelector(".live-time")?.textContent ?? "");
    return dock?.getAttribute("aria-busy") === "false" && !!match && Math.abs(Number(match[1]) * 60 + Number(match[2]) - want) <= 3;
  }, minute, { timeout: 300000 });
  if (await clock.getAttribute("aria-expanded") === "true") await clock.click();
}

// What each shot run takes: a city, a weather state, its poses and its times of day.
interface ShotRun { city: string; state: string; poses: string[]; times: string[] }
function shotRuns(): ShotRun[] {
  const cities = list("PROBE_CITIES", Object.keys(CITIES)), runs: ShotRun[] = [];
  for (const city of cities) runs.push({ city, state: "clear", poses: ["street", "tour", ...Object.keys(CITIES[city]?.extra ?? {})], times: ["dawn", "noon", "dusk", "night"] });
  if (cities.includes("berlin")) runs.push({ city: "berlin", state: "lowcloud", poses: ["tower", "above", "street", "tour"], times: ["noon", "night"] });
  if (cities.includes("amsterdam")) for (const state of ["hazy", "rain"]) runs.push({ city: "amsterdam", state, poses: ["street", "tour"], times: ["noon"] });
  const states = process.env["PROBE_STATES"]?.split(","), poses = process.env["PROBE_POSES"]?.split(","), times = process.env["PROBE_TIMES"]?.split(",");
  return runs.filter((run) => !states || states.includes(run.state)).map((run) => ({ ...run,
    poses: run.poses.filter((p) => !poses || poses.includes(p)), times: run.times.filter((t) => !times || times.includes(t)) }))
    .filter((run) => run.poses.length && run.times.length);
}

async function shots(origin: string, out: string): Promise<void> {
  await mkdir(out, { recursive: true });
  const site = origin === "dist" ? await serveDist() : null;
  const browser = await launchChrome();
  try {
    for (const run of shotRuns()) {
      const city = CITIES[run.city]!, poses: Record<string, Pose> = { street: city.street, tour: city.tour, ...city.extra };
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      try {
      await open(page, site ? site.origin : origin, society(city, run.state), city.tour);
      await jumpTo(page, TIMES["noon"]!);
      await page.addStyleTag({ content: hideChrome });
      for (const name of run.poses) for (const time of run.times) {
        await setPose(page, poses[name]!);
        await settled(page);
        await page.evaluate((m) => window.dispatchEvent(new CustomEvent("noopolis:capture-frame", { detail: { fraction: 0, minute: m } })), TIMES[time]!);
        await settled(page);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        await page.locator(".orbit-pane").screenshot({ path: path.join(out, [run.city, run.state, name, time].join("-") + ".png") });
      }
      } catch (error) { console.log(run.city, run.state, "failed", String(error).slice(0, 300)); }
      await page.close();
    }
  } finally { await browser.close(); await site?.close(); }
}

const pct = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round((sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))] ?? 0) * 100) / 100;
};
type Sample = { gaps: number[]; work: number[]; gpu: number[]; timer: boolean };
const summary = (s: Sample) => ({
  frames: s.gaps.length, gapMedian: pct(s.gaps, 0.5), gapP95: pct(s.gaps, 0.95), gapMax: pct(s.gaps, 1),
  workMedian: pct(s.work, 0.5), workP95: pct(s.work, 0.95), gpuMedian: pct(s.gpu, 0.5), gpuP95: pct(s.gpu, 0.95), timer: s.timer,
});

async function rest(page: Page, ms: number): Promise<ReturnType<typeof summary>> {
  await page.evaluate(() => (window as unknown as { __probeBegin(): void }).__probeBegin());
  await page.evaluate((wait) => new Promise((done) => setTimeout(done, wait)), ms);
  return summary(await page.evaluate(() => (window as unknown as { __probeEnd(): Sample }).__probeEnd()));
}

async function frames(origin: string, out: string): Promise<void> {
  const site = origin === "dist" ? await serveDist() : null;
  const browser = await launchChrome();
  const result: Record<string, unknown> = {};
  const ms = Number(process.env["PROBE_MS"] ?? 8000);
  try {
    for (const name of list("PROBE_CITIES", Object.keys(CITIES))) for (const state of list("PROBE_STATES", STATES)) {
      const city = CITIES[name]!, page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      const started = Date.now();
      try {
      await open(page, site ? site.origin : origin, society(city, state), city.tour);
      await settled(page);
      const loadMs = Date.now() - started;
      await jumpTo(page, TIMES["noon"]!);
      const play = page.getByRole("button", { name: "Play live simulation" });
      if (await play.count()) await play.click();
      await setPose(page, city.tour); await settled(page);
      const tour = await rest(page, ms);
      await setPose(page, city.street); await settled(page);
      const street = await rest(page, ms);
      result[name + "/" + state] = { loadMs, tour, street };
      console.log(name, state, JSON.stringify(result[name + "/" + state]));
      } catch (error) {
        // One state that never settles is reported, and the others still run.
        result[name + "/" + state] = { error: String(error).slice(0, 300) };
        console.log(name, state, "failed", String(error).slice(0, 300));
      }
      await page.close();
    }
  } finally { await browser.close(); await site?.close(); }
  await writeFile(out, JSON.stringify(result, null, 2));
}

const [mode, origin = "dist", out = "probe-out"] = process.argv.slice(2);
if (mode === "shots") await shots(origin, out);
else if (mode === "frames") await frames(origin, out);
else throw Error("Usage: sky-probe.ts shots|frames <origin|dist> <out>");
