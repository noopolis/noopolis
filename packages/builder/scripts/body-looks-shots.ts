// Headless shots of body looks: the Library's Bodies page, an agent's Profile and the world's Simulation tab, and a
// mixed crowd at rush hour close up and far away in each look format. Run after `pnpm --filter @noopolis/builder build`:
//   node scripts/body-looks-shots.ts --out=<dir> [--cities=amsterdam,paris] [--time=08:10] [--formats=current,detailed,pixel]
//   [--mix=people:.6,robot:.2] [--pages=0] [--robots=0] [--views=far:2.6:.7,near:26:.42,close:60:.42] [--anchor=0,0]
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright-core";
import { bodyLooksSchema, emptyWorkspace, type Society } from "@noopolis/model";
import { amsterdamSociety, berlinSociety, parisSociety } from "../src/simulation/cities/index.ts";
import { openWorldForCapture, readCaptureStats } from "./capture-helpers.ts";
import { launchChrome } from "./chrome-driver.ts";
import { idleFor } from "./time-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const cities: Record<string, () => Society> = { amsterdam: amsterdamSociety, paris: parisSociety, berlin: berlinSociety };
const mix = bodyLooksSchema.parse({ mix: arg("mix", "people:.55,dogs:.14,robots:.16,cats:.04,animals:.11").split(",")
  .map((part) => part.split(":")).map(([look = "", share = ""]) => ({ look, share: Number(share) })) });

async function shoot(page: Page, file: string): Promise<void> {
  await page.screenshot({ path: file, type: "png" });
  const looks = await page.locator(".orbit-pane").getAttribute("data-drawn-body-looks", { timeout: 1000 }).catch(() => null);
  console.log(JSON.stringify({ file, looks, ...(await readCaptureStats(page).catch(() => ({}))) }));
}

async function pages(page: Page, open: () => Promise<Page>, origin: string, project: Society, out: string): Promise<void> {
  const person = project.people[3] ?? project.people[0]!;
  const withLook: Society = { ...project, people: project.people.map((p) => p.id === person.id ? { ...p, bodyLook: "robot-dog" } : p) };
  await openWithWorkspace(page, origin + "library/?project=" + project.id, { ...emptyWorkspace(), active: project.id, societies: [withLook] });
  await page.locator(".library-types button", { hasText: "Bodies" }).click();
  await page.locator(".body-card .model-portrait img").first().waitFor({ timeout: 60000 });
  await idleFor(page, 1500);
  await shoot(page, path.join(out, "library-bodies.png"));
  await page.locator(".body-card").nth(10).scrollIntoViewIfNeeded();
  await page.locator(".body-card").nth(10).locator(".model-portrait img").waitFor({ timeout: 30000 });
  await page.locator(".body-card").nth(14).locator(".model-portrait img").waitFor({ timeout: 30000 });
  await idleFor(page, 800);
  await shoot(page, path.join(out, "library-bodies-2.png"));
  for (const [name, selected, tab] of [["profile", person.id, "about"], ["simulation-tab", project.id, "simulation"]] as const) {
    const view = { view: "map", selected, focus: selected, tab, inspectorOpen: true, outline: false, cityTourSeen: true };
    const tabPage = await open();
    await tabPage.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), { key: "noopolis.view.v2." + project.id, value: JSON.stringify(view) });
    await openWithWorkspace(tabPage, origin + "canvas/?project=" + project.id + "#canvas", { ...emptyWorkspace(), active: project.id, societies: [withLook] });
    await tabPage.locator(name === "profile" ? "#agent-body-look" : ".body-looks-card").waitFor({ timeout: 60000 });
    if (name === "profile") await tabPage.locator("#agent-body-look").scrollIntoViewIfNeeded();
    else await tabPage.locator(".body-looks-card").scrollIntoViewIfNeeded();
    await idleFor(tabPage, 1200);
    await shoot(tabPage, path.join(out, name + ".png"));
    await tabPage.close();
  }
}

async function main(): Promise<void> {
  const out = path.resolve(arg("out", "body-looks-shots"));
  await mkdir(out, { recursive: true });
  const site = await serveDist();
  const browser = await launchChrome();
  try {
    if (arg("pages", "1") === "1") {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      await pages(page, () => browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }), site.origin, { ...amsterdamSociety(), bodyLooks: mix }, out);
      await page.close();
    }
    const formats = arg("formats", "current,detailed,pixel").split(",");
    const [anchorX = 0, anchorZ = 0] = arg("anchor", "0,0").split(",").map(Number);
    for (const city of arg("cities", "amsterdam,paris").split(",")) {
      const base = cities[city]!();
      const runs: [string, Society, string][] = [["robots", base, "current"], ...formats.map((f): [string, Society, string] => ["mix", { ...base, bodyLooks: mix }, f])];
      for (const [label, project, look] of runs) {
        for (const [distance = "", zoom = "", tilt = ""] of arg("views", "far:2.6:.7,near:26:.42,close:60:.42").split(",").map((v) => v.split(":"))) {
          if (label === "robots" && (distance === "far" || arg("robots", "1") === "0")) continue;
          const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
          project.liveWeather = { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0 };
          await openWorldForCapture(page, site.origin, project, {
            targetTime: arg("time", "08:10"), settleTicks: 2, waitRenderFrames: 40, look,
            camera: { anchor: [anchorX, 0, anchorZ], yaw: .6, tilt: Number(tilt), zoom: Number(zoom) },
          });
          await idleFor(page, 1500);
          await shoot(page, path.join(out, `${city}-${label}-${look}-${distance}.png`));
          await page.close();
        }
      }
    }
  } finally {
    await browser.close();
    await site.close();
  }
}

await main();
