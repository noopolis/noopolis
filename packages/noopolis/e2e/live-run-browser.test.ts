// Headless Chrome test: Live run panel opens over a live 3D world in local launcher mode,
// edits write Spawnfile model intent back to the folder, and the button/panel are absent in the website build.
import assert from "node:assert/strict";
import { createReadStream, existsSync, statSync } from "node:fs";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { compileProject, emptyWorkspace, FORMAT, setAgentMind, type Society } from "@noopolis/model";
import { openWithWorkspace } from "@noopolis/builder/drivers/workspace";
import { liveSessionFiles } from "@noopolis/builder/live";
import { gridSociety } from "@noopolis/builder/cities";
import { BUILDER_ROOT, startNoopolis } from "../server/server.ts";
import { closed, driver, launch } from "./browser.ts";

const DIST_DIR = path.join(BUILDER_ROOT, "dist");
const MIME: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};

function serveStaticOnPort(port: number): Promise<{ origin: string; close(): Promise<void> }> {
  const server = createServer((req, res) => {
    let file = path.join(DIST_DIR, decodeURIComponent(new URL(req.url ?? "/", "http://site").pathname));
    if (!file.startsWith(DIST_DIR)) return void res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve({ origin: `http://127.0.0.1:${port}/`, close: () => closed(server) });
    });
  });
}

test("Live run floating panel opens over a live world in local mode, saves model edits, and is absent on the website build", { skip: !driver, timeout: 90_000 }, async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-live-run-e2e-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const society = gridSociety(3) as Society;
  const firstAgent = society.people[0];
  assert.ok(firstAgent, "society has at least one agent");
  // A sim exports only its LLM agents to Spawnfile: make the first one an LLM agent so it has a manifest to edit.
  setAgentMind(firstAgent, { body: "llm" });
  const compiled = compileProject(society, liveSessionFiles);
  for (const [rel, content] of Object.entries(compiled)) {
    const abs = path.join(dir, rel);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, content);
  }
  const agentManifestPath = path.join(dir, "agents", firstAgent.id, "Spawnfile");
  const baseManifest = await readFile(agentManifestPath, "utf8");
  const handEditedManifest =
    "# Hand-edited root comment\n"
    + baseManifest.replace("workspace:\n", "workspace:\n  skills:\n    - editorial-verify\n")
    + "environment:\n  vars:\n    DESK_SHIFT: morning\n";
  await writeFile(agentManifestPath, handEditedManifest);
  await writeFile(path.join(dir, "noopolis.json"), JSON.stringify({ format: FORMAT, society }));

  const { server, url } = await startNoopolis({ folder: dir, port: 55776 });
  t.onTestFinished(() => closed(server));
  const browser = await launch();
  t.onTestFinished(() => browser.close());

  // 1. Local launcher mode: button appears, panel floats over the live world, model edit persists to root Spawnfile.
  const localPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.onTestFinished(() => localPage.close());
  const errors: string[] = [];
  localPage.on("pageerror", (err) => errors.push(err.message));

  await localPage.goto(new URL(`canvas?project=${society.id}#world`, url).href);
  await localPage.locator(".orbit-pane[data-live-tick]").waitFor();

  const toggleBtn = localPage.getByRole("button", { name: "Live run", exact: true });
  await toggleBtn.waitFor();
  await toggleBtn.click();

  const drawer = localPage.locator("#liveRunDrawer");
  await drawer.waitFor();
  const worldBox = await localPage.locator("#orbit").boundingBox();
  const drawerBox = await drawer.boundingBox();
  assert.ok(worldBox && worldBox.height > 400 && worldBox.width > 800, "world remains visible behind the panel");
  assert.ok(drawerBox && drawerBox.width >= 320 && drawerBox.x > worldBox.x, "drawer floats on the right over the world");

  // Host stats ("This Mac") and Browser preview stats are clearly split.
  const hostStats = drawer.getByTestId("live-run-host-stats");
  await hostStats.getByText(/%/).waitFor();
  await hostStats.getByText(/GB/).waitFor();
  assert.equal(await hostStats.getByText("Agents awake").count(), 0);
  const previewStats = drawer.getByTestId("live-run-preview-stats");
  await previewStats.getByText(/\/ s/).waitFor();
  assert.ok((await drawer.getByText("Browser preview").count()) >= 1);

  // Remote targets clearly say Later slice, never fake Connected, and hide local host CPU/GB when selected.
  assert.ok((await drawer.getByText("Later slice").count()) >= 1);
  assert.equal(await drawer.getByText(/^Connected$/).count(), 0);

  // Edit first agent's model and verify it patches the real root Spawnfile in place without touching .noopolis/current.json.
  const modelSelect = drawer.getByLabel(`Model for ${firstAgent.name}`);
  await modelSelect.selectOption("anthropic::claude-sonnet-4-5::claude-code");
  await drawer.getByText(`Saved ${firstAgent.name} to agents/${firstAgent.id}/Spawnfile.`).waitFor();

  const manifestRaw = await readFile(agentManifestPath, "utf8");
  assert.ok(manifestRaw.includes("# Hand-edited root comment"));
  assert.ok(manifestRaw.includes("  skills:\n    - editorial-verify"));
  assert.ok(manifestRaw.includes("environment:\n  vars:\n    DESK_SHIFT: morning"));
  await assert.rejects(access(path.join(dir, ".noopolis", "current.json")));
  const manifest = parse(manifestRaw) as {
    execution?: { model?: { primary?: { provider?: string; name?: string; auth?: { method?: string } } } };
  };
  assert.deepEqual(manifest.execution?.model?.primary, {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });

  // Reloading the page keeps the saved model edit in the UI (never reverts).
  await localPage.reload();
  await localPage.locator(".orbit-pane[data-live-tick]").waitFor();
  await localPage.getByRole("button", { name: "Live run", exact: true }).click();
  await drawer.waitFor();
  assert.equal(await drawer.getByLabel(`Model for ${firstAgent.name}`).inputValue(), "anthropic::claude-sonnet-4-5::claude-code");

  // Mobile 390x844 layout stays free of horizontal overflow while drawer floats over the world.
  await localPage.setViewportSize({ width: 390, height: 844 });
  await localPage.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert.equal(await localPage.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.ok((await drawer.boundingBox()) !== null);

  // 2. Website build (static dist without local launcher): Live run button and panel are absent.
  const staticSite = await serveStaticOnPort(55777);
  t.onTestFinished(() => staticSite.close());
  const webPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.onTestFinished(() => webPage.close());
  webPage.on("pageerror", (err) => errors.push(err.message));

  await openWithWorkspace(
    webPage,
    `${staticSite.origin}canvas/?project=${society.id}#world`,
    { ...emptyWorkspace(), active: society.id, societies: [society] },
  );
  await webPage.locator(".orbit-pane[data-live-tick]").waitFor();
  assert.equal(await webPage.getByRole("button", { name: "Live run", exact: true }).count(), 0);
  assert.equal(await webPage.locator("#liveRunDrawer").count(), 0);
  assert.deepEqual(errors, []);
});
