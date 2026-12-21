import { test } from "vitest";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import type { Browser } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { driver, launch } from "../e2e/browser.ts";
import { developmentFolder } from "../server/server.ts";
import { loadWorkspace } from "../server/workspace.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
type Named = Window & { nameOfThisDocument?: string };

// A disposable copy of the builder sources, so the test can edit a component. Returns the copy's root folder.
// It keeps the files' times: a copied script newer than the copied check payload would have the dev server
// rebuild the payload as it starts, and restart in the middle of the first page load.
async function checkout(): Promise<string> {
  const base = await realpath(await mkdtemp(path.join(os.tmpdir(), "noopolis-app-")));
  const parts = ["package.json", "tsconfig.base.json", "packages/ui/tsconfig.json", "packages/registry", "packages/noopolis/exports",
    ...["package.json", "index.html", "vite.config.ts", "src", "scripts", "styles"].map((name) => "packages/builder/" + name)];
  for (const name of parts)
    await cp(path.join(repo, name), path.join(base, name), { recursive: true, verbatimSymlinks: true, preserveTimestamps: true });
  await symlink(path.join(repo, "node_modules"), path.join(base, "node_modules"), "dir");
  await symlink(path.join(repo, "packages/builder/node_modules"), path.join(base, "packages/builder/node_modules"), "dir");
  return base;
}

// Vite watches through macOS FSEvents by default, and under load FSEvents is no clock: it hands a new watcher the
// copy's writes seconds later (Vite takes them as edits, restarts and reloads the page mid-test), and it delivered
// the component edit over 12 s late or not at all. Polling compares file stats, so only real edits count, within
// one interval. Linux keeps its native inotify watcher.
const watch = { usePolling: process.platform === "darwin", interval: 100 };

test("Vite runs the React source before a build, keeps browser history and refreshes edited components", { skip: !driver }, async (t) => {
  // Close the browser, then the server, then delete the copy: a watcher that outlives its files reports each as edited.
  const open: { base?: string; dev?: ViteDevServer; browser?: Browser } = {};
  t.onTestFinished(async () => {
    await open.browser?.close();
    await open.dev?.close();
    if (open.base) await rm(open.base, { recursive: true, force: true, maxRetries: 5 });
  });
  const copy = path.join(open.base = await checkout(), "packages/builder");
  const folder = path.join(copy, ".local", "draft");
  await mkdir(folder, { recursive: true });
  const dev = open.dev = await createServer({
    root: copy, cacheDir: path.join(copy, ".vite"), logLevel: "error", plugins: [developmentFolder(folder)],
    server: {
      port: 50000 + Math.floor(Math.random() * 10000), strictPort: false, watch,
      fs: { allow: [copy, path.join(repo, "node_modules")] },
    },
  });
  await dev.listen();
  const browser = open.browser = await launch();
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const origin = "http://127.0.0.1:" + (dev.httpServer?.address() as AddressInfo).port;
  const rejected = await fetch(origin + "/api/workspace", { method: "POST", body: "{}" });
  assert.equal(rejected.status, 401);
  await page.goto(origin);
  await page.getByRole("button", { name: "New simulation", exact: true }).first().click();
  await page.locator("#blank-project").getByRole("tablist", { name: "Filter worlds" }).waitFor({ state: "visible" });
  const orgTrigger = page.locator("#blank-project button[aria-expanded][aria-controls]")
    .filter({ has: page.locator("strong, h2, h3", { hasText: /^Starter organization$/ }) }).first();
  if ((await orgTrigger.getAttribute("aria-expanded")) !== "true") await orgTrigger.click();
  const orgPanelId = await orgTrigger.getAttribute("aria-controls");
  assert.ok(orgPanelId, "Starter organization row must expose aria-controls");
  const orgPanel = page.locator(`#${orgPanelId}`);
  await orgPanel.getByRole("button", { name: "Options", exact: true }).click();
  await orgPanel.getByRole("textbox", { name: "Simulation name" }).fill("Night shift");
  await orgPanel.getByRole("button", { name: "Start Night shift", exact: true }).click();
  await page.getByRole("button", { name: "Save to folder" }).click();
  await page.waitForFunction(() => !document.querySelector(".save-button.pending"));
  assert.equal((await loadWorkspace(folder)).view.society?.name, "Night shift");
  assert.equal(new URL(page.url()).pathname, "/canvas");
  const documentId = await page.evaluate(() => (window as Named).nameOfThisDocument = crypto.randomUUID());
  await page.locator(".v33-project-trigger").click();
  await page.getByRole("menuitem", { name: /^Agents/ }).click();
  await page.getByRole("heading", { name: "Agents", exact: true }).waitFor();
  assert.equal(new URL(page.url()).pathname, "/agents");
  const filter = page.getByRole("textbox", { name: "Find an agent or role" });
  await filter.fill("relay");
  const agents = path.join(copy, "src/workbench/agents/Agents.tsx");
  await writeFile(agents, (await readFile(agents, "utf8")).replace("<h1>Agents</h1>", "<h1>Agent roster</h1>"));
  await page.getByRole("heading", { name: "Agent roster" }).waitFor();
  assert.equal(await filter.inputValue(), "relay");
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await page.goBack();
  await page.getByRole("heading", { name: "Agent roster" }).waitFor();
  await page.goForward();
  // The Library page heads each category with its own name, so its category list marks the page.
  const library = page.getByRole("navigation", { name: "Library categories" });
  await library.waitFor();
  assert.equal(await page.evaluate(() => (window as Named).nameOfThisDocument), documentId);
  await page.reload();
  await library.waitFor();
  assert.equal(await page.locator(".project-nameplate").innerText(), "Night shift");
});
