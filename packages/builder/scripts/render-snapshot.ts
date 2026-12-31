// Golden render snapshots: draw a registry skin preset in the built offline app without HUD chrome and compare
// its world render against a single platform-independent PNG using block-averaged colour and structural similarity.
// NOOPOLIS_UPDATE_SNAPSHOTS=1 rewrites the baselines.
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import type { Browser } from "playwright-core";
import { emptyWorkspace, setSkin, validateSociety, type Society } from "@noopolis/model";
import { openWithWorkspace } from "./workspace-driver.ts";

export const skins = ["city", "metropolis", "building", "summit", "mind", "hierarchy"] as const;
export type SkinSlug = (typeof skins)[number];
// A skin dressing another skin's preset: the preset's layout drawn in the dressing skin's art set.
export const dressings: readonly { name: string; preset: SkinSlug; skin: SkinSlug }[] = [];

const baselines = new URL("./__snapshots__/", import.meta.url);
// Mismatch output stays out of git so a failed run never edits a committed baseline.
const failures = new URL("./__snapshots__/failures/", import.meta.url);
const offlineApp = new URL("../dist/offline.html", import.meta.url);

// Everything that could move between runs is pinned: viewport, pixel ratio, motion and the wall clock.
const viewport = { width: 1024, height: 700 };
const wallClock = new Date("2026-06-15T09:00:00Z");
const HUD_HIDE_CSS = [
  ".world-hud", ".map-dock", ".live-mount", ".live-dock",
  ".v33-tools-host", ".gesture-hint", ".add-wrap", ".orbit-tools", ".orbit-path",
].join(", ") + " { display: none !important; }";

// Coarse 64x40 RGB block averages and luminance SSIM absorb 1-pixel GPU/SwiftShader anti-aliasing differences
// while still catching missing geometry, wrong sky/ground palettes, camera shifts, or broken shaders.
const GRID_COLS = 64;
const GRID_ROWS = 40;
const BLOCK_CHANNEL_DELTA = 12;
const MAX_MEAN_ABS_ERROR = 1.5;
const MAX_CHANGED_BLOCK_RATIO = 0.02;
const MIN_SSIM = 0.995;
const DIFF_PIXEL_THRESHOLD = 0.1;

export interface SnapshotComparison {
  sameSize: boolean;
  meanAbsError: number;
  changedBlockRatio: number;
  ssim: number;
  pass: boolean;
}

export const updating = process.env.NOOPOLIS_UPDATE_SNAPSHOTS === "1";
export const baselineName = (skin: string): string => `${skin}.png`;

function blockGrid(png: PNG, cols = GRID_COLS, rows = GRID_ROWS): Float64Array {
  const out = new Float64Array(cols * rows * 3);
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor((r * png.height) / rows);
    const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * png.height) / rows));
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * png.width) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * png.width) / cols));
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * png.width + x) * 4;
          sr += png.data[idx] ?? 0;
          sg += png.data[idx + 1] ?? 0;
          sb += png.data[idx + 2] ?? 0;
          n += 1;
        }
      }
      const offset = (r * cols + c) * 3;
      out[offset] = sr / n;
      out[offset + 1] = sg / n;
      out[offset + 2] = sb / n;
    }
  }
  return out;
}

/** Compares two rendered PNGs across GPUs and OS rasterizers via downsampled RGB blocks and luminance SSIM. */
export function compareSnapshots(expected: PNG, actual: PNG): SnapshotComparison {
  const sameSize = expected.width === actual.width && expected.height === actual.height;
  if (!sameSize) {
    return { sameSize: false, meanAbsError: 255, changedBlockRatio: 1, ssim: 0, pass: false };
  }
  const ga = blockGrid(expected);
  const gb = blockGrid(actual);
  const cells = ga.length / 3;
  let absSum = 0;
  let changedBlocks = 0;
  let sumA = 0;
  let sumB = 0;
  const la = new Float64Array(cells);
  const lb = new Float64Array(cells);
  for (let i = 0; i < cells; i++) {
    const r0 = ga[3 * i] ?? 0;
    const g0 = ga[3 * i + 1] ?? 0;
    const b0 = ga[3 * i + 2] ?? 0;
    const r1 = gb[3 * i] ?? 0;
    const g1 = gb[3 * i + 1] ?? 0;
    const b1 = gb[3 * i + 2] ?? 0;
    const dr = Math.abs(r0 - r1);
    const dg = Math.abs(g0 - g1);
    const db = Math.abs(b0 - b1);
    absSum += (dr + dg + db) / 3;
    if (Math.max(dr, dg, db) > BLOCK_CHANNEL_DELTA) changedBlocks += 1;
    const lumA = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
    const lumB = 0.299 * r1 + 0.587 * g1 + 0.114 * b1;
    la[i] = lumA;
    lb[i] = lumB;
    sumA += lumA;
    sumB += lumB;
  }
  const muA = sumA / cells;
  const muB = sumB / cells;
  let va = 0;
  let vb = 0;
  let cov = 0;
  for (let i = 0; i < cells; i++) {
    const da = (la[i] ?? 0) - muA;
    const db = (lb[i] ?? 0) - muB;
    va += da * da;
    vb += db * db;
    cov += da * db;
  }
  va /= cells;
  vb /= cells;
  cov /= cells;
  const c1 = (0.01 * 255) ** 2;
  const c2 = (0.03 * 255) ** 2;
  const ssim = ((2 * muA * muB + c1) * (2 * cov + c2)) / ((muA * muA + muB * muB + c1) * (va + vb + c2));
  const meanAbsError = absSum / cells;
  const changedBlockRatio = changedBlocks / cells;
  const pass = meanAbsError <= MAX_MEAN_ABS_ERROR && changedBlockRatio <= MAX_CHANGED_BLOCK_RATIO && ssim >= MIN_SSIM;
  return { sameSize, meanAbsError, changedBlockRatio, ssim, pass };
}

// The project the registry skin entry creates: its preview project in that skin, id skin-<slug>.
async function preset(skin: SkinSlug): Promise<Society> {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  return validateSociety(registryDocument("skin/" + skin));
}

/** Renders the HUD-free world pane of one skin preset, optionally dressed in another skin, and returns its PNG bytes. */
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
    // A fixed display tier and look: the machine's own would change the pixels from one runner to the next.
    url.searchParams.set("quality", "high");
    url.searchParams.set("look", "current");
    url.hash = "world";
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] });
    // Every layer is in: the engine drew its meshes (data-world-layer), the live layer stamped the first observed
    // frame once the world drew it, and the loading line under the dock has gone.
    const pane = page.locator(`.orbit-pane[data-skin="${skin}"][data-world-layer="meshes"][data-live-tick="0"]`);
    await pane.waitFor();
    await page.locator(".load-progress").waitFor({ state: "detached" });
    await page.addStyleTag({ content: HUD_HIDE_CSS });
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
  const result = compareSnapshots(expected, image);
  if (result.pass) return;
  await mkdir(failures, { recursive: true });
  await writeFile(new URL(`${stem}.actual.png`, failures), actual);
  if (result.sameSize) {
    const diff = new PNG({ width: expected.width, height: expected.height });
    pixelmatch(expected.data, image.data, diff.data, expected.width, expected.height, { threshold: DIFF_PIXEL_THRESHOLD });
    await writeFile(new URL(`${stem}.diff.png`, failures), PNG.sync.write(diff));
  }
  const size = result.sameSize ? "" : ` (size ${image.width}x${image.height}, baseline ${expected.width}x${expected.height})`;
  throw Error(
    `${skin} render differs from ${name} (MAE ${result.meanAbsError.toFixed(2)}, ` +
    `${(result.changedBlockRatio * 100).toFixed(2)}% blocks > ${BLOCK_CHANNEL_DELTA}, SSIM ${result.ssim.toFixed(4)})${size}. ` +
    `See ${fileURLToPath(failures)}. If the change is intended, rerun with NOOPOLIS_UPDATE_SNAPSHOTS=1.`,
  );
}
