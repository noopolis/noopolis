// Headless shots of one building opened floor by floor: the cutaway from above and closer views inside.
// Run after `pnpm --filter @noopolis/builder build`, or against a running dev server with --origin=http://host:port/:
//   node scripts/interior-shots.ts --out=<dir> --ref=society/berlin --place=reichstag
//     [--shots=name:floor:zoom:tilt:yaw,...] [--time=11:00 (jumps the clock)]
// Each shot is saved as <dir>/<place>-<name>.png.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { openWorldForCapture } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";

const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

const DEFAULT_SHOTS = "ground-cutaway:0:1:0.62:0.6,ground-inside:0:2.6:0.3:0.6,upper-cutaway:1:1:0.62:0.6,upper-inside:1:2.6:0.3:2.2";

interface Shot { name: string; floor: number; zoom: number; tilt: number; yaw: number }

const shotsOf = (spec: string): Shot[] => spec.split(",").map((part) => {
  const [name = "shot", floor = "0", zoom = "1", tilt = "0.5", yaw = "0.6"] = part.split(":");
  return { name, floor: Number(floor), zoom: Number(zoom), tilt: Number(tilt), yaw: Number(yaw) };
});

async function main(): Promise<void> {
  const out = path.resolve(arg("out", "interior-shots")), place = arg("place", "reichstag");
  await mkdir(out, { recursive: true });
  const given = process.argv.find((a) => a.startsWith("--origin="))?.slice(9);
  const site = given ? { origin: given, close: async () => {} } : await serveDist();
  const browser = await launchChrome();
  try {
    for (const shot of shotsOf(arg("shots", DEFAULT_SHOTS))) {
      const project = registryDocument(arg("ref", "society/berlin"));
      project.liveWeather = { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 };
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      const started = Date.now();
      await openWorldForCapture(page, site.origin, project, {
        ...(arg("time", "") && { targetTime: arg("time", ""), settleTicks: 1 }), waitRenderFrames: 90, readyTimeoutMs: 180_000,
        camera: { floor: { place, index: shot.floor }, zoom: shot.zoom, tilt: shot.tilt, yaw: shot.yaw },
      });
      const fps = await page.evaluate(() => new Promise<number>((resolve) => {
        let frames = 0;
        const t0 = performance.now();
        const step = (): void => {
          frames++;
          if (performance.now() - t0 >= 2000) resolve(frames * 1000 / (performance.now() - t0));
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }));
      const file = path.join(out, `${place}-${shot.name}.png`);
      await page.screenshot({ path: file, type: "png" });
      console.log(JSON.stringify({ file, fps: Math.round(fps), openMs: Date.now() - started }));
      await page.close();
    }
  } finally {
    await browser.close();
    await site.close();
  }
}

await main();
