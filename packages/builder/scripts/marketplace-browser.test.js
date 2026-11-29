import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer } from "vite";
import { loadWorkspace } from "../../noopolis/server/workspace.js";
import { STORAGE } from "../src/core/index.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const repo = path.resolve(root, "../..");
const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const exec = promisify(execFile);

async function checkout(t) {
  const base = await realpath(await mkdtemp(path.join(os.tmpdir(), "noopolis-app-")));
  t.after(() => rm(base, { recursive: true, force: true }));
  const parts = ["package.json", "packages/registry",
    ...["package.json", "index.html", "vite.config.js", "src", "scripts", "styles"].map((name) => "packages/builder/" + name),
    ...["package.json", "bin", "server", "exports"].map((name) => "packages/noopolis/" + name)];
  for (const name of parts)
    await cp(path.join(repo, name), path.join(base, name), { recursive: true, verbatimSymlinks: true });
  await symlink(path.join(repo, "node_modules"), path.join(base, "node_modules"), "dir");
  return path.join(base, "packages/builder");
}

test(
  "a checked-in official organization becomes an editable static library listing",
  { skip: !driver },
  async (t) => {
    const copy = await checkout(t);
    const addition = path.join(copy, "../registry/org-signal-desk/source");
    await mkdir(addition, { recursive: true });
    await writeFile(
      path.join(addition, "Spawnfile"),
      [
        'spawnfile_version: "0.1"',
        "kind: team",
        "name: signal-desk",
        "description: Checks the district signal log.",
        "mode: hierarchical",
        "lead: prism",
        "members:",
        "  - id: prism",
        "    runtime: openclaw",
        "    workspace:",
        "      docs:",
        "        system: ./AGENT.md",
        "",
      ].join("\n"),
    );
    await writeFile(path.join(addition, "AGENT.md"), "Compare the two signal logs.\n");
    await exec("npm", ["run", "build"], {
      cwd: copy,
      env: { ...process.env, GITHUB_REPOSITORY: "example/noopolis", GITHUB_SERVER_URL: "https://github.com" },
    });
    const compiled = JSON.parse(await readFile(path.join(copy, "dist/marketplace.json"), "utf8"));
    assert.ok(compiled.organizationExamples.some((e) => e.slug === "signal-desk"));

    const { chromium } = await import(driver);
    const browser = await chromium.launch({ headless: true, channel: "chrome" });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 780 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(7000);
    const errors = [],
      requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    await page.goto(pathToFileURL(path.join(copy, "dist/offline.html")).href);
    await page.getByRole("link", { name: "Library", exact: true }).click();
    await page.getByRole("heading", { name: "Library" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Import library" }).isVisible(), true);
    assert.equal(await page.getByRole("link", { name: "Open a pull request" }).count(), 0);
    await page.getByRole("searchbox", { name: "Search organizations" }).fill("signal-desk");
    const listing = page.getByRole("article", { name: "signal-desk" });
    await listing.getByRole("button", { name: "Create organization" }).click();
    await page.locator('[data-skin="building"]').waitFor();
    const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORAGE);
    const org = (await saved()).societies[0];
    assert.equal(org.people[0].instructions, "Compare the two signal logs.\n");
    assert.equal(org.teams[0].leadId, org.people[0].id);
    await page.getByRole("link", { name: "Library", exact: true }).click();
    await page
      .getByRole("article", { name: "signal-desk" })
      .getByRole("button", { name: "Add to canvas" })
      .click();
    await page.waitForURL((url) => url.searchParams.get("page") === "canvas");
    const nested = (await saved()).societies[0];
    assert.equal(nested.people.length, 2);
    assert.equal(nested.teams.find((team) => team.parentId)?.parentId, org.rootGroupId);
    assert.notEqual(nested.people[0].id, nested.people[1].id);
    await page.reload();
    assert.deepEqual((await saved()).societies[0].people, nested.people);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  },
);

test("Vite runs the React source before a build, keeps browser history and refreshes edited components", { skip: !driver }, async (t) => {
  let dev, browser;
  t.after(async () => { await browser?.close(); await dev?.close(); });
  const copy = await checkout(t);
  const folder = path.join(copy, ".local", "draft");
  await mkdir(folder, { recursive: true });
  const previous = process.env.NOOPOLIS_FOLDER;
  process.env.NOOPOLIS_FOLDER = folder;
  try {
    dev = await createServer({
      root: copy, cacheDir: path.join(copy, ".vite"), logLevel: "error",
      server: { port: 0, strictPort: false, fs: { allow: [copy, path.join(repo, "node_modules")] } },
    });
  } finally {
    if (previous === undefined) delete process.env.NOOPOLIS_FOLDER;
    else process.env.NOOPOLIS_FOLDER = previous;
  }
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
