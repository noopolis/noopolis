// Pictures of every held pose of people at rest (body-acting.ts) on a plain stage, tiled per piece of furniture. Needs
// the dev server (it loads the stage module from source):
//   node --conditions=noopolis-source scripts/pose-gallery.ts --origin=http://localhost:56700/ --out=<dir> [--only=sofa]
//   [--at=t,t,...] (idle seconds to draw instead of each held pose) [--talk=0] (which person talks) [--yaw=] [--size=]
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { launchChrome } from "./chrome-driver.ts";

const run = promisify(execFile);
const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const stage = "/src/worlds/shared/three/body-pose-stage-test-support.ts";

interface Shot { name: string; kind: string; ids: readonly string[]; yaw?: number; at?: readonly number[] }
const shots: readonly Shot[] = [
  { name: "sofa-pair", kind: "sofa", ids: ["mara", "julian"] },
  { name: "sofa-alone", kind: "sofa", ids: ["mara"] },
  { name: "chair", kind: "chair", ids: ["julian"] },
  { name: "table", kind: "table", ids: ["mara"] },
  { name: "bed", kind: "bed", ids: ["julian"], yaw: 1.2 },
  { name: "stove", kind: "stove", ids: ["mara"], yaw: -.6 },
];

async function main(): Promise<void> {
  const origin = arg("origin", "http://localhost:56700/"), out = path.resolve(arg("out", "pose-gallery")), only = arg("only", "");
  const at = arg("at", ""), size = Number(arg("size", "360")), yaw = arg("yaw", ""), talk = arg("talk", "");
  await mkdir(out, { recursive: true });
  const browser = await launchChrome();
  try {
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.error(e.message));
    await page.goto(origin + "about/");
    for (const shot of shots.filter((s) => !only || s.name.startsWith(only))) {
      const spec = { kind: shot.kind, ids: shot.ids, size, ...((yaw || shot.yaw !== undefined) && { yaw: yaw ? Number(yaw) : shot.yaw }), ...(at && { at: at.split(",").map(Number) }), ...(talk && { talk: Number(talk) }) };
      const pictures: unknown = await page.evaluate(`import("${stage}").then((m) => m.renderPoses(${JSON.stringify(spec)}))`);
      if (!Array.isArray(pictures)) throw new Error("the stage drew nothing");
      const files: string[] = [];
      for (const [i, picture] of pictures.entries()) {
        if (!picture || typeof picture !== "object" || !("png" in picture) || !("key" in picture)) continue;
        const file = path.join(out, `${shot.name}-${String(i).padStart(2, "0")}.png`);
        await writeFile(file, Buffer.from(String(picture.png).replace(/^data:image\/png;base64,/, ""), "base64"));
        files.push(file);
        console.log(`${shot.name} ${String(picture.key)} t=${"at" in picture ? String(picture.at) : ""} ${file}`);
      }
      if (files.length === 1) await run("cp", [files[0]!, path.join(out, `${shot.name}.png`)]);
      else if (files.length) await run("ffmpeg", ["-y", "-loglevel", "error", ...files.flatMap((f) => ["-i", f]),
        "-filter_complex", `${files.map((_, i) => `[${i}:v]`).join("")}xstack=inputs=${files.length}:layout=${files.map((_, i) =>
          `${(i % 5) * size}_${Math.floor(i / 5) * size}`).join("|")}:fill=white`, path.join(out, `${shot.name}.png`)]);
    }
  } finally {
    await browser.close();
  }
}

await main();
