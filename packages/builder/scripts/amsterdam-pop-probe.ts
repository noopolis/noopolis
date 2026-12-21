// Counts visible pops while the sky camera zooms in and out over Amsterdam, the same way on any branch.
// Usage (from packages/builder, with Chrome; NOOPOLIS_GPU=1 on a Linux GPU machine):
//   node --conditions=noopolis-source scripts/amsterdam-pop-probe.ts <origin|dist> <out.json> [reversals]
// The camera zooms at a steady rate from the whole centre down to the street and back, `reversals` legs (20 by
// default), with the session paused so nothing walks. After each drawn frame the canvas is shrunk
// sixteenfold (a box filter, which also averages any screen-door dither) and compared with the frame before, scaled about the camera's own
// origin by the change in zoom: a sky camera is orthographic, so that scaling is the whole of the camera's motion. What
// is left is what changed on its own. A frame is a pop when the pixels of the small image that changed by more than POP_LEVEL in a channel
// stand out from the frames round it (`spikes`); a change spread over several frames (a crossfade) never does.
import { writeFile } from "node:fs/promises";
import type { Page } from "playwright-core";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openAmsterdam, settled, type Pose } from "./amsterdam-look-probe.ts";

const POP_LEVEL = 32, POP_PIXELS = 25, EDGE = 0.06;
const FAR: Pose = { anchor: [-150, 4, -38], yaw: -0.12, tilt: 0.3, zoom: 0.8 };
const NEAR_ZOOM = 120, LEG_MS = Number(process.env["PROBE_LEG_MS"] ?? 5000);

export const popArm = ({ level, pixels, edge, keep }: { level: number; pixels: number; edge: number; keep?: [number, number] }): void => {
  const canvas = document.querySelector<HTMLCanvasElement>("canvas#orbit")!, SHRINK = 16;
  const gl = canvas.getContext("webgl2")!;
  const half = document.createElement("canvas"), small = document.createElement("canvas");
  const halfCtx = half.getContext("2d")!, ctx = small.getContext("2d", { willReadFrequently: true })!;
  let previous: { data: Uint8ClampedArray; scale: number; ox: number; oy: number } | null = null, queued = false, open = false;
  const frames: { zoom: number; scale: number; changed: number; shot?: string }[] = [];
  const capture = (): void => {
    queued = false;
    if (!open) return;
    const key = (document.querySelector<HTMLElement>(".orbit-pane")?.dataset["camera"] ?? "").split(" ").map(Number);
    const [cssW = 1, , scale = 1, ox = 0, oy = 0] = key;
    const w = Math.max(1, Math.round(canvas.width / SHRINK)), h = Math.max(1, Math.round(canvas.height / SHRINK));
    if (small.width !== w) { half.width = canvas.width; half.height = canvas.height; small.width = w; small.height = h; previous = null; }
    // Halving at a time is a box filter: what a screen-door dither averages to.
    halfCtx.drawImage(canvas, 0, 0);
    let size = [canvas.width, canvas.height];
    while (size[0]! > w * 2) {
      const next = [Math.round(size[0]! / 2), Math.round(size[1]! / 2)];
      halfCtx.drawImage(half, 0, 0, size[0]!, size[1]!, 0, 0, next[0]!, next[1]!);
      size = next;
    }
    ctx.drawImage(half, 0, 0, size[0]!, size[1]!, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data, k = w / cssW;
    let changed = 0;
    if (previous) {
      const ratio = previous.scale / scale;
      for (let y = Math.floor(h * edge); y < h * (1 - edge); y++)
        for (let x = Math.floor(w * edge); x < w * (1 - edge); x++) {
          // Where this pixel was in the frame before, in small-image pixels.
          const sx = (previous.ox + (x / k - ox) * ratio) * k, sy = (previous.oy + (y / k - oy) * ratio) * k;
          const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
          if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) continue;
          let worst = 0;
          for (let c = 0; c < 3; c++) {
            const at = (yy: number, xx: number): number => previous!.data[(yy * w + xx) * 4 + c]!;
            const was = (at(y0, x0) * (1 - fx) + at(y0, x0 + 1) * fx) * (1 - fy) + (at(y0 + 1, x0) * (1 - fx) + at(y0 + 1, x0 + 1) * fx) * fy;
            worst = Math.max(worst, Math.abs(data[(y * w + x) * 4 + c]! - was));
          }
          if (worst > level) changed++;
        }
    }
    previous = { data, scale, ox, oy };
    // Frames in `keep` (a scale range) also keep a picture, to look at what popped.
    const shot = keep && scale >= keep[0] && scale <= keep[1] ? canvas.toDataURL("image/jpeg", .85) : undefined;
    frames.push({ zoom: Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["probeZoom"] ?? 0), scale, changed, ...(shot ? { shot } : {}) });
  };
  const proto = WebGL2RenderingContext.prototype;
  for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"] as const) {
    const draw = proto[name] as (...args: unknown[]) => void;
    Object.defineProperty(proto, name, { configurable: true, value(this: WebGL2RenderingContext, ...args: unknown[]) {
      if (this === gl && open && !queued) { queued = true; queueMicrotask(capture); }
      draw.apply(this, args);
    } });
  }
  Object.assign(window, {
    __popBegin: () => { open = true; frames.length = 0; previous = null; },
    __popEnd: () => { open = false; return { frames: [...frames], pixels }; },
  });
};

// The frames whose change stands out from the frames round them: more than twice their median and POP_PIXELS over it.
// Frames drawn with the camera where it was (a repeated draw) change nothing and are left out of the comparison.
export function spikes<T extends { scale: number; changed: number }>(frames: readonly T[]): T[] {
  const moving = frames.filter((f, i) => i > 0 && f.scale !== frames[i - 1]!.scale);
  return moving.filter((f, i) => {
    const around = [...moving.slice(Math.max(0, i - 4), i), ...moving.slice(i + 1, i + 5)].map((n) => n.changed).sort((a, b) => a - b);
    const median = around[Math.floor(around.length / 2)] ?? 0;
    return f.changed > 2 * median + POP_PIXELS;
  });
}

// Zooms from one zoom to another at a steady rate over `ms`, a pose a frame.
export const zoomLeg = (page: Page, from: number, to: number, ms: number): Promise<void> => page.evaluate(({ pose, from, to, ms }) => new Promise<void>((done) => {
  const start = performance.now(), pane = document.querySelector<HTMLElement>(".orbit-pane")!;
  const step = (): void => {
    const t = Math.min(1, (performance.now() - start) / ms), zoom = Math.exp(Math.log(from) + (Math.log(to) - Math.log(from)) * t);
    pane.dataset["probeZoom"] = zoom.toFixed(3);
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: { cityAnchor: pose.anchor, yaw: pose.yaw, tilt: pose.tilt, zoom, orbitPan: { x: 0, y: 0 } } }));
    if (t < 1) requestAnimationFrame(step); else done();
  };
  requestAnimationFrame(step);
}), { pose: FAR, from, to, ms });

async function main(origin: string, out: string, reversals: number): Promise<void> {
  const site = origin === "dist" ? await serveDist() : null;
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    await openAmsterdam(page, site ? site.origin : origin, FAR, false);
    // Midday: the light the probe compares in is the same on every branch.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("noopolis:capture-frame", { detail: { fraction: 0, minute: 13 * 60 } })));
    await settled(page);
    await page.evaluate(popArm, { level: POP_LEVEL, pixels: POP_PIXELS, edge: EDGE });
    // One untimed pass first, so both ends of the zoom have built their tiles once, as a person's second zoom has.
    await zoomLeg(page, FAR.zoom, NEAR_ZOOM, LEG_MS);
    await zoomLeg(page, NEAR_ZOOM, FAR.zoom, LEG_MS);
    await settled(page);
    await page.evaluate(() => (window as unknown as { __popBegin(): void }).__popBegin());
    for (let leg = 0; leg < reversals; leg++) {
      const inward = leg % 2 === 0;
      await zoomLeg(page, inward ? FAR.zoom : NEAR_ZOOM, inward ? NEAR_ZOOM : FAR.zoom, LEG_MS);
    }
    const { frames } = await page.evaluate(() => (window as unknown as { __popEnd(): { frames: { zoom: number; scale: number; changed: number }[] } }).__popEnd());
    const pops = spikes(frames);
    const sorted = frames.map((f) => f.changed).sort((a, b) => a - b), at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
    const result = { reversals, frames: frames.length, pops: pops.length, changedMedian: at(.5), changedP95: at(.95), changedP99: at(.99), changedMax: at(1),
      popScales: pops.map((f) => Math.round(f.scale * 100) / 100), popChanged: pops.map((f) => f.changed) };
    await writeFile(out, JSON.stringify({ ...result, frames }, null, 1));
    console.log(JSON.stringify(result));
  } finally { await browser.close(); await site?.close(); }
}

const [origin = "http://127.0.0.1:56690/", out = "pop-probe.json", reversals = "20"] = process.argv.slice(2);
if (process.argv[1]?.endsWith("amsterdam-pop-probe.ts")) await main(origin, out, Number(reversals));
