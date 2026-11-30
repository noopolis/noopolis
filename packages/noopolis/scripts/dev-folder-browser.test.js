import { test } from "vitest";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { developmentFolder } from "../server/server.js";
import { loadWorkspace } from "../server/workspace.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const driver = process.env.NOOPOLIS_PLAYWRIGHT;

// A disposable copy of the builder sources, so the test can edit a component.
async function checkout(t) {
  const base = await realpath(await mkdtemp(path.join(os.tmpdir(), "noopolis-app-")));
  t.onTestFinished(() => rm(base, { recursive: true, force: true, maxRetries: 5 }));
  const parts = ["package.json", "packages/registry", "packages/noopolis/exports",
    ...["package.json", "index.html", "vite.config.js", "src", "scripts", "styles"].map((name) => "packages/builder/" + name)];
  for (const name of parts)
    await cp(path.join(repo, name), path.join(base, name), { recursive: true, verbatimSymlinks: true });
  await symlink(path.join(repo, "node_modules"), path.join(base, "node_modules"), "dir");
  await symlink(path.join(repo, "packages/builder/node_modules"), path.join(base, "packages/builder/node_modules"), "dir");
  return path.join(base, "packages/builder");
}

test("Vite runs the React source before a build, keeps browser history and refreshes edited components", { skip: !driver }, async (t) => {
  let dev, browser;
  t.onTestFinished(async () => { await browser?.close(); await dev?.close(); });
  const copy = await checkout(t);
  const folder = path.join(copy, ".local", "draft");
  await mkdir(folder, { recursive: true });
  dev = await createServer({
    root: copy, cacheDir: path.join(copy, ".vite"), logLevel: "error", plugins: [developmentFolder(folder)],
    server: { port: 0, strictPort: false, fs: { allow: [copy, path.join(repo, "node_modules")] } },
  });
  await dev.listen();
  const { chromium } = await import(driver);
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  const origin = "http://127.0.0.1:" + dev.httpServer.address().port;
  const rejected = await fetch(origin + "/api/workspace", { method: "POST", body: "{}" });
  assert.equal(rejected.status, 403);
  await page.goto(origin);
  await page.getByRole("button", { name: /^New organization/ }).click();
  await page.locator('#blank-project [name="name"]').fill("Night shift");
  await page.getByRole("button", { name: "Create organization" }).click();
  await page.getByRole("button", { name: "Save to folder" }).click();
  await page.waitForFunction(() => !document.querySelector(".save-button.pending"));
  assert.equal((await loadWorkspace(folder)).view.society.name, "Night shift");
  assert.equal(new URL(page.url()).pathname, "/canvas");
  const documentId = await page.evaluate(() => window.nameOfThisDocument = crypto.randomUUID());
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  await page.getByRole("heading", { name: "Agents", exact: true }).waitFor();
  assert.equal(new URL(page.url()).pathname, "/agents");
  const filter = page.getByRole("textbox", { name: "Find an agent or role" });
  await filter.fill("relay");
  const agents = path.join(copy, "src/app/Agents.jsx");
  await writeFile(agents, (await readFile(agents, "utf8")).replace("<h1>Agents</h1>", "<h1>Agent roster</h1>"));
  await page.getByRole("heading", { name: "Agent roster" }).waitFor();
  assert.equal(await filter.inputValue(), "relay");
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await page.goBack();
  await page.getByRole("heading", { name: "Agent roster" }).waitFor();
  await page.goForward();
  await page.getByRole("heading", { name: "Library", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.nameOfThisDocument), documentId);
  await page.reload();
  await page.getByRole("heading", { name: "Library", exact: true }).waitFor();
  assert.equal(await page.locator(".project-nameplate").innerText(), "Night shift");
});
