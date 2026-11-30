import { test } from "vitest";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tsImport } from "tsx/esm/api";
const { BrowseWorkspace } = await tsImport("./BrowseWorkspace.jsx", import.meta.url);
import { registryWorld, societyPresets } from "../simulation/catalog/index.ts";
import { emptyWorkspace, STORAGE } from "@noopolis/model";
import { readWorkspace } from "./workspace-storage.ts";
import { restoreFolder } from "../simulation/export/index.ts";
import { SocietyPreview } from "../workbench/shared/index.ts";
const societyPreview = (society) => renderToStaticMarkup(createElement(SocietyPreview, { society }));

test("Home keeps the canvas empty and provides direct creation actions with or without saved projects", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/studio/") });
  t.onTestFinished(() => (original ? Object.defineProperty(globalThis, "location", original) : delete globalThis.location));
  const data = emptyWorkspace(),
    ui = { page: "home", start: "welcome", starterType: "society" };
  const render = () => renderToStaticMarkup(createElement(BrowseWorkspace, { data, ui }));
  const fresh = render();
  assert.match(fresh, /Welcome to Noopolis/);
  assert.doesNotMatch(fresh, /aria-label="(?:Canvas|Project canvas)"/);
  assert.doesNotMatch(fresh, /aria-label="Agents"/);
  assert.doesNotMatch(fresh, /Evening edition|data-frame=|data-node=|data-action="export"/i);
  assert.match(fresh, /No saved projects yet/);
  const saved = { ...registryWorld("society/evening-edition"), name: "Evening edition 2" };
  data.societies.push(saved);
  data.active = saved.id;
  const home = render();
  const [sidebar, canvas] = home.split('<section class="viewport welcome-canvas"');
  assert.equal((home.match(/<aside\b/g) || []).length, 1);
  assert.match(sidebar, /aria-label="Workspace">[\s\S]+Projects<\/span>[\s\S]+Library<\/span>[\s\S]+Your projects/);
  assert.match(sidebar, /Evening edition 2/);
  assert.doesNotMatch(sidebar, /Welcome to Noopolis/);
  assert.match(canvas, /Welcome to Noopolis/);
  assert.match(canvas, /Welcome to Noopolis<\/h1>[\s\S]+A visual builder for societies of AI agents[\s\S]+class="welcome-tools"/);
  assert.ok(sidebar.includes('data-action="delete-project" data-id="' + saved.id + '"'));
  assert.doesNotMatch(canvas, /Evening edition|data-frame=|data-node=|class="cast-strip"/i);
  for (const kind of ["society", "organization", "presets", "saved"])
    assert.ok(canvas.includes('data-action="starter" data-id="' + kind + '"'));
  for (const kind of ["society", "organization", "team"]) {
    ui.start = kind;
    assert.ok(render().includes('id="blank-project" data-kind="' + kind + '"'));
  }
  ui.start = "presets";
  ui.starterType = "organization";
  assert.match(render(), /data-id="preset-clank-and-slop"/);
});

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("welcome links preserve the editor and saved projects are searchable with the same menu on a phone", { skip: !driver }, async (t) => {
  const { chromium } = await import(driver);
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  context.setDefaultTimeout(6000);
  const home = new URL("../../dist/offline.html", import.meta.url).href;
  await page.goto(home);
  for (const [name, url] of [["Spawnfile", "https://spawnfile.com/"], ["Simfile", "https://simfile.org/"]]) {
    await page.context().route(url, (route) => route.fulfill({ body: name, contentType: "text/plain" }));
    const link = page.locator(".canvas-greeting").getByRole("link", { name, exact: true });
    assert.equal(await link.getAttribute("href"), url);
    const opened = page.waitForEvent("popup");
    await link.click();
    const external = await opened;
    await external.waitForURL(url);
    assert.equal(await external.evaluate(() => window.opener === null), true);
    await external.close();
    assert.equal(page.url(), home);
  }
  const ecosystem = page.getByRole("navigation", { name: "Our open-source ecosystem" });
  assert.deepEqual(await ecosystem.getByRole("link").evaluateAll(links => links.map(link => link.href)), [
    "https://spawnfile.com/", "https://simfile.org/", "https://moltnet.dev/", "https://github.com/noopolis",
  ]);
  await page.getByRole("link", { name: "About", exact: true }).click();
  await page.getByRole("heading", { name: "About Noopolis" }).waitFor();
  assert.equal(await page.getByRole("link", { name: "About", exact: true }).getAttribute("aria-current"), "page");
  await page.getByRole("link", { name: "Projects", exact: true }).click();
  await page.waitForURL(home);
  const saved = registryWorld("society/evening-edition"), other = { ...structuredClone(saved), id: "second-edition", name: "Second edition" };
  const data = { ...emptyWorkspace(), societies: [saved, other], active: saved.id };
  await page.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify(data)), [STORAGE, data]);
  await page.reload();
  const nav = page.getByRole("navigation", { name: "Workspace" });
  const title = page.getByRole("heading", { name: "Your projects" });
  const search = page.getByRole("searchbox", { name: "Search saved projects" });
  const open = page.getByRole("button", { name: "Open saved" });
  await search.waitFor();
  const menu = await nav.boundingBox(), heading = await title.boundingBox();
  assert.ok(menu.y + menu.height <= heading.y);
  assert.equal(await nav.getByRole("link", { name: "Projects", exact: true }).getAttribute("aria-current"), "page");
  await search.fill("Second");
  assert.equal(await page.locator(".recent-project:visible").count(), 1);
  await search.press("Escape");
  assert.equal(await page.locator(".recent-project:visible").count(), 2);
  await page.setViewportSize({ width: 320, height: 740 });
  assert.deepEqual(await nav.getByRole("link").allTextContents(), ["Projects", "Library", "About"]);
  assert.equal(await nav.getByRole("button").count(), 0);
  assert.ok(await nav.getByRole("link").evaluateAll(links => links.every(link => link.scrollWidth <= link.clientWidth + 1)));
  assert.equal(await title.isVisible(), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await open.click();
  assert.ok(await search.evaluate((el) => el === document.activeElement));
  await search.fill("no match");
  await page.getByText("No matching projects.").waitFor();
  await search.press("Escape");
  assert.ok(await title.isVisible());
  await search.press("Escape");
  assert.ok(await open.evaluate((el) => el === document.activeElement));
  await open.click();
  await search.fill("Second");
  await search.press("Enter");
  await page.waitForURL((url) => url.searchParams.get("page") === "canvas");
  assert.equal(await page.locator(".project-nameplate").innerText(), other.name);
  assert.equal(new URL(page.url()).searchParams.get("project"), other.id);
  const otherTab = await context.newPage();
  await otherTab.goto(home);
  await otherTab.locator(".recent-project").filter({ hasText: saved.name }).click();
  await otherTab.waitForURL((url) => url.searchParams.get("project") === saved.id);
  await page.reload();
  assert.equal(await page.locator(".project-nameplate").innerText(), other.name);
});

test("the society picker draws each preset's real groups, agents and connections", () => {
  const diagrams = societyPresets.map(({ societyPreset: s }) => {
    const svg = societyPreview(s);
    assert.equal((svg.match(/<rect /g) || []).length, s.teams.length);
    assert.equal((svg.match(/<circle /g) || []).length, s.people.reduce((n, p) => n + Math.max(1, p.teamIds.length), 0));
    assert.ok((svg.match(/<path /g) || []).length >= s.relations.length);
    assert.doesNotMatch(svg, /NaN|Infinity/);
    return svg;
  });
  assert.equal(new Set(diagrams).size, societyPresets.length);
  const solo = { id: "solo", teams: [], people: [{ id: "a", teamIds: [] }], relations: [] };
  assert.doesNotMatch(societyPreview(solo), /<rect /);
  assert.match(societyPreview(solo), /<circle /);
});

test("visiting a fresh static workspace or empty folder needs no seeded project", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null } });
  t.onTestFinished(() =>
    original ? Object.defineProperty(globalThis, "localStorage", original) : delete globalThis.localStorage,
  );
  assert.deepEqual(readWorkspace(), emptyWorkspace());
  const data = emptyWorkspace();
  const folder = { name: "New folder", key: "example-key", revision: "empty", source: "empty", society: null };
  assert.deepEqual(restoreFolder(folder, data, assert.fail), { s: null, dirty: false });
  assert.deepEqual(data, emptyWorkspace());
});
