import { test } from "vitest";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { emptySociety, emptyWorkspace, STORAGE, type Society } from "@noopolis/model";
import { registryWorld, societyPresets, type LibraryWorkspace } from "../simulation/catalog/index.ts";
import { restoreFolder } from "../simulation/export/index.ts";
import { StartProject } from "../workbench/home/index.ts";
import { createLibraryStore } from "../workbench/library/index.ts";
import { SocietyPreview, type ViewState } from "../workbench/shared/index.ts";
import { BrowseWorkspace } from "./BrowseWorkspace.tsx";
import { readWorkspace } from "./workspace-storage.ts";
import { launchChrome } from "../../scripts/chrome-driver.ts";
const societyPreview = (society: Society): string => renderToStaticMarkup(createElement(SocietyPreview, { society }));
const driver = process.env["NOOPOLIS_PLAYWRIGHT"];
const restore = (name: "location" | "localStorage", original: PropertyDescriptor | undefined): void => {
  if (original) Object.defineProperty(globalThis, name, original);
  else Reflect.deleteProperty(globalThis, name);
};

test("Home keeps the canvas empty and provides direct creation actions with or without saved projects", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/studio/") });
  t.onTestFinished(() => restore("location", original));
  const data: LibraryWorkspace = { ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] },
    ui: ViewState = { page: "home", start: "welcome", starterType: "society", memories: new Map(), focus: "" };
  const render = (view: ViewState = ui): string => renderToStaticMarkup(createElement(BrowseWorkspace, {
    data, ui: view, onCreate: () => {}, starter: StartProject, libraries: createLibraryStore(() => data, () => {}), onAction: () => {},
  }));
  const fresh = render();
  assert.match(fresh, /Welcome to Noopolis/);
  // The scene loop runs behind the whole shell, top bar and sidebar included, which then turn to glass.
  assert.match(fresh, /^<div class="shell browse-shell has-backdrop" data-page="home"><div class="home-video" aria-hidden="true">[\s\S]+<aside\b/);
  assert.doesNotMatch(fresh, /aria-label="(?:Canvas|Project canvas)"/);
  assert.doesNotMatch(fresh, /aria-label="Agents"/);
  assert.doesNotMatch(fresh, /Times Square, New York|data-frame=|data-node=|data-action="export"/i);
  assert.match(fresh, /No saved projects yet/);
  // Nothing saved yet: no Open saved button that would open an empty list.
  assert.ok(!fresh.includes('data-action="starter" data-id="saved"'));
  // Our picks: one heading and the four stories as cover cards, each the one way in, before the new simulation card.
  assert.match(fresh, /<h2 id="our-picks-heading">Our picks<\/h2>[\s\S]+data-id="society-amsterdam"[\s\S]+data-id="society-scene-brewed-awakening"[\s\S]+data-id="society-scene-covid-couple"[\s\S]+data-id="society-scene-clank-and-slop"[\s\S]+class="welcome-tools"/);
  assert.equal(fresh.match(/data-action="start-template"/g)?.length, 4);
  assert.match(fresh, /covers\/society-scene-covid-couple\.avif/);
  assert.doesNotMatch(fresh, /Play the newsroom|Explore Amsterdam/);
  const saved = { ...registryWorld("society/new-york-times-square"), name: "Times Square, New York 2" };
  data.societies.push(saved);
  data.active = saved.id;
  const home = render();
  const [sidebar = "", canvas = ""] = home.split('<section class="viewport welcome-canvas"');
  assert.equal((home.match(/<aside\b/g) || []).length, 1);
  assert.match(sidebar, /aria-label="Workspace">[\s\S]+Projects<\/span>[\s\S]+Library<\/span>[\s\S]+Your projects/);
  assert.match(sidebar, /Times Square, New York 2/);
  assert.doesNotMatch(sidebar, /Welcome to Noopolis/);
  assert.match(canvas, /Welcome to Noopolis/);
  assert.match(canvas, /Welcome to Noopolis<\/h1>[\s\S]+Design teams and cities of AI agents visually[\s\S]+class="welcome-tools"/);
  assert.ok(sidebar.includes('data-action="delete-project" data-id="' + saved.id + '"'));
  assert.doesNotMatch(canvas, /Times Square, New York|data-frame=|data-node=|class="cast-strip"/i);
  // One start: a new simulation, and the saved projects.
  for (const kind of ["society", "saved"])
    assert.ok(canvas.includes('data-action="starter" data-id="' + kind + '"'));
  for (const kind of ["organization", "presets"])
    assert.ok(!canvas.includes('data-action="starter" data-id="' + kind + '"'));
  assert.match(canvas, /New simulation/);
  for (const kind of ["society", "organization", "team"]) {
    ui.start = kind;
    assert.match(render(), new RegExp('id="blank-project"[^>]* data-kind="' + kind + '"'));
  }
  // The new simulation form starts blank and offers real cities first, one card each, as pictures.
  ui.start = "society";
  const form = render();
  // The chooser and the About page draw no loop and keep the opaque shell.
  for (const page of [form, render({ ...ui, page: "about" })]) assert.doesNotMatch(page, /home-video|has-backdrop/);
  assert.match(form, /New simulation/);
  assert.match(form, /role="radio" aria-checked="true" aria-label="Empty town"/);
  assert.match(form, /aria-label="Our picks"[\s\S]+aria-label="Real cities"[\s\S]+aria-label="Made-up worlds"/);
  // Amsterdam is a pick (the busy city) and once among the real cities (empty, or another ready-made start).
  assert.equal(form.split('aria-label="Real cities"')[1]?.match(/aria-label="Amsterdam"/g)?.length, 1);
  assert.match(form, /Creating in<\/span> <strong>Empty town<\/strong>/);
  assert.doesNotMatch(form, /<select/);
  assert.match(form, /data-action="starter" data-id="organization"[^>]*>Start an organization/);
  // The preset chooser opens on Our picks: each pick with its own line, before the kinds.
  ui.start = "presets";
  ui.starterType = "picks";
  const picks = render();
  assert.match(picks, /aria-label="Preset type"><button[^>]*data-id="picks"[^>]*aria-pressed="true"[^>]*>Our picks/);
  assert.match(picks, /data-id="society-amsterdam"[\s\S]+data-id="society-scene-brewed-awakening"[\s\S]+data-id="society-scene-covid-couple"[\s\S]+data-id="society-scene-clank-and-slop"/);
  assert.match(picks, /robot barista and Max run the café/);
  assert.doesNotMatch(picks, /data-id="society-tokyo"/);
  ui.starterType = "organization";
  const organizations = render();
  assert.match(organizations, /data-id="preset-clank-and-slop"/);
  // One newsroom to play: the Amsterdam press shift is retired.
  assert.doesNotMatch(organizations, /data-id="society-press-shift"/);
});

test("welcome links preserve the editor and saved projects are searchable with the same menu on a phone", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const home = new URL("../../dist/offline.html", import.meta.url).href;
  await page.goto(home);
  for (const [name, url] of [["Spawnfile", "https://spawnfile.com/"], ["Simfile", "https://simfile.org/"]] as const) {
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
  assert.deepEqual(await ecosystem.getByRole("link").evaluateAll((links: HTMLAnchorElement[]) => links.map(link => link.href)), [
    "https://spawnfile.com/", "https://simfile.org/", "https://moltnet.dev/", "https://github.com/noopolis",
  ]);
  await page.getByRole("link", { name: "About", exact: true }).click();
  await page.getByRole("heading", { name: "About Noopolis" }).waitFor();
  assert.equal(await page.getByRole("link", { name: "About", exact: true }).getAttribute("aria-current"), "page");
  await page.getByRole("link", { name: "Projects", exact: true }).click();
  await page.waitForURL(home);
  const saved = registryWorld("society/new-york-times-square"), other = { ...structuredClone(saved), id: "second-edition", name: "Second edition" };
  const data = { ...emptyWorkspace(), societies: [saved, other], active: saved.id };
  await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [STORAGE, data] as const);
  await page.reload();
  const nav = page.getByRole("navigation", { name: "Workspace" });
  const title = page.getByRole("heading", { name: "Your projects" });
  const searchBtn = page.getByRole("button", { name: "Search saved projects" });
  const open = page.getByRole("button", { name: "Open saved" });
  await searchBtn.waitFor();
  const menu = await nav.boundingBox(), heading = await title.boundingBox();
  assert.ok(menu && heading && menu.y + menu.height <= heading.y);
  assert.equal(await nav.getByRole("link", { name: "Projects", exact: true }).getAttribute("aria-current"), "page");
  await searchBtn.click();
  const search = page.getByRole("searchbox", { name: "Search saved projects" });
  await search.fill("Second");
  assert.equal(await page.locator(".search-modal .recent-project").count(), 1);
  await search.press("Escape");
  assert.equal(await page.locator(".search-modal .recent-project").count(), 2);
  await search.press("Escape");
  assert.equal(await page.locator(".search-modal").count(), 0);
  await page.setViewportSize({ width: 320, height: 740 });
  assert.deepEqual(await nav.getByRole("link").allTextContents(), ["Projects", "Library", "About"]);
  assert.equal(await nav.getByRole("button").count(), 0);
  assert.ok(await nav.getByRole("link").evaluateAll((links: HTMLElement[]) => links.every(link => link.scrollWidth <= link.clientWidth + 1)));
  assert.equal(await title.isVisible(), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await open.click();
  await searchBtn.click();
  assert.ok(await search.evaluate((el) => el === document.activeElement));
  await search.fill("no match");
  await page.getByText("No matching projects.").waitFor();
  await search.press("Escape");
  assert.ok(await title.isVisible());
  await search.press("Escape");
  await searchBtn.click();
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
  const diagrams = societyPresets().map(({ societyPreset: s }) => {
    assert.ok(s);
    const svg = societyPreview(s);
    assert.equal((svg.match(/<rect /g) || []).length, s.teams.length);
    assert.equal((svg.match(/<circle /g) || []).length, s.people.reduce((n, p) => n + Math.max(1, p.teamIds.length), 0));
    assert.ok((svg.match(/<path /g) || []).length >= s.relations.length);
    assert.doesNotMatch(svg, /NaN|Infinity/);
    return svg;
  });
  assert.equal(new Set(diagrams).size, societyPresets().length);
  const solo: Society = { ...emptySociety("Solo"), id: "solo",
    people: [{ id: "a", name: "A", role: "", teamIds: [], story: "", goal: "", instructions: "", tools: [], mnemeId: "" }] };
  assert.doesNotMatch(societyPreview(solo), /<rect /);
  assert.match(societyPreview(solo), /<circle /);
});

test("visiting a fresh static workspace or empty folder needs no seeded project", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null } });
  t.onTestFinished(() => restore("localStorage", original));
  assert.deepEqual(readWorkspace(), emptyWorkspace());
  const data = emptyWorkspace();
  const folder = { name: "New folder", key: "example-key", revision: "empty", source: "empty", society: null };
  assert.deepEqual(restoreFolder(folder, data, assert.fail), { s: null, dirty: false });
  assert.deepEqual(data, emptyWorkspace());
});
