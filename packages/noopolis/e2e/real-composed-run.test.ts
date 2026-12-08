// Opt-in proof against the real CLIs (NOOPOLIS_REAL_RUN=1): exports the Amsterdam pilot, starts a real
// `simfile run --view` from the Live run panel, captures the live world, stops (seals) the run and replays it.
// The environment names the CLIs and Docker (PATH with `simfile` and `spawnfile`, SPAWNFILE_BIN, DOCKER_CONTEXT,
// SPAWNFILE_AUTH_PROFILE); screenshots land in .local/local-runs/.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, type TestContext } from "vitest";
import { compileProject, FORMAT, validateSociety } from "@noopolis/model";
import { liveSessionFiles } from "@noopolis/builder/live";
import { amsterdamPilotSociety } from "@noopolis/builder/presets";
import { stopWorldPump } from "../server/composed-world-pump.ts";
import { startNoopolis } from "../server/server.ts";
import { closed, driver, launch } from "./browser.ts";

const SHOTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.local/local-runs");
const real = process.env["NOOPOLIS_REAL_RUN"] === "1";
const KEEP = process.env["NOOPOLIS_REAL_RUN_KEEP"];
const MOLTNET_PORT = process.env["NOOPOLIS_REAL_RUN_MOLTNET_PORT"] ?? "18787";
// A real run seals when its world reaches the terminal tick (one tick a second); Stop before that leaves it recoverable.
const TERMINAL_TICK = Number(process.env["NOOPOLIS_REAL_RUN_TERMINAL_TICK"] ?? "60");

async function pilotFolder(t: TestContext): Promise<{ dir: string; id: string }> {
  const dir = KEEP ? path.resolve(KEEP) : await mkdtemp(path.join(tmpdir(), "noopolis-real-run-"));
  if (!KEEP) t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const society = validateSociety(amsterdamPilotSociety());
  for (const [rel, content] of Object.entries(compileProject(society, liveSessionFiles))) {
    if (typeof content !== "string") continue;
    const abs = path.join(dir, rel);
    await mkdir(path.dirname(abs), { recursive: true });
    // The pilot's Moltnet listens on 8787, which another process on a developer Mac may own.
    const text = rel === "Moltnet" ? content.replace("127.0.0.1:8787", `127.0.0.1:${MOLTNET_PORT}`)
      : rel === "composed/run-meta.json" ? JSON.stringify({ ...JSON.parse(content), terminalTick: TERMINAL_TICK }, null, 2) + "\n"
        : content;
    await writeFile(abs, text);
  }
  await writeFile(path.join(dir, "noopolis.json"), JSON.stringify({ format: FORMAT, society }));
  return { dir, id: society.id };
}

test("a real composed run draws the world live, seals on Stop and replays", { skip: !driver || !real, timeout: 1_500_000 }, async (t) => {
  await mkdir(SHOTS, { recursive: true });
  const { dir, id } = await pilotFolder(t);
  const { server, url } = await startNoopolis({ folder: dir, port: 0 });
  t.onTestFinished(() => { stopWorldPump(dir); server.closeAllConnections(); return closed(server); });
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.onTestFinished(() => page.close());
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto(new URL(`canvas?project=${id}#world`, url).href);
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 180_000 });
  await page.getByRole("button", { name: "Live run", exact: true }).click();
  const drawer = page.locator("#liveRunDrawer");
  await drawer.waitFor();
  await drawer.getByTestId("lr-agent-grants").first().waitFor({ timeout: 60_000 });

  await drawer.getByRole("button", { name: "Start", exact: true }).click();
  const world = page.locator(".map-panel[data-pane='world']");
  // organization_ready takes minutes on a cold Docker cache; the world then draws from the run's frames.
  await page.locator(".map-panel[data-pane='world'][data-composed-mode='live']").waitFor({ timeout: 900_000 });
  await page.waitForFunction(() => Number(document.querySelector(".map-panel[data-pane='world']")?.getAttribute("data-composed-tick") ?? "-1") >= 10, null, { timeout: 300_000 });
  await page.screenshot({ path: path.join(SHOTS, "real-composed-live.png") });
  const live = Number(await world.getAttribute("data-composed-tick"));
  assert.ok(live >= 10, "the live world follows the real run's frames");

  // The run seals itself at its terminal tick and the sealed run then appears in the panel. Stopping earlier sends
  // SIGTERM, which Simfile records as an interruption to recover rather than a sealed run, so Stop comes after.
  const runButton = drawer.locator("[data-run-id]").first();
  await runButton.waitFor({ timeout: 600_000 });
  const stop = drawer.getByRole("button", { name: "Stop", exact: true });
  if (await stop.count() > 0 && await stop.isEnabled()) await stop.click();
  const runId = await runButton.getAttribute("data-run-id");
  assert.ok(runId, "the sealed run is listed");
  const manifest = path.join(dir, ".noopolis", "runs", runId, "manifest.json");
  assert.ok((await readFile(manifest, "utf8")).length > 2, "the run is sealed with a manifest");
  console.log(`REAL_RUN_ID=${runId}\nREAL_RUN_MANIFEST=${manifest}`);

  await page.waitForFunction(() => document.querySelector(".map-panel[data-pane='world']")?.getAttribute("data-composed-mode") !== "live", null, { timeout: 120_000 });
  await runButton.click();
  await page.locator(".map-panel[data-pane='world'][data-composed-mode='replay']").waitFor({ timeout: 60_000 });
  const scrub = drawer.getByLabel("Replay tick");
  await scrub.fill("3");
  await page.waitForFunction(() => document.querySelector(".map-panel[data-pane='world']")?.getAttribute("data-composed-tick") === "3", null, { timeout: 60_000 });
  await page.screenshot({ path: path.join(SHOTS, "real-composed-replay.png") });
  assert.deepEqual(errors, []);
});
