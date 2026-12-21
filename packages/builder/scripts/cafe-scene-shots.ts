// Headless shots of the Brewed Awakening café in the TV tower's Sphere: the whole floor at each time of day, and close
// ups of the counter, the lift core, the windows and whoever is followed (Max with her tray, Crema-12 at the counter).
// Also prints the playback speed the scene opens at. Run against a dev server or a served build:
//   node --conditions=noopolis-source scripts/cafe-scene-shots.ts --origin=http://127.0.0.1:56730/ --out=<dir>
//     [--label=after] [--times=08:50,12:30,19:30] [--close=08:50] [--only=max,crema] [--zoom=2.3] [--tilt=.62]
// `--origin=dist` serves the static build (pnpm build) on a free port instead. Each shot is saved as
// <dir>/<label>-<time>-<name>.png.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Browser, Page } from "playwright-core";
import type { Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { openWorldForCapture } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist, type StaticSite } from "./static-site-driver.ts";
import { painted } from "./time-driver.ts";

const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

// A close up: follow someone, or wheel toward a point of the wide view (fractions of its width and height).
interface Close { name: string; follow?: string; toward?: readonly [number, number]; notches: number; tilt: number; yaw?: number }
const CLOSE: readonly Close[] = [
  { name: "max", follow: "max-blackwood", notches: 22, tilt: .5, yaw: 2.4 },
  { name: "max-side", follow: "max-blackwood", notches: 30, tilt: .42, yaw: 2.1 },
  { name: "crema", follow: "crema-12", notches: 22, tilt: .42 },
  { name: "gus", follow: "gus-ledger", notches: 30, tilt: .42, yaw: 2.1 },
  { name: "core", toward: [.5, .5], notches: 9, tilt: .62 },
  { name: "windows", toward: [.22, .3], notches: 9, tilt: .62 },
];

const wheel = async (page: Page, x: number, y: number, notches: number): Promise<void> => {
  const box = await page.locator("#orbit").boundingBox();
  if (!box) throw new Error("no canvas");
  await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
  for (let i = 0; i < notches; i++) {
    await page.mouse.wheel(0, -120);
    await painted(page);
  }
};

async function open(browser: Browser, origin: string, time: string, tilt: number, yaw?: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error(`[${time}] ${e.message}`));
  const project = registryDocument("society/scene-brewed-awakening") as Society;
  project.liveWeather = { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 };
  await openWorldForCapture(page, origin, project, { targetTime: time, settleTicks: 2, waitRenderFrames: 40, readyTimeoutMs: 180_000,
    camera: { floor: { place: "brewed-awakening", index: 2 }, zoom: Number(arg("zoom", "2.3")), tilt, ...(yaw !== undefined && { yaw }) } });
  return page;
}

async function main(): Promise<void> {
  const site: StaticSite | undefined = arg("origin", "") === "dist" ? await serveDist() : undefined;
  const origin = site?.origin ?? arg("origin", "http://127.0.0.1:56730/"), out = path.resolve(arg("out", "cafe-scene-shots")), label = arg("label", "run");
  const only = arg("only", "").split(",").filter(Boolean);
  await mkdir(out, { recursive: true });
  const browser = await launchChrome();
  try {
    for (const time of arg("times", "08:50,12:30,19:30").split(",")) {
      const page = await open(browser, origin, time, Number(arg("tilt", ".62")));
      const speed = await page.locator(".live-dock").getAttribute("data-live-speed");
      console.log(JSON.stringify({ time, speed }));
      await painted(page);
      await page.screenshot({ path: path.join(out, `${label}-${time.replace(":", "")}-wide.png`) });
      await page.close();
      if (!arg("close", "08:50").split(",").includes(time)) continue;
      for (const close of CLOSE.filter((c) => !only.length || only.includes(c.name))) {
        const yaw = arg("yaw", "") ? Number(arg("yaw", "")) : close.yaw;
        const shot = await open(browser, origin, time, close.tilt, yaw);
        if (close.follow) {
          await shot.evaluate((id) => window.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id } })), close.follow);
          await shot.locator(".orbit-pane[data-following]").waitFor({ timeout: 20_000 });
          for (let i = 0; i < 90; i++) await painted(shot);
        }
        const [x, y] = close.toward ?? [.5, .5];
        await wheel(shot, x, y, close.notches);
        await shot.mouse.move(2, 2);
        await painted(shot);
        await shot.screenshot({ path: path.join(out, `${label}-${time.replace(":", "")}-${close.name}.png`) });
        await shot.close();
      }
    }
  } finally {
    await browser.close();
    await site?.close();
  }
}

await main();
