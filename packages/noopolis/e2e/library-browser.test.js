import assert from "node:assert/strict";
import { test } from "vitest";
import http from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { startNoopolis } from "../server/server.js";
import { FORMAT, STORAGE, teamFields } from "@noopolis/builder/core";
import { blankProject } from "@noopolis/builder/presets";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;

test("an author-hosted index opens in Library, supplies the canvas and exports to a second browser", { skip: !driver }, async (t) => {
  const org = blankProject("Shared night desk", "organization");
  org.teams.push(teamFields("night", "Night shift", org.rootGroupId));
  const index = {
    format: "noopolis.library.v1", id: "studio", name: "Signal studio", entries: [
      { id: "staff", kind: "organization", name: org.name, url: "./desk.json" },
      { id: "relay", kind: "agent", name: "Relay", description: "A night editor", url: "./relay.json" },
    ],
  };
  const prompt = "Verify both sources before the nightly bulletin.\n";
  const files = {
    "/releases/library.json": index,
    "/releases/desk.json": { format: FORMAT, society: org },
    "/releases/relay.json": { format: "noopolis.agent.v1", agent: { id: "relay", name: "Relay", role: "Editor", prompt, runtime: "daimon" } },
  };
  let urls = [];
  const host = http.createServer((req, res) => {
    urls.push(req.url);
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (req.url === "/index") { res.writeHead(302, { Location: "/releases/library.json" }); return res.end(); }
    res.writeHead(files[req.url] ? 200 : 404, { "Content-Type": "application/json" });
    res.end(JSON.stringify(files[req.url] || {}));
  });
  await new Promise((done) => host.listen(0, "127.0.0.1", done));
  const shared = "http://127.0.0.1:" + host.address().port + "/index";
  t.onTestFinished(() => new Promise((done) => host.close(done)));
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-library-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const { server, url } = await startNoopolis({ folder: dir });
  t.onTestFinished(() => new Promise((done) => server.close(done)));
  const official = await fetch(new URL("library.json", url));
  assert.equal(official.headers.get("access-control-allow-origin"), "*");
  const example = (await official.json()).entries[0];
  assert.equal((await fetch(new URL(example.url, url))).headers.get("access-control-allow-origin"), "*");
  assert.equal((await fetch(new URL("api/workspace", url))).headers.get("access-control-allow-origin"), null);
  const { chromium } = await import(driver);
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1320, height: 820 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const library = () => page.getByRole("link", { name: "Library", exact: true }).click();
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const article = (name) => page.getByRole("article", { name, exact: true });
  const snapshot = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORAGE);
  const source = page.getByLabel("Library source");

  await page.goto(url);
  const sidebar = page.getByRole("complementary", { name: "Workspace sidebar" });
  const projectsSidebar = await sidebar.elementHandle();
  const projectsBounds = await sidebar.boundingBox();
  await library();
  await sidebar.getByRole("navigation", { name: "Library categories" }).waitFor();
  assert.ok(await projectsSidebar.evaluate((node) => node === document.querySelector("aside")));
  assert.deepEqual(await sidebar.boundingBox(), projectsBounds);
  assert.equal(await page.locator("aside:visible").count(), 1);
  assert.equal(await page.locator("header:visible").count(), 1);
  const header = page.getByRole("banner");
  assert.equal(await header.getByRole("heading", { name: "Library", level: 1 }).isVisible(), true);
  assert.equal(await header.getByRole("searchbox", { name: "Search organizations" }).isVisible(), true);
  assert.deepEqual(await sidebar.getByRole("navigation", { name: "Workspace", exact: true }).getByRole("link").allInnerTexts(), ["Projects", "Library", "About"]);
  assert.equal(await page.locator('nav[aria-label="Open project"], main nav').count(), 0);
  const importButton = sidebar.getByRole("button", { name: "Import library" });
  const firstCard = page.getByRole("main").getByRole("article").first();
  const boundsBeforeImport = await firstCard.boundingBox();
  await importButton.click();
  const importDialog = page.getByRole("dialog", { name: "Import library" });
  await importDialog.waitFor();
  assert.deepEqual(await firstCard.boundingBox(), boundsBeforeImport);
  assert.ok(await importDialog.getByLabel("Library JSON URL").evaluate((node) => node === document.activeElement));
  await page.keyboard.press("Escape");
  await importDialog.waitFor({ state: "hidden" });
  assert.ok(await importButton.evaluate((node) => node === document.activeElement));
  await importButton.click();
  await page.getByLabel("Library JSON URL").fill(shared);
  await btn("Import from URL").click();
  await article(org.name).waitFor();
  assert.equal(await source.inputValue(), shared);
  assert.deepEqual(urls, ["/index", "/releases/library.json"]);
  assert.equal((await snapshot()).societies.length, 0);
  await article(org.name).getByRole("button", { name: "View details" }).click();
  await page.getByRole("dialog").getByRole("heading", { name: "Groups and agents" }).waitFor();
  assert.equal((await snapshot()).societies.length, 0);
  await page.keyboard.press("Escape");
  await page.reload();
  await article(org.name).getByRole("button", { name: "Create organization" }).click();
  await page.locator(".project-nameplate").getByText(org.name).waitFor();
  assert.deepEqual(urls.slice(2), ["/releases/desk.json"]);
  await library();
  assert.equal(await page.locator("aside:visible").count(), 1);
  assert.equal(await page.locator("header:visible").count(), 1);
  assert.equal(await sidebar.getByRole("link", { name: "Project canvas" }).isVisible(), true);
  await sidebar.getByRole("navigation", { name: "Library categories" }).getByRole("button", { name: /Agents/ }).click();
  await article("Relay").getByRole("button", { name: "Open agent" }).click();
  const profileEditor = page.getByRole("dialog", { name: "Edit agent" });
  assert.equal(await profileEditor.getByLabel("AGENTS.md").inputValue(), prompt);
  await profileEditor.getByRole("button", { name: "Cancel" }).click();
  assert.equal((await snapshot()).savedAgents.length, 0);
  await page.getByLabel("Add inside").selectOption("night");
  await article("Relay").getByRole("button", { name: "Add to canvas" }).click();
  await page.waitForURL((u) => u.pathname === "/canvas");
  await btn("Save agent to my library").click();
  const first = (await snapshot()).societies[0].people[0];
  assert.notEqual(first.id, "relay");
  assert.deepEqual(first.teamIds, ["night"]);
  assert.equal(first.prompt, prompt);
  assert.deepEqual(urls.slice(3), ["/releases/relay.json"]);

  urls = [];
  delete files["/releases/relay.json"];
  await page.reload();
  await btn("Add node").click();
  await page.getByRole("searchbox", { name: "Search components" }).fill("Relay");
  const paletteItem = page.locator(".palette-entry").filter({ hasText: "Signal studio" }).filter({ hasText: "Relay" });
  assert.equal(await paletteItem.getAttribute("draggable"), "true");
  await paletteItem.click();
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).societies[0].people.length === 2, STORAGE);
  assert.equal(new Set((await snapshot()).societies[0].people.map((a) => a.id)).size, 2);
  assert.deepEqual(urls, []);
  const zip = page.waitForEvent("download");
  await btn("Export").click();
  const folder = unzipSync(await readFile(await (await zip).path()));
  assert.equal(strFromU8(folder["agents/" + first.id + "/AGENTS.md"]), prompt);

  await btn("Open").click();
  await btn("Save to my library").click();
  await library();
  await source.selectOption("personal");
  const download = page.waitForEvent("download");
  await btn("Export library").click();
  await page.getByLabel("Library name").fill("Editor's shelf");
  await btn("Download JSON").click();
  const file = await download;
  const bytes = await readFile(await file.path());
  const saved = JSON.parse(bytes);
  assert.equal(saved.name, "Editor's shelf");
  assert.deepEqual(saved.entries.map((e) => e.kind), ["organization", "agent"]);
  assert.equal(saved.entries[1].definition.agent.teamIds, undefined);
  assert.equal(saved.entries[1].definition.agent.prompt, prompt);

  await source.selectOption(shared);
  files["/releases/library.json"] = { unexpected: true };
  await btn("Refresh").click();
  await page.getByRole("alert").getByText(/Expected a noopolis.library/).waitFor();
  assert.equal((await snapshot()).libraries[0].entries.length, 2);
  await btn("Remove library").click();
  await btn("Remove from this browser").click();
  assert.equal((await snapshot()).libraries.length, 0);
  assert.equal((await snapshot()).societies[0].people.length, 2);
  assert.deepEqual(errors, []);

  const recipient = await browser.newPage({ viewport: { width: 320, height: 700 } });
  recipient.setDefaultTimeout(6000);
  await recipient.goto(new URL("/library", url).href);
  const phoneSidebar = recipient.getByRole("complementary", { name: "Workspace sidebar" });
  await phoneSidebar.getByRole("button", { name: "Import library" }).click();
  await recipient.getByLabel("Library JSON file").setInputFiles({ name: file.suggestedFilename(), mimeType: "application/json", buffer: bytes });
  await recipient.getByRole("article", { name: org.name }).waitFor();
  await phoneSidebar.getByLabel("Library category").selectOption("agents");
  assert.equal(await recipient.evaluate(() => document.documentElement.scrollWidth), 320);
  await recipient.getByRole("button", { name: "Create team with agent" }).click();
  await recipient.waitForURL((u) => u.pathname === "/canvas");
  const copy = await recipient.evaluate((key) => JSON.parse(localStorage.getItem(key)).societies[0], STORAGE);
  assert.equal(copy.projectType, "team");
  assert.equal(copy.people[0].prompt, prompt);
  assert.deepEqual(copy.people[0].teamIds, [copy.rootGroupId]);
});
