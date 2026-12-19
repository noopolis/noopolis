import assert from "node:assert/strict";
import { test } from "vitest";
import http from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import type { AddressInfo } from "node:net";
import { startNoopolis } from "../server/server.ts";
import type { Person, Society } from "@noopolis/model";
import { closed, driver, exportProjectZip, launch } from "./browser.ts";
import { FORMAT, STORAGE, teamFields } from "@noopolis/model";
import { blankProject } from "@noopolis/builder/presets";

interface Agent extends Person { prompt?: string }
interface Project extends Society { people: Agent[] }
interface Workspace { societies: Project[]; savedAgents: unknown[]; libraries: { entries: unknown[] }[] }
interface LibraryFile { name: string; entries: { kind: string; definition: { agent: Agent } }[] }
const read = (key: string): Workspace => JSON.parse(localStorage.getItem(key) ?? "null") as Workspace;
const entry = <T>(list: T[], index = 0): T => {
  const item = list[index];
  assert.ok(item !== undefined, "entry " + index + " exists");
  return item;
};

test("an author-hosted index opens in Library, supplies the canvas and exports to a second browser", { skip: !driver }, async (t) => {
  const org = blankProject("Shared night desk", "organization") as Project;
  // The builder infers a null-only parent from its default; a real parent is a group id.
  const team = teamFields as (id: string, name: string, parentId?: string) => Society["teams"][number];
  org.teams.push(team("night", "Night shift", org.rootGroupId));
  const index = {
    format: "noopolis.library.v1", id: "studio", name: "Signal studio", entries: [
      { id: "staff", kind: "organization", name: org.name, url: "./desk.json" },
      { id: "relay", kind: "agent", name: "Relay", description: "A night editor", url: "./relay.json" },
    ],
  };
  const prompt = "Verify both sources before the nightly bulletin.\n";
  const files: Record<string, unknown> = {
    "/releases/library.json": index,
    "/releases/desk.json": { format: FORMAT, society: org },
    "/releases/relay.json": { format: "noopolis.agent.v1", agent: { id: "relay", name: "Relay", role: "Editor", prompt, runtime: "daimon" } },
  };
  let urls: (string | undefined)[] = [];
  const host = http.createServer((req, res) => {
    urls.push(req.url);
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (req.url === "/index") { res.writeHead(302, { Location: "/releases/library.json" }); return res.end(); }
    const body = files[req.url ?? ""];
    res.writeHead(body ? 200 : 404, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body || {}));
  });
  await new Promise<void>((done) => host.listen(0, "127.0.0.1", done));
  const shared = "http://127.0.0.1:" + (host.address() as AddressInfo).port + "/index";
  t.onTestFinished(() => closed(host));
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-library-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const { server, url, token } = await startNoopolis({ folder: dir });
  t.onTestFinished(() => closed(server));
  const official = await fetch(new URL("library.json", url));
  assert.equal(official.headers.get("access-control-allow-origin"), "*");
  const example = entry((await official.json() as { entries: { url: string }[] }).entries);
  assert.equal((await fetch(new URL(example.url, url))).headers.get("access-control-allow-origin"), "*");
  assert.equal((await fetch(new URL("api/workspace", url), { headers: { "X-Noopolis-Token": token } })).headers.get("access-control-allow-origin"), null);
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1320, height: 820 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const library = () => page.getByRole("link", { name: "Library", exact: true }).click();
  // A project page reaches the Library through the project menu.
  const projectLibrary = async () => {
    await page.locator(".v33-project-trigger").click();
    await page.getByRole("menuitem", { name: /^Library/ }).click();
  };
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  const article = (name: string) => page.getByRole("article", { name, exact: true });
  const snapshot = (): Promise<Workspace> => page.evaluate(read, STORAGE as string);
  // The source picker is a menu: its sources, then the import action.
  const source = page.getByRole("button", { name: "Library source", exact: true });
  const chooseSource = async (name: string) => {
    await source.click();
    await page.getByRole("menuitem", { name, exact: true }).click();
  };
  const visibleHeaders = () => page.locator("header:visible").evaluateAll((els) => els.map((el) => el.className));

  await page.goto(url);
  // V33 Home has no sidebar; its Library link opens the Library, which brings the workspace sidebar back.
  const sidebar = page.getByRole("complementary", { name: "Workspace sidebar" });
  await page.getByRole("link", { name: "Library", exact: true }).waitFor();
  assert.equal(await page.locator("aside:visible").count(), 0);
  await library();
  await sidebar.getByRole("navigation", { name: "Library categories" }).waitFor();
  assert.equal(await page.locator("aside:visible").count(), 1);
  assert.deepEqual(await visibleHeaders(), ["topbar", "library-page-head"]);
  const header = page.getByRole("banner");
  // The page names its category in its own heading; the header holds the search.
  assert.equal(await page.locator(".library-page-head").getByRole("heading", { level: 1 }).isVisible(), true);
  assert.equal(await header.getByRole("searchbox", { name: /^Search / }).isVisible(), true);
  assert.deepEqual(await sidebar.getByRole("navigation", { name: "Workspace", exact: true }).getByRole("link").allInnerTexts(), ["Projects", "Library", "About"]);
  assert.equal(await page.locator('nav[aria-label="Open project"], main nav').count(), 0);
  // By element, not role: the modal import dialog hides the page from the accessibility tree.
  const results = page.locator("main");
  const boundsBeforeImport = await results.boundingBox();
  await chooseSource("Import library…");
  const importDialog = page.getByRole("dialog", { name: "Import library" });
  await importDialog.waitFor();
  assert.deepEqual(await results.boundingBox(), boundsBeforeImport);
  assert.ok(await importDialog.getByLabel("Library JSON URL").evaluate((node) => node === document.activeElement));
  await page.keyboard.press("Escape");
  await importDialog.waitFor({ state: "hidden" });
  await chooseSource("Import library…");
  await page.getByLabel("Library JSON URL").fill(shared);
  await btn("Import from URL").click();
  await article(org.name).waitFor();
  assert.equal(await source.innerText(), index.name);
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
  await projectLibrary();
  assert.equal(await page.locator("aside:visible").count(), 1);
  assert.deepEqual(await visibleHeaders(), ["topbar", "library-page-head"]);
  assert.equal(await sidebar.getByRole("link", { name: "Project canvas" }).isVisible(), true);
  await sidebar.getByRole("navigation", { name: "Library categories" }).getByRole("button", { name: /Agents/ }).click();
  // An agent from someone else's library opens in the editor through its details, as a copy for My library.
  await article("Relay").getByRole("button", { name: "View details" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Customize in My library" }).click();
  const profileEditor = page.getByRole("dialog", { name: "Edit agent" });
  assert.equal(await profileEditor.getByLabel("AGENTS.md").inputValue(), prompt);
  await profileEditor.getByRole("button", { name: "Cancel" }).click();
  assert.equal((await snapshot()).savedAgents.length, 0);
  await page.getByLabel("Add inside").selectOption("night");
  await article("Relay").getByRole("button", { name: "Add", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/canvas");
  // The V33 person sheet keeps saving with the agent's configuration.
  await page.getByRole("button", { name: /^Configure / }).click();
  await btn("Save agent to My library").click();
  const first = entry(entry((await snapshot()).societies).people);
  assert.notEqual(first.id, "relay");
  assert.deepEqual(first.teamIds, ["night"]);
  assert.equal(first.prompt, prompt);
  assert.deepEqual(urls.slice(3), ["/releases/relay.json"]);

  urls = [];
  delete files["/releases/relay.json"];
  await page.reload();
  // V33 adds to the world from Find's Add to world.
  await page.locator(".v33-tools-bar").getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("button", { name: "Add to world", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search components" }).fill("Relay");
  const paletteItem = page.locator(".palette-entry").filter({ hasText: "Signal studio" }).filter({ hasText: "Relay" });
  assert.equal(await paletteItem.getAttribute("draggable"), "true");
  await paletteItem.click();
  await page.waitForFunction((key: string) => (JSON.parse(localStorage.getItem(key) ?? "null") as Workspace).societies[0]?.people.length === 2, STORAGE as string);
  assert.equal(new Set(entry((await snapshot()).societies).people.map((a) => a.id)).size, 2);
  assert.deepEqual(urls, []);
  const folder = unzipSync(await readFile(await exportProjectZip(page)));
  assert.equal(strFromU8(folder["agents/" + first.id + "/AGENTS.md"] ?? new Uint8Array()), prompt);

  // The project menu left the top bar; the inspector opens the agent's organization and saves it.
  await page.locator("#inspector").getByRole("button", { name: "Work: " + org.name, exact: true }).click();
  await btn("Save organization to My library").click();
  await projectLibrary();
  await chooseSource("My library");
  const download = page.waitForEvent("download");
  await btn("Export library").click();
  await page.getByLabel("Library name").fill("Editor's shelf");
  await btn("Download JSON").click();
  const file = await download;
  const bytes = await readFile(await file.path());
  const saved = JSON.parse(bytes.toString("utf8")) as LibraryFile;
  assert.equal(saved.name, "Editor's shelf");
  assert.deepEqual(saved.entries.map((e) => e.kind), ["organization", "agent"]);
  assert.equal(entry(saved.entries, 1).definition.agent.teamIds, undefined);
  assert.equal(entry(saved.entries, 1).definition.agent.prompt, prompt);

  await chooseSource(index.name);
  files["/releases/library.json"] = { unexpected: true };
  await btn("Refresh").click();
  await page.getByRole("alert").getByText(/Expected a noopolis.library/).waitFor();
  assert.equal(entry((await snapshot()).libraries).entries.length, 2);
  await btn("Remove library").click();
  await page.getByRole("dialog", { name: "Remove library?" }).getByRole("button", { name: "Remove library", exact: true }).click();
  assert.equal((await snapshot()).libraries.length, 0);
  assert.equal(entry((await snapshot()).societies).people.length, 2);
  assert.deepEqual(errors, []);

  const recipient = await browser.newPage({ viewport: { width: 320, height: 700 } });
  await recipient.goto(new URL("/library", url).href);
  const phoneSidebar = recipient.getByRole("complementary", { name: "Workspace sidebar" });
  await phoneSidebar.getByRole("button", { name: "Library source", exact: true }).click();
  await recipient.getByRole("menuitem", { name: "Import library…", exact: true }).click();
  await recipient.getByRole("tab", { name: "JSON file" }).click();
  await recipient.locator('input[type="file"][accept*="json"]').setInputFiles({ name: file.suggestedFilename(), mimeType: "application/json", buffer: bytes });
  await recipient.getByRole("article", { name: org.name }).waitFor();
  await phoneSidebar.getByLabel("Library category").selectOption("agents");
  assert.equal(await recipient.evaluate(() => document.documentElement.scrollWidth), 320);
  await recipient.getByRole("button", { name: "Create team with agent" }).click();
  await recipient.waitForURL((u) => u.pathname === "/canvas");
  const copy = entry((await recipient.evaluate(read, STORAGE as string)).societies);
  assert.equal(copy.projectType, "team");
  assert.equal(entry(copy.people).prompt, prompt);
  assert.deepEqual(entry(copy.people).teamIds, [copy.rootGroupId]);
});
