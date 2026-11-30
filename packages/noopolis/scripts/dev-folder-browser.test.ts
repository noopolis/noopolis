import { test, type TestContext } from "vitest";
import assert from "node:assert/strict";
import { watch } from "node:fs";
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

// A disposable copy of the builder sources, so the test can edit a component.
async function checkout(t: TestContext): Promise<string> {
  const base = await realpath(await mkdtemp(path.join(os.tmpdir(), "noopolis-app-")));
  t.onTestFinished(() => rm(base, { recursive: true, force: true, maxRetries: 5 }));
  const parts = ["package.json", "packages/registry", "packages/noopolis/exports",
    ...["package.json", "index.html", "vite.config.ts", "src", "scripts", "styles"].map((name) => "packages/builder/" + name)];
  for (const name of parts)
    await cp(path.join(repo, name), path.join(base, name), { recursive: true, verbatimSymlinks: true });
  await symlink(path.join(repo, "node_modules"), path.join(base, "node_modules"), "dir");
  await symlink(path.join(repo, "packages/builder/node_modules"), path.join(base, "packages/builder/node_modules"), "dir");
  return path.join(base, "packages/builder");
}

// macOS delivers the copy's file events late. A late event on index.html, a config or a barrel makes the dev
// server reload the page mid-test, so start the server only once the copy has been quiet for a while.
function settled(dir: string, quiet = 2000, limit = 20000): Promise<void> {
  return new Promise((resolve) => {
    const watcher = watch(dir, { recursive: true });
    const finish = (): void => {
      clearTimeout(timer);
      clearTimeout(deadline);
      watcher.close();
      resolve();
    };
    let timer = setTimeout(finish, quiet);
    const deadline = setTimeout(finish, limit);
    watcher.on("change", () => {
      clearTimeout(timer);
      timer = setTimeout(finish, quiet);
    });
  });
}

test("Vite runs the React source before a build, keeps browser history and refreshes edited components", { skip: !driver }, async (t) => {
  // Close the browser before the server, whichever of them started.
  const open: { dev?: ViteDevServer; browser?: Browser } = {};
  t.onTestFinished(async () => { await open.browser?.close(); await open.dev?.close(); });
  const copy = await checkout(t);
  await settled(copy);
  const folder = path.join(copy, ".local", "draft");
  await mkdir(folder, { recursive: true });
  const dev = open.dev = await createServer({
    root: copy, cacheDir: path.join(copy, ".vite"), logLevel: "error", plugins: [developmentFolder(folder)],
    server: { port: 0, strictPort: false, fs: { allow: [copy, path.join(repo, "node_modules")] } },
  });
  await dev.listen();
  const browser = open.browser = await launch();
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  const origin = "http://127.0.0.1:" + (dev.httpServer?.address() as AddressInfo).port;
  const rejected = await fetch(origin + "/api/workspace", { method: "POST", body: "{}" });
  assert.equal(rejected.status, 403);
  await page.goto(origin);
  await page.getByRole("button", { name: /^New organization/ }).click();
  await page.locator('#blank-project [name="name"]').fill("Night shift");
  await page.getByRole("button", { name: "Create organization" }).click();
  await page.getByRole("button", { name: "Save to folder" }).click();
  await page.waitForFunction(() => !document.querySelector(".save-button.pending"));
  assert.equal((await loadWorkspace(folder)).view.society?.name, "Night shift");
  assert.equal(new URL(page.url()).pathname, "/canvas");
  const documentId = await page.evaluate(() => (window as Named).nameOfThisDocument = crypto.randomUUID());
  await page.getByRole("link", { name: "Agents", exact: true }).click();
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
  await page.getByRole("heading", { name: "Library", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => (window as Named).nameOfThisDocument), documentId);
  await page.reload();
  await page.getByRole("heading", { name: "Library", exact: true }).waitFor();
  assert.equal(await page.locator(".project-nameplate").innerText(), "Night shift");
});
