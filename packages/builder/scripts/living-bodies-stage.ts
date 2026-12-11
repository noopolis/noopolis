// Frame strips of each body look's idle habits and walk on a small lit stage (body-stage-test-support.ts), plus a close and a middle
// distance portrait of each, written as PNGs. Needs the dev server (it loads the stage module from source):
//   node --conditions=noopolis-source scripts/living-bodies-stage.ts --origin=http://localhost:56640/ --out=<dir>
import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Page } from "playwright-core";
import { launchChrome } from "./chrome-driver.ts";

const run = promisify(execFile);
const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
// The stage runs in the page, loaded by URL from the dev server, so this driver reaches no world code itself.
const stage = "/src/worlds/shared/three/body-stage-test-support.ts";

type Posture = "standing" | "seated" | "sleeping";
type Plan = { span: readonly [number, number, number] } | { walk: number }
  | { peak: { channel: string; above: number; count: number; every: number; before: number } } | { blink: { count: number; every: number; before: number } };
interface Shot { look: string; id: string; posture: Posture; level: "mid" | "near" | "close"; plan: Plan; size: number; yaw?: number; distance?: number;
  aim?: number; child?: boolean }
// `variant` picks the id by breed, coat or age (stageId) in place of `id`.
interface Strip { name: string; look: string; id: string; variant?: string; posture?: Posture; level?: Shot["level"]; plan: Plan; yaw?: number }

const peak = (channel: string, above: number, count: number, every: number, before: number): Plan => ({ peak: { channel, above, count, every, before } });
const strips: readonly Strip[] = [
  { name: "person-breath-shift", look: "person", id: "stage-ana", plan: { span: [0, 8, 1.1] } },
  { name: "person-sip", look: "person", id: "stage-ana", plan: peak("sip", .9, 8, .45, 1.6), yaw: 1.2 },
  { name: "person-stretch", look: "person", id: "stage-ana", plan: peak("stretch", .95, 8, .45, 1.6) },
  { name: "person-blink", look: "person", id: "stage-ana", level: "close", plan: { blink: { count: 6, every: .08, before: .2 } }, yaw: .25 },
  { name: "person-seated-sip", look: "person", id: "stage-ana", posture: "seated", plan: peak("sip", .9, 8, .45, 1.6) },
  { name: "person-walk", look: "person", id: "stage-ana", plan: { walk: 8 }, yaw: 1.2 },
  { name: "dog-wag", look: "dog", id: "stage-rex", plan: { span: [3, 8, .06] } },
  { name: "dog-sniff", look: "dog", id: "stage-rex", plan: peak("pitch", .9, 8, .6, 2) },
  { name: "dog-scratch", look: "dog", id: "stage-rex", plan: peak("scratch", .9, 8, .2, .5), yaw: 1.4 },
  { name: "dog-lie", look: "dog", id: "stage-rex", plan: peak("lie", .5, 8, .35, 1.2), yaw: 1.5 },
  { name: "dog-trot", look: "dog", id: "stage-rex", plan: { walk: 8 }, yaw: 1.4 },
  { name: "cat-groom", look: "cat", id: "stage-mia", plan: peak("paw", .95, 8, .5, 1.5) },
  { name: "cat-lick", look: "cat", id: "stage-mia", plan: peak("pitch", .85, 8, .45, 1.5) },
  { name: "cat-curl", look: "cat", id: "stage-mia", plan: peak("lie", .5, 8, .4, 1.2), yaw: 1.5 },
  { name: "cat-tail", look: "cat", id: "stage-mia", plan: { span: [2, 8, .5] }, yaw: 2.2 },
  { name: "android-servo", look: "android", id: "stage-unit", plan: { span: [0, 8, 1.2] } },
  { name: "child-walk", look: "person", id: "", variant: "child", plan: { walk: 8 }, yaw: 1.2 },
  { name: "dachshund-trot", look: "dog", id: "", variant: "dachshund", plan: { walk: 8 }, yaw: 1.4 },
  { name: "cat-walk", look: "cat", id: "stage-mia", plan: { walk: 8 }, yaw: 1.4 },
  { name: "horse-walk", look: "horse", id: "stage-unit", plan: { walk: 8 }, yaw: 1.4 },
  { name: "horse-idle", look: "horse", id: "stage-unit", plan: { span: [0, 8, 1.2] } },
  { name: "android-walk", look: "android", id: "stage-unit", plan: { walk: 8 }, yaw: 1.2 },
];

async function render(page: Page, shot: Shot): Promise<string[]> {
  const pictures: unknown = await page.evaluate(`import("${stage}").then((m) => m.renderStage(${JSON.stringify(shot)}))`);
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
    // A close and a far portrait of each kind: people (adult, elder, child), every dog breed, cat coats, the horse, robots.
    const kinds: readonly (readonly [string, string])[] = [["person", "adult"], ["person", "elder"], ["person", "child"], ...["retriever", "shepherd",
      "husky", "poodle", "dachshund", "corgi", "beagle", "frenchie", "terrier", "dalmatian", "spaniel"].map((b) => ["dog", b] as const),
      ...["tabby", "solid", "tuxedo", "siamese", "calico", "longhair"].map((c) => ["cat", c] as const), ["horse", ""], ["android", ""], ["tin-bot", ""]];
    const idOf = async (look: string, variant: string): Promise<string> =>
      String(await page.evaluate(`import("${stage}").then((m) => m.stageId(${JSON.stringify(look)}, ${JSON.stringify(variant)}))`));
    for (const [look, variant] of kinds.filter(([look, variant]) => !only || (look + "-" + variant).startsWith(only))) {
      const id = variant ? await idOf(look, variant) : "stage-unit", name = variant ? `${look}-${variant}` : look, child = variant === "child";
      for (const level of ["close", "mid"] as const) {
        const [picture = ""] = await render(page, { look, id, posture: "standing", level, plan: { span: [0, 1, 0] }, size: level === "close" ? 640 : 160, child });
        await save(out, `${name}-${level}`, [picture]);
      }
    }
    for (const strip of strips.filter((s) => !only || s.name.startsWith(only))) {
      const id = strip.variant ? await idOf(strip.look, strip.variant) : strip.id;
      const files = await save(frames, strip.name, await render(page, { look: strip.look, id, posture: strip.posture ?? "standing",
        level: strip.level ?? "near", plan: strip.plan, size: 320, child: strip.variant === "child", ...(strip.yaw !== undefined && { yaw: strip.yaw }),
        ...(strip.level === "close" && { distance: .55, aim: .9 }) }));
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
