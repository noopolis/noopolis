// Headless shots of riders in a real city at rush hour, close enough that a rider is about 20 px tall.
// Run after `pnpm --filter @noopolis/builder build`:
//   node scripts/cycle-shots.ts --out=<dir> [--ref=society/amsterdam] [--time=08:27] [--at=x,z] [--zoom=16]
//     [--yaw=0.6] [--tilt=0.42] [--frames=6] [--every=1500]
// Each frame is saved as <dir>/<name>-<n>.png with the rider height in pixels the camera gives.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { openWorldForCapture, readCaptureStats } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { idleFor } from "./time-driver.ts";
import { serveDist } from "./static-site-driver.ts";

const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

/** A rider on a bike stands about this many resident heights above the road (saddle plus seated robot). */
const RIDER_HEIGHT = 1.35;

async function main(): Promise<void> {
  const out = path.resolve(arg("out", "cycle-shots"));
  const ref = arg("ref", "society/amsterdam"), name = arg("name", ref.split("/").pop()!);
  const [x = 0, z = 0] = arg("at", "0,0").split(",").map(Number);
  const frames = Number(arg("frames", "6")), every = Number(arg("every", "1500"));
  await mkdir(out, { recursive: true });
  const project = registryDocument(ref);
  project.liveWeather = { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 };
  const site = await serveDist();
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    await openWorldForCapture(page, site.origin, project, {
      targetTime: arg("time", "08:27"), settleTicks: 2, waitRenderFrames: 40,
      camera: { anchor: [x, 0, z], yaw: Number(arg("yaw", "0.6")), tilt: Number(arg("tilt", "0.42")), zoom: Number(arg("zoom", "16")) },
    });
    const residentScale = Number(arg("scale", "0.7"));
    for (let n = 0; n < frames; n++) {
      if (n) await idleFor(page, every);
      const camera = await page.evaluate(() => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["camera"] ?? "");
      const [, , pixels = 0, , , , , , , downY = 1] = camera.split(" ").map(Number);
      const riderPx = RIDER_HEIGHT * residentScale * pixels * Math.abs(downY);
      const time = await page.locator(".live-time").innerText().catch(() => "");
      const file = path.join(out, `${name}-${n}.png`);
      await page.screenshot({ path: file, type: "png" });
      console.log(JSON.stringify({ file, time, riderPx: Math.round(riderPx * 10) / 10, ...(await readCaptureStats(page)) }));
    }
  } finally {
    await browser.close();
    await site.close();
  }
}

await main();
