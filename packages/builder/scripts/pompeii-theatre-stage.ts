// Headless verification captures for Pompeii's Large Theatre (VIII.7.20):
// 1. Isolated inspection stage (front, rear, oblique, crypta-close, parodos-close) rendering actual drawLargeTheatre
//    geometry with production ancientMaterial = 3 shaders via pompeii-theatre-stage-test-support.ts.
// 2. Normal Builder views (front, rear, oblique) of the Large Theatre inside the full Pompeii scene.
// Usage (from packages/builder, with Vite dev server or dist):
//   node --conditions=noopolis-source scripts/pompeii-theatre-stage.ts --out=<dir> [--mode=isolated|builder|both] [--origin=<url>]
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { emptyWorkspace } from "@noopolis/model";
import { pompeiiSociety } from "../src/simulation/cities/index.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

const stageModule = "/src/worlds/engines/street/view/pompeii-theatre-stage-test-support.ts";
const isolatedViews = ["front", "rear", "oblique", "crypta-close", "parodos-close"] as const;

type BuilderPose = { cityAnchor: [number, number, number]; yaw: number; tilt: number; zoom: number };

async function captureIsolated(origin: string, out: string): Promise<{ report: Record<string, unknown>; poses: Record<string, BuilderPose> }> {
  const browser = await launchChrome();
  const report: Record<string, unknown> = {};
  let poses: Record<string, BuilderPose> = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin + "about/");
    poses = await page.evaluate(`import("${stageModule}").then((m) => m.pompeiiTheatreBuilderPoses())`) as Record<string, BuilderPose>;
    for (const view of isolatedViews) {
      const res = await page.evaluate(
        `import("${stageModule}").then((m) => m.renderPompeiiTheatreStage({ view: ${JSON.stringify(view)}, width: 1280, height: 800, minute: 630 }))`,
      ) as { png: string; faces: number; triangles: number; finishes: string[] };
      await writeFile(path.join(out, `isolated-${view}.png`), Buffer.from(res.png.replace(/^data:image\/png;base64,/, ""), "base64"));
      report[view] = { faces: res.faces, triangles: res.triangles, finishes: res.finishes };
      console.log(`isolated-${view}: faces=${res.faces} tris=${res.triangles} finishes=${res.finishes.length}`);
    }
    report["errors"] = errors;
  } finally {
    await browser.close();
  }
  return { report, poses };
}

async function captureBuilder(origin: string, out: string, poses: Record<string, BuilderPose>): Promise<Record<string, unknown>> {
  const site = origin === "dist" ? await serveDist() : null;
  const base = site ? site.origin : origin;
  const browser = await launchChrome();
  const report: Record<string, unknown> = {};
  try {
    const project = pompeiiSociety();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const initial = {
      view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, selected: project.rootGroupId || project.id,
      ...poses["oblique"], orbitPan: { x: 0, y: 0 }, outline: false, inspectorOpen: false, cityTourSeen: true, cityTourOffer: true,
    };
    await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), {
      key: "noopolis.view.v2." + project.id, value: JSON.stringify(initial),
    });
    const url = base + "canvas/?project=" + project.id + "&quality=high#world";
    await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 180000 });
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 180000 });

    const settle = async () => {
      await page.waitForFunction(
        () => document.querySelector(".orbit-pane")?.getAttribute("data-map-tiles-pending") === "0",
        undefined, { timeout: 60000 },
      ).catch(() => undefined);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    };

    for (const [name, pose] of Object.entries(poses)) {
      await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail })), {
        ...pose, orbitPan: { x: 0, y: 0 },
      });
      await settle();
      await page.locator(".orbit-pane").screenshot({ path: path.join(out, `builder-${name}.png`) });
      const stats = await page.evaluate(() => {
        const d = document.querySelector<HTMLElement>(".orbit-pane")?.dataset ?? {};
        return { layer: d["worldLayer"], tilesPending: d["mapTilesPending"], walkers: d["drawnWalkers"] };
      });
      report[name] = stats;
      console.log(`builder-${name}:`, JSON.stringify(stats));
    }
    report["errors"] = errors;
  } finally {
    await browser.close();
    await site?.close();
  }
  return report;
}

async function main(): Promise<void> {
  const out = path.resolve(arg("out", "theatre-stage-out"));
  const mode = arg("mode", "both");
  const origin = arg("origin", "http://127.0.0.1:56719/");
  await mkdir(out, { recursive: true });
  const summary: Record<string, unknown> = {};
  const { report, poses } = await captureIsolated(origin, out);
  if (mode === "isolated" || mode === "both") summary["isolated"] = report;
  if (mode === "builder" || mode === "both") summary["builder"] = await captureBuilder(mode === "builder" ? arg("builder-origin", "dist") : origin, out, poses);
  await writeFile(path.join(out, "report.json"), JSON.stringify(summary, null, 2));
}

await main();
