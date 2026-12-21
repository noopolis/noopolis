// Headless shots of a city's street life by its transit: a resident followed in one of the map dock's camera shots,
// or a fixed camera pose, sampled every few seconds while the session plays, to catch a tram at a stop or a train in
// a station. Run against a dev server or a build:
//   node --conditions=noopolis-source scripts/transit-shots.ts --origin=http://127.0.0.1:56760/ --out=<dir>
//   [--city=amsterdam|berlin|buenos-aires] [--tour] [--agent=<id>] [--shot=platform|street|shoulder|sky] [--time=07:20]
//   [--pose=x,y,z,yaw,tilt,zoom] [--speed=1|10|60] [--count=12] [--every=2000]
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright-core";
import { emptyWorkspace, type Society } from "@noopolis/model";
import { amsterdamSociety, berlinSociety, buenosAiresAlmagroSociety } from "../src/simulation/cities/index.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const societies: Readonly<Record<string, () => Society>> = {
  amsterdam: amsterdamSociety, berlin: berlinSociety, "buenos-aires": buenosAiresAlmagroSociety,
};
const pause = (page: Page, ms: number): Promise<unknown> => page.evaluate((t) => new Promise((done) => setTimeout(done, t)), ms);

async function open(page: Page, origin: string, project: Society): Promise<void> {
  const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, selected: project.rootGroupId || project.id,
    yaw: -0.12, tilt: 0.2, zoom: 30, orbitPan: { x: 0, y: 0 }, outline: false, inspectorOpen: false, cityTourSeen: true, cityTourOffer: true };
  await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), { key: "noopolis.view.v2." + project.id, value: JSON.stringify(view) });
  await openWithWorkspace(page, origin + "canvas/?project=" + project.id + "&quality=high#world", { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 180000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 180000 });
}

async function jumpTo(page: Page, time: string): Promise<void> {
  const clock = page.getByRole("button", { name: "Show session activity" });
  if (await clock.getAttribute("aria-expanded") !== "true") await clock.click();
  await page.locator(".activity-time-chip:not([disabled])").click();
  await page.locator(".activity-time-input").fill(time);
  await page.locator(".activity-jump-btn").click();
  const [h = 0, m = 0] = time.split(":").map(Number);
  await page.waitForFunction((want) => {
    const dock = document.querySelector<HTMLElement>(".live-dock");
    const match = /(\d{2}):(\d{2})/.exec(dock?.querySelector(".live-time")?.textContent ?? "");
    return dock?.getAttribute("aria-busy") === "false" && !!match && Math.abs(Number(match[1]) * 60 + Number(match[2]) - want) <= 3;
  }, h * 60 + m, { timeout: 300000 });
  if (await clock.getAttribute("aria-expanded") === "true") await clock.click();
}

async function main(): Promise<void> {
  const origin = arg("origin", "dist"), out = arg("out", "out/transit-shots"), city = arg("city", "amsterdam");
  await mkdir(out, { recursive: true });
  const site = origin === "dist" ? await serveDist() : null;
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => console.error("pageerror", e.message));
    await open(page, site ? site.origin : origin, (societies[city] ?? amsterdamSociety)());
    await jumpTo(page, arg("time", "07:20"));
    const play = page.getByRole("button", { name: "Play live simulation" });
    if (await play.count()) await play.click();
    const speed = arg("speed", "");
    if (speed) await page.locator(".live-dock button", { hasText: new RegExp("^" + speed + "\\s*[x×]$") }).first().click();
    const agent = arg("agent", ""), pose = arg("pose", "");
    if (process.argv.includes("--tour")) {
      // The city tour's platform chapter: its camera stands on the platform its resident waits on.
      await page.locator(".city-story-resume").waitFor({ state: "attached", timeout: 60000 });
      await page.evaluate(() => document.querySelector<HTMLButtonElement>(".city-story-resume")?.click());
      await page.waitForFunction(() => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["cameraShot"] === "platform", undefined, { timeout: 300000 });
    } else if (pose) {
      const [x = 0, y = 0, z = 0, yaw = 0, tilt = .2, zoom = 30] = pose.split(",").map(Number);
      await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail })),
        { cityAnchor: [x, y, z], yaw, tilt, zoom, orbitPan: { x: 0, y: 0 } });
    } else if (agent) {
      await page.evaluate((id) => window.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id } })), agent);
      const shot = arg("shot", "platform"), button = page.locator('.map-dock-shots button[data-shot="' + shot + '"]');
      await button.waitFor({ state: "visible", timeout: 240000 });
      await button.click();
    }
    await pause(page, 3000);
    const count = Number(arg("count", "12")), every = Number(arg("every", "2000"));
    for (let i = 0; i < count; i++) {
      const file = path.join(out, `${city}-${String(i).padStart(2, "0")}.png`);
      await page.locator(".orbit-pane").screenshot({ path: file });
      console.log(file);
      await pause(page, every);
    }
  } finally {
    await browser.close();
    await site?.close();
  }
}

await main();
