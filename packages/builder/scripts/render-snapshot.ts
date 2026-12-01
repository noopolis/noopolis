// Golden render snapshots: draw a registry skin preset in the built offline app and compare it with a
// committed PNG for this platform. NOOPOLIS_UPDATE_SNAPSHOTS=1 rewrites the baselines.
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import type { Browser } from "playwright-core";
import { emptyWorkspace, setSkin, validateSociety, type Society } from "@noopolis/model";
import { openWithWorkspace } from "./workspace-driver.ts";

export const skins = ["city", "metropolis", "roman-empire", "building", "summit", "mind", "hierarchy"] as const;
export type SkinSlug = (typeof skins)[number];
// A skin dressing another skin's preset: the preset's layout drawn in the dressing skin's art set.
export const dressings: readonly { name: string; preset: SkinSlug; skin: SkinSlug }[] = [
  { name: "roman-empire-on-metropolis", preset: "metropolis", skin: "roman-empire" },
];

const baselines = new URL("./__snapshots__/", import.meta.url);
// Mismatch output stays out of git so a failed run never edits a committed baseline.
const failures = new URL("./__snapshots__/failures/", import.meta.url);
const offlineApp = new URL("../dist/offline.html", import.meta.url);

// Everything that could move between runs is pinned: viewport, pixel ratio, motion and the wall clock.
const viewport = { width: 1024, height: 700 };
const wallClock = new Date("2026-06-15T09:00:00Z");
// pixelmatch colour distance per pixel, then the share of pixels allowed to differ.
const threshold = 0.1;
const maxDiffRatio = 0.001;

export const updating = process.env.NOOPOLIS_UPDATE_SNAPSHOTS === "1";
export const baselineName = (skin: string): string => `${skin}-${process.platform}.png`;

// The project the registry skin entry creates: its preview project in that skin, id skin-<slug>.
async function preset(skin: SkinSlug): Promise<Society> {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  return validateSociety(registryDocument("skin/" + skin));
}

/** Renders the world pane of one skin preset, optionally dressed in another skin, and returns its PNG bytes. */
export async function renderSkin(browser: Browser, presetSkin: SkinSlug, dressedIn?: SkinSlug): Promise<Buffer> {
  if (!existsSync(offlineApp)) throw Error("Build the builder first: pnpm build");
  const society = await preset(presetSkin), skin = dressedIn ?? presetSkin;
  if (dressedIn) setSkin(society, society, dressedIn);
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, reducedMotion: "reduce", offline: true });
  try {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.setFixedTime(wallClock);
    const url = new URL(offlineApp);
    url.searchParams.set("page", "canvas");
    url.searchParams.set("project", society.id);
    // A fixed display tier: the machine's own would change the pixels from one runner to the next.
    url.searchParams.set("quality", "high");
    url.hash = "world";
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] });
    // Every layer is in: the engine drew its meshes (data-world-layer), the live layer stamped the first observed
    // frame once the world drew it, and the loading line under the dock has gone.
    const pane = page.locator(`.orbit-pane[data-skin="${skin}"][data-world-layer="meshes"][data-live-tick="0"]`);
    await pane.waitFor();
    await page.locator(".load-progress").waitFor({ state: "detached" });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    if (errors.length) throw Error(`${skin} raised page errors: ${errors.join("; ")}`);
    return await pane.screenshot({ animations: "disabled", caret: "hide" });
  } finally {
    await page.close();
  }
}

/** Throws when the render differs from the committed baseline, after writing the actual and diff images. */
export async function matchBaseline(skin: string, actual: Buffer): Promise<void> {
  const name = baselineName(skin), baseline = new URL(name, baselines);
  if (updating) {
    await mkdir(baselines, { recursive: true });
    await writeFile(baseline, actual);
    return;
  }
  if (!existsSync(baseline))
    throw Error(`No ${name} baseline. Run NOOPOLIS_UPDATE_SNAPSHOTS=1 pnpm test:browser, then review and commit it.`);
  const expected = PNG.sync.read(await readFile(baseline)), image = PNG.sync.read(actual);
  const stem = name.replace(/\.png$/, "");
  await rm(new URL(`${stem}.actual.png`, failures), { force: true });
  await rm(new URL(`${stem}.diff.png`, failures), { force: true });
  const sameSize = expected.width === image.width && expected.height === image.height;
  const diff = new PNG({ width: expected.width, height: expected.height });
  const changed = sameSize
    ? pixelmatch(expected.data, image.data, diff.data, expected.width, expected.height, { threshold })
    : expected.width * expected.height;
  const ratio = changed / (expected.width * expected.height);
  if (ratio <= maxDiffRatio) return;
  await mkdir(failures, { recursive: true });
  await writeFile(new URL(`${stem}.actual.png`, failures), actual);
  if (sameSize) await writeFile(new URL(`${stem}.diff.png`, failures), PNG.sync.write(diff));
  const size = sameSize ? "" : ` (size ${image.width}x${image.height}, baseline ${expected.width}x${expected.height})`;
  throw Error(`${skin} render differs from ${name} in ${(ratio * 100).toFixed(2)}% of pixels${size}. ` +
    `See ${fileURLToPath(failures)}. If the change is intended, rerun with NOOPOLIS_UPDATE_SNAPSHOTS=1.`);
}
