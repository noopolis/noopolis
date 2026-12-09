// Headless Chrome: the Live run panel sits inside the world view, a stub `simfile` run drives the world from
// streamed frames (data-composed-tick and data-live-tick advance), Stop seals the run, and the sealed run replays
// by tick with no run process at all. Screenshots land in .local/local-runs/.
import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, type TestContext } from "vitest";
import type { Page } from "playwright-core";
import { compileProject, FORMAT, setAgentMind, validateSociety } from "@noopolis/model";
import { liveSessionFiles } from "@noopolis/builder/live";
import { amsterdamPilotSociety } from "@noopolis/builder/cities";
import { formatWorldFrameLine, WORLD_FRAMES_RELATIVE_PATH } from "../server/composed-staging.ts";
import { openWorldEngine } from "../server/composed-world-engine.ts";
import { stopWorldPump } from "../server/composed-world-pump.ts";
import { stubProbes } from "../server/live-run-test-support.ts";
import { startNoopolis } from "../server/server.ts";
import { closed, driver, launch } from "./browser.ts";

const SHOTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.local/local-runs");

async function pilotFolder(t: TestContext): Promise<{ dir: string; society: ReturnType<typeof amsterdamPilotSociety> }> {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-composed-e2e-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const society = validateSociety(amsterdamPilotSociety());
  // A composed run deploys the LLM agents: make the dam guide one, as a user does in its Mind tab.
  setAgentMind(society.people[0]!, { body: "llm" });
  for (const [rel, content] of Object.entries(compileProject(society, liveSessionFiles))) {
    const abs = path.join(dir, rel);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, content);
  }
  await writeFile(path.join(dir, "noopolis.json"), JSON.stringify({ format: FORMAT, society }));
  return { dir, society };
}

// A simfile that reaches organization_ready, ticks its dynamics frames in staging, and seals on SIGTERM.
const FAKE_SIMFILE = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "simfile 0.0.3"; exit 0; fi
support="$SIMFILE_COMPOSED_SUPPORT_ROOT"; out=""; run_id=""
while [ $# -gt 0 ]; do
  case "$1" in --out) out="$2"; shift 2 ;; --run-id) run_id="$2"; shift 2 ;; *) shift ;; esac
done
staging="$(dirname "$out")/.$(basename "$out").staging-fake"
mkdir -p "$support/journal" "$staging/raw"
printf '{"version":"simfile.dynamics-run-frames-header.v1"}\\n' > "$staging/raw/frames.jsonl"
printf '{"version":"simfile.composed-phase-journal.v2","current_phase":"organization_ready","request":{"run_id":"%s"},"entries":[]}' "$run_id" > "$support/journal/phase-journal.json"
trap 'echo "{}" > "$staging/manifest.json"; mv "$staging" "$out"; exit 0' TERM INT
i=0
while true; do
  printf '{"version":"simfile.dynamics-run-frame.v1","tick":%s,"objects":[]}\\n' "$i" >> "$staging/raw/frames.jsonl"
  i=$((i+1)); sleep 0.4
done
`;
const FAKE_SPAWNFILE = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "spawnfile 0.1.17"; exit 0; fi
if [ "$1" = "status" ]; then
  echo '{"version":"spawnfile.status.v1","deployments":[{"name":"local","target":"docker","units":[{"id":"dam-guide","kind":"container","live":{"running":true,"status":"running","severity":"ok"}}]}],"observations":[]}'
  exit 0
fi
exit 0
`;

async function useStubClis(t: TestContext): Promise<void> {
  const bin = await mkdtemp(path.join(tmpdir(), "noopolis-composed-bin-"));
  t.onTestFinished(() => rm(bin, { recursive: true, force: true }));
  for (const [name, body] of [["simfile", FAKE_SIMFILE], ["spawnfile", FAKE_SPAWNFILE]] as const) {
    await writeFile(path.join(bin, name), body);
    await chmod(path.join(bin, name), 0o755);
  }
  const original = process.env["PATH"] ?? "";
  process.env["PATH"] = `${bin}${path.delimiter}${original}`;
  t.onTestFinished(() => { process.env["PATH"] = original; });
}

const liveTick = (page: Page): Promise<number> =>
  page.locator(".orbit-pane[data-live-tick]").first().getAttribute("data-live-tick").then((v) => Number(v ?? "-1"));
const composedTick = (page: Page): Promise<number> =>
  page.locator(".map-panel[data-pane='world']").getAttribute("data-composed-tick").then((v) => Number(v ?? "-1"));

test("the live run panel lives in the world view and a composed run draws the world from its streamed frames", { skip: !driver, timeout: 240_000 }, async (t) => {
  await mkdir(SHOTS, { recursive: true });
  const { dir, society } = await pilotFolder(t);
  await useStubClis(t);
  const { server, url } = await startNoopolis({ folder: dir, port: 0 });
  t.onTestFinished(() => { stopWorldPump(dir); server.closeAllConnections(); return closed(server); });
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.onTestFinished(() => page.close());
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto(new URL(`canvas?project=${society.id}#world`, url).href);
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 120_000 });
  await page.getByRole("button", { name: "Live run", exact: true }).click();
  const drawer = page.locator("#liveRunDrawer");
  await drawer.waitFor();

  // The panel is drawn inside the world view, not as a page-level drawer.
  assert.equal(await page.locator(".map-panel[data-pane='world'] #liveRunDrawer").count(), 1);
  assert.equal(await drawer.evaluate((el) => getComputedStyle(el).position), "absolute");
  const panelBox = await page.locator(".map-panel[data-pane='world']").boundingBox();
  const drawerBox = await drawer.boundingBox();
  assert.ok(panelBox && drawerBox && drawerBox.x >= panelBox.x && drawerBox.x + drawerBox.width <= panelBox.x + panelBox.width + 1);
  await drawer.getByTestId("lr-agent-grants").first().waitFor();
  assert.match(await drawer.getByTestId("lr-agent-grants").first().innerText(), /Can: go/u);

  // Start the stub run: the world takes the run's frames and the worker's playback waits.
  await drawer.getByRole("button", { name: "Start", exact: true }).click();
  await page.locator(".map-panel[data-pane='world'][data-composed-mode='live']").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => Number(document.querySelector(".map-panel[data-pane='world']")?.getAttribute("data-composed-tick") ?? "-1") >= 1, null, { timeout: 60_000 });
  const first = await composedTick(page);
  await page.waitForFunction((from) => Number(document.querySelector(".map-panel[data-pane='world']")?.getAttribute("data-composed-tick") ?? "-1") >= from + 3, first, { timeout: 60_000 });
  const second = await composedTick(page);
  assert.ok(second > first, "composed ticks advance");
  assert.equal(await liveTick(page) >= first, true, "the world's data-live-tick follows the run");
  const simStats = drawer.getByTestId("live-run-sim-stats");
  await page.waitForFunction(() => /^\d+$/u.test(document.querySelector("[data-testid='live-run-sim-stats'] .lr-stat-v")?.textContent ?? ""), null, { timeout: 30_000 });
  assert.match(await simStats.innerText(), /Sim tick/u);
  await page.screenshot({ path: path.join(SHOTS, "composed-live-in-world.png") });

  // Stop seals the run; the replay list then offers it.
  await drawer.getByRole("button", { name: "Stop", exact: true }).click();
  const runButton = drawer.locator("[data-run-id]").first();
  await runButton.waitFor({ timeout: 60_000 });

  await page.waitForFunction(() => !document.querySelector(".map-panel[data-pane='world']")?.hasAttribute("data-composed-mode") || document.querySelector(".map-panel[data-pane='world']")?.getAttribute("data-composed-mode") !== "live", null, { timeout: 60_000 });
  await runButton.click();
  await page.locator(".map-panel[data-pane='world'][data-composed-mode='replay']").waitFor();
  const scrub = drawer.getByLabel("Replay tick");
  await scrub.fill("2");
  await page.waitForFunction(() => document.querySelector(".map-panel[data-pane='world']")?.getAttribute("data-composed-tick") === "2");
  assert.equal(await liveTick(page), 2, "seek draws the recorded frame for that tick");
  await page.screenshot({ path: path.join(SHOTS, "composed-replay-after-run.png") });
  assert.deepEqual(errors, []);
});

test("a sealed run folder replays in the world and seek scrubs its frames with Docker off", { skip: !driver, timeout: 240_000 }, async (t) => {
  await mkdir(SHOTS, { recursive: true });
  const { dir, society } = await pilotFolder(t);
  // A sealed run recorded from the project's own engine: frames 0..8.
  const engine = await openWorldEngine(dir, path.join(dir, ".noopolis", "fixture-work"));
  const frames = engine.stepTo(8);
  const sealed = path.join(dir, ".noopolis", "runs", "fixture-sealed");
  await mkdir(path.join(sealed, "raw"), { recursive: true });
  await writeFile(path.join(sealed, "manifest.json"), "{}");
  await writeFile(path.join(sealed, WORLD_FRAMES_RELATIVE_PATH), frames.map((f) => formatWorldFrameLine(f.tick, f)).join(""));

  const dockerOff = stubProbes({
    async detectMachine() {
      return {
        platform: "darwin", osLabel: "macOS", arch: "arm64", cpuModel: "Apple M3", cpuCores: 12,
        memoryTotalBytes: 36 * 1024 ** 3, docker: { installed: true, running: false },
      };
    },
    async detectClis() { return { spawnfile: { installed: false }, simfile: { installed: false } }; },
  });
  const { server, url } = await startNoopolis({ folder: dir, port: 0, liveRunProbes: dockerOff });
  t.onTestFinished(() => { server.closeAllConnections(); return closed(server); });
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.onTestFinished(() => page.close());
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto(new URL(`canvas?project=${society.id}#world`, url).href);
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 120_000 });
  await page.getByRole("button", { name: "Live run", exact: true }).click();
  const drawer = page.locator("#liveRunDrawer");
  await drawer.getByText("Docker off").first().waitFor({ timeout: 30_000 }).catch(() => {});
  const run = drawer.locator("[data-run-id='fixture-sealed']");
  await run.waitFor();
  await run.click();
  await page.locator(".map-panel[data-pane='world'][data-composed-mode='replay']").waitFor();
  for (const tick of [0, 5, 8, 3]) {
    await drawer.getByLabel("Replay tick").fill(String(tick));
    await page.waitForFunction((want) => document.querySelector(".map-panel[data-pane='world']")?.getAttribute("data-composed-tick") === String(want), tick);
    assert.equal(await liveTick(page), tick);
    assert.match(await drawer.getByTestId("live-run-replay-tick").innerText(), new RegExp(`tick ${tick}$`, "u"));
  }
  await page.screenshot({ path: path.join(SHOTS, "composed-replay-fixture.png") });
  await run.click();
  await page.waitForFunction(() => !document.querySelector(".map-panel[data-pane='world']")?.hasAttribute("data-composed-mode"));
  assert.deepEqual(errors, []);
});
