// Headless shots of the living bodies in the Brewed Awakening café: Max at the counter worn as a person, a dog, a cat
// and an android, close up and from the middle distance, then a strip of frames through one idle habit of each (found
// ahead of time from the idle signals, which are a pure function of the clock). Run against a dev server or a build:
//   node --conditions=noopolis-source scripts/living-bodies-shots.ts --origin=http://localhost:56640/ --out=<dir>
//   [--looks=person,dog,cat,android] [--frames=8] [--every=260]
import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Browser, Page } from "playwright-core";
import type { BodyLookId, Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { openWorldForCapture } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { painted } from "./time-driver.ts";

const run = promisify(execFile);
const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const who = "max-blackwood";

// The habit each look's strip shows: the channel that peaks in it and how high.
const habits: Readonly<Record<string, readonly (readonly [string, string, number])[]>> = {
  person: [["sip", "sip", .8], ["stretch", "stretch", .8]],
  dog: [["scratch", "scratch", .8], ["lie", "lie", .95], ["sniff", "pitch", .85]],
  cat: [["groom", "paw", .9], ["curl", "lie", .95], ["lick", "pitch", .8]],
  android: [["light", "light", .5]],
};

// The first idle second ahead when the look's habit peaks, worked out in the page from the look's signals (the stage
// helper, loaded by URL, so this driver reaches no world code itself).
async function nextHabit(page: Page, look: string, from: number, within: number): Promise<{ name: string; at: number } | null> {
  const found: unknown = await page.evaluate(`import("/src/worlds/shared/three/body-stage-test-support.ts").then((m) =>
    m.nextPeak(${JSON.stringify(look)}, ${JSON.stringify(who)}, "standing", ${from}, ${within}, ${JSON.stringify(habits[look] ?? [])}))`);
  if (!found || typeof found !== "object" || !("name" in found) || !("at" in found)) return null;
  return { name: String(found.name), at: Number(found.at) };
}

// The idle bodies' clock, in whole seconds, as the street view shows it.
const secondOf = async (page: Page): Promise<number> => Number(await page.locator(".orbit-pane").getAttribute("data-idle-second"));
const reach = (page: Page, second: number, timeout: number): Promise<unknown> => page.waitForFunction((n) =>
  Number(document.querySelector(".orbit-pane")?.getAttribute("data-idle-second")) >= n, second, { timeout, polling: 30 });

async function zoomToCounter(page: Page, notches: number): Promise<void> {
  const box = await page.locator("#orbit").boundingBox();
  if (!box) throw new Error("no canvas");
  const [x = .78, y = .66] = arg("toward", ".78,.66").split(",").map(Number);
  await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
  for (let i = 0; i < notches; i++) {
    await page.mouse.wheel(0, -120);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
}

async function shoot(browser: Browser, origin: string, look: string, out: string, frames: number, every: number): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  page.on("console", (m) => { if (m.type() === "error" || /shader|GL_/i.test(m.text())) console.error(`[${look}] ${m.text().slice(0, 400)}`); });
  page.on("pageerror", (e) => console.error(`[${look}] ${e.message}`));
  try {
    const scene = registryDocument("society/scene-brewed-awakening") as Society;
    const project: Society = { ...scene, people: scene.people.map((p) => p.id === who ? { ...p, bodyLook: look as BodyLookId } : p),
      liveWeather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 } };
    await openWorldForCapture(page, origin, project, { targetTime: "08:50", settleTicks: 2, waitRenderFrames: 40,
      camera: { floor: { place: "brewed-awakening", index: 2 }, zoom: Number(arg("zoom", "2.3")), tilt: Number(arg("tilt", ".62")),
        ...(arg("yaw", "") ? { yaw: Number(arg("yaw", "0")) } : {}) }, readyTimeoutMs: 180_000 });
    await painted(page);
    await page.screenshot({ path: path.join(out, `${look}-mid.png`) });
    await zoomToCounter(page, Number(arg("notches", "24")));
    await painted(page);
    await page.screenshot({ path: path.join(out, `${look}-close.png`) });
    // The session plays in real time: find how fast the idle clock runs, the next habit within reach, and wait for it.
    const s0 = await secondOf(page), ms0 = Date.now();
    await reach(page, s0 + 2, 60_000);
    const now = await secondOf(page), rate = (now - s0) / ((Date.now() - ms0) / 1000), next = await nextHabit(page, look, now + 1, rate * 150);
    if (!next) { console.log(JSON.stringify({ look, now, rate, habit: null })); return; }
    await reach(page, Math.floor(next.at - frames / 2 * every / 1000 * rate), 200_000);
    for (let i = 0; i < frames; i++) {
      const until = await page.evaluate((ms) => performance.now() + ms, every);
      await page.waitForFunction((at) => performance.now() >= at, until, { polling: 16 });
      await page.screenshot({ path: path.join(out, `${look}-${next.name}-${String(i).padStart(2, "0")}.png`) });
    }
    const strip = path.join(out, `${look}-${next.name}-strip.png`);
    await run("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(out, `${look}-${next.name}-%02d.png`),
      "-vf", `crop=${arg("crop", "320:400:820:330")},tile=${frames}x1`, strip]);
    console.log(JSON.stringify({ look, now, rate: Math.round(rate * 100) / 100, habit: next.name, at: Math.round(next.at * 10) / 10, strip }));
  } finally {
    await page.close();
  }
}

async function main(): Promise<void> {
  const origin = arg("origin", "http://localhost:56640/"), out = path.resolve(arg("out", "living-bodies-shots"));
  await mkdir(out, { recursive: true });
  const browser = await launchChrome();
  try {
    for (const look of arg("looks", "person,dog,cat,android").split(","))
      await shoot(browser, origin, look, out, Number(arg("frames", "8")), Number(arg("every", "260")));
  } finally {
    await browser.close();
  }
}

await main();
