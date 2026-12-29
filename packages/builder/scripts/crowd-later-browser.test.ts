// A design with a crowd plays first without it, and the whole session takes over with the crowd it would have had
// playing from the start: NDSM Wharf, Amsterdam opens without its population, and once the dock has taken the whole
// session over, the crowd it shows at its tick is the whole session's crowd at that tick, stepped here from the same
// input.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { engineModule, prepareSession, type LiveSession, type SessionInput } from "../src/simulation/live/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { painted } from "./time-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

interface Shown { tick: number; total: string | undefined; moving: string | undefined }

test("a crowd fills in after the first frame, as the whole session has it at that tick", { skip: !driver, timeout: 120000 }, async (t) => {
  const project = validateSociety(registryDocument("society/amsterdam-ndsm"));
  const browser = await launchChrome(), site = await serveDist();
  const dir = await mkdtemp(join(tmpdir(), "crowd-later-"));
  t.onTestFinished(async () => { await browser.close(); await site.close(); await rm(dir, { recursive: true, force: true }); });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript(() => {
    const win = window as Window & { __firstCrowd?: number };
    const capture = (): boolean => {
      const el = document.querySelector<HTMLElement>(".orbit-pane[data-live-tick]");
      if (!el) return false;
      win.__firstCrowd = Number(el.dataset["crowdTotal"] ?? 0);
      return true;
    };
    const obs = new MutationObserver(() => { if (capture()) obs.disconnect(); });
    // This script runs before the root element exists. Observe the document from its first mutation.
    obs.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-live-tick"] });
  });
  await openWithWorkspace(page, site.origin + "canvas/?project=" + project.id + "#world", { ...emptyWorkspace(), active: project.id, societies: [project] });
  const pane = page.locator(".orbit-pane[data-live-tick]"), idle = page.locator('.live-dock[aria-busy="false"]');
  await pane.waitFor({ timeout: 30000 });
  const early = await page.evaluate(() => (window as Window & { __firstCrowd?: number }).__firstCrowd);
  assert.ok(early !== undefined && early > 0, "the first frame must be recorded before the full crowd arrives");

  await idle.waitFor({ state: "attached", timeout: 90000 });
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  const read = (): Promise<Shown> => pane.evaluate((el: HTMLElement) => ({ tick: Number(el.dataset["liveTick"]),
    total: el.dataset["crowdTotal"], moving: el.dataset["crowdMoving"] }));
  // Paused, the step in flight lands and the dock draws its frame; nothing moves after.
  await page.locator('.live-dock button[aria-label="Play live simulation"]').waitFor();
  await idle.waitFor({ state: "attached" });
  await painted(page);
  const shown = await read();
  assert.ok(Number(shown.total) > early, "the crowd fills in: " + early + " first, then " + JSON.stringify(shown));

  const { input } = prepareSession(project);
  assert.ok(input);
  const file = join(dir, "engine.mjs");
  await writeFile(file, engineModule());
  const { createSession } = (await import(pathToFileURL(file).href)) as { createSession(input: SessionInput): LiveSession };
  const session = createSession(input);
  let frame = session.step().frame;
  while (frame.tick < shown.tick) frame = session.step().frame;
  assert.equal(frame.tick, shown.tick);
  const crowd = frame.crowd, resting = Object.values(crowd?.at ?? {}).reduce((sum, count) => sum + count, 0);
  assert.deepEqual(shown, { tick: frame.tick, total: String(resting + (crowd?.travelling ?? 0)), moving: String(crowd?.travelling) },
    "the shown crowd is the whole session's at tick " + shown.tick);
});
