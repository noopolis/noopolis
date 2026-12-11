// Frame strips of each body look's idle habits and walk on a small lit stage (body-stage.ts), plus a close and a middle
// distance portrait of each, written as PNGs. Needs the dev server (it loads the stage module from source):
//   node --conditions=noopolis-source scripts/living-bodies-stage.ts --origin=http://localhost:56640/ --out=<dir>
import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Page } from "playwright-core";
import type { BodyLookId } from "@noopolis/model";
import { blinking, bodyIdle, idleChannels as c, type IdlePosture } from "../src/worlds/shared/layout/index.ts";
import { launchChrome } from "./chrome-driver.ts";
import type { StageFrame, StageShot } from "./body-stage.ts";

const run = promisify(execFile);
const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

interface Strip { name: string; look: BodyLookId; id: string; posture?: IdlePosture; level?: StageShot["level"]; frames: StageFrame[]; yaw?: number }

// The first idle second the channel reaches `peak`, then `count` frames `every` seconds apart from `before` ahead of it.
function around(look: BodyLookId, id: string, posture: IdlePosture, channel: number, peak: number, count: number, every: number, before: number): StageFrame[] {
  for (let at = 0; at < 4000; at += .05)
    if (Math.abs(bodyIdle(look, id, posture, at)[channel] ?? 0) >= peak)
      return Array.from({ length: count }, (_, i) => ({ at: Math.max(0, at - before) + i * every }));
  throw new Error(`${look} ${id} never reaches ${peak} on channel ${channel}`);
}
const firstBlink = (id: string): number => {
  for (let at = 0; at < 600; at += .01) if (blinking(id, at)) return at;
  return 0;
};
const walk = (count: number): StageFrame[] => Array.from({ length: count }, (_, i) => ({ at: i * .1, walk: i / count * 2 * Math.PI }));
const span = (from: number, count: number, every: number): StageFrame[] => Array.from({ length: count }, (_, i) => ({ at: from + i * every }));

const strips: readonly Strip[] = [
  { name: "person-breath-shift", look: "person", id: "stage-ana", frames: span(0, 8, 1.1) },
  { name: "person-sip", look: "person", id: "stage-ana", frames: around("person", "stage-ana", "standing", c.sip, .9, 8, .45, 1.6), yaw: 1.2 },
  { name: "person-stretch", look: "person", id: "stage-ana", frames: around("person", "stage-ana", "standing", c.stretch, .95, 8, .45, 1.6) },
  { name: "person-blink", look: "person", id: "stage-ana", level: "close", frames: span(firstBlink("stage-ana") - .2, 6, .08), yaw: .25, },
  { name: "person-seated-sip", look: "person", id: "stage-ana", posture: "seated", frames: around("person", "stage-ana", "seated", c.sip, .9, 8, .45, 1.6) },
  { name: "person-walk", look: "person", id: "stage-ana", frames: walk(8), yaw: 1.2 },
  { name: "dog-wag", look: "dog", id: "stage-rex", frames: span(3, 8, .06) },
  { name: "dog-sniff", look: "dog", id: "stage-rex", frames: around("dog", "stage-rex", "standing", c.pitch, .9, 8, .6, 2) },
  { name: "dog-scratch", look: "dog", id: "stage-rex", frames: around("dog", "stage-rex", "standing", c.scratch, .9, 8, .2, .5), yaw: 1.4 },
  { name: "dog-lie", look: "dog", id: "stage-rex", frames: around("dog", "stage-rex", "standing", c.lie, .5, 8, .35, 1.2), yaw: 1.5 },
  { name: "dog-trot", look: "dog", id: "stage-rex", frames: walk(8), yaw: 1.4 },
  { name: "cat-groom", look: "cat", id: "stage-mia", frames: around("cat", "stage-mia", "standing", c.paw, .95, 8, .5, 1.5) },
  { name: "cat-lick", look: "cat", id: "stage-mia", frames: around("cat", "stage-mia", "standing", c.pitch, .85, 8, .45, 1.5) },
  { name: "cat-curl", look: "cat", id: "stage-mia", frames: around("cat", "stage-mia", "standing", c.lie, .5, 8, .4, 1.2), yaw: 1.5 },
  { name: "cat-tail", look: "cat", id: "stage-mia", frames: span(2, 8, .5), yaw: 2.2 },
  { name: "android-servo", look: "android", id: "stage-unit", frames: span(0, 8, 1.2) },
];

async function render(page: Page, shot: StageShot): Promise<string[]> {
  const pictures: unknown = await page.evaluate(`import("/scripts/body-stage.ts").then((m) => m.renderStage(${JSON.stringify(shot)}))`);
  if (!Array.isArray(pictures) || !pictures.every((p): p is string => typeof p === "string")) throw new Error("the stage drew nothing");
  return pictures;
}

async function save(dir: string, name: string, pictures: readonly string[]): Promise<string[]> {
  return Promise.all(pictures.map(async (data, i) => {
    const file = path.join(dir, `${name}-${String(i).padStart(2, "0")}.png`);
    await writeFile(file, Buffer.from(data.replace(/^data:image\/png;base64,/, ""), "base64"));
    return file;
  }));
}

async function main(): Promise<void> {
  const origin = arg("origin", "http://localhost:56640/"), out = path.resolve(arg("out", "living-bodies-stage")), only = arg("only", "");
  const frames = path.join(out, "frames");
  await mkdir(frames, { recursive: true });
  const browser = await launchChrome();
  try {
    const page = await browser.newPage();
    await page.goto(origin + "about/");
    for (const [look, id] of [["person", "stage-ana"], ["dog", "stage-rex"], ["cat", "stage-mia"], ["android", "stage-unit"]] as const)
      for (const level of ["close", "mid"] as const) {
        const [picture = ""] = await render(page, { look, id, posture: "standing", level, frames: [{ at: 0 }], size: level === "close" ? 640 : 160 });
        await save(out, `${look}-${level}`, [picture]);
      }
    for (const strip of strips.filter((s) => !only || s.name.startsWith(only))) {
      const files = await save(frames, strip.name, await render(page, { look: strip.look, id: strip.id, posture: strip.posture ?? "standing",
        level: strip.level ?? "near", frames: strip.frames, size: 320, ...(strip.yaw !== undefined && { yaw: strip.yaw }),
        ...(strip.level === "close" && { distance: 1.3 }) }));
      const file = path.join(out, `${strip.name}-strip.png`);
      await run("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(frames, `${strip.name}-%02d.png`), "-vf", `tile=${files.length}x1`, file]);
      console.log(file);
    }
  } finally {
    await browser.close();
  }
  if (arg("keep-frames", "0") !== "1") await rm(frames, { recursive: true });
}

await main();
