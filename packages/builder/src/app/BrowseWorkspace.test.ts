import { test } from "vitest";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { emptySociety, emptyWorkspace, type Society } from "@noopolis/model";
import { registryWorld, societyPresets, type LibraryWorkspace } from "../simulation/catalog/index.ts";
import { restoreFolder } from "../simulation/export/index.ts";
import { StartProject } from "../workbench/home/index.ts";
import { designWorkspace } from "../workbench/home/home-fixtures-test-support.ts";
import { createLibraryStore } from "../workbench/library/index.ts";
import { SocietyPreview, type ViewState } from "../workbench/shared/index.ts";
import { BrowseWorkspace } from "./BrowseWorkspace.tsx";
import { readWorkspace } from "./workspace-storage.ts";
const societyPreview = (society: Society): string => renderToStaticMarkup(createElement(SocietyPreview, { society }));
const restore = (name: "location" | "localStorage", original: PropertyDescriptor | undefined): void => {
  if (original) Object.defineProperty(globalThis, name, original);
  else Reflect.deleteProperty(globalThis, name);
};

test("the V33 home has no sidebar, keeps every start in reach and walks a new simulation through its three steps", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/studio/") });
  t.onTestFinished(() => restore("location", original));
  const data: LibraryWorkspace = { ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] },
    ui: ViewState = { page: "home", start: "welcome", starterType: "society", memories: new Map(), focus: "" };
  const render = (view: ViewState = ui): string => renderToStaticMarkup(createElement(BrowseWorkspace, {
    data, ui: view, onCreate: () => {}, starter: StartProject, libraries: createLibraryStore(() => data, () => {}), onAction: () => {},
  }));
  const fresh = render();
  // One column under the top bar: no sidebar, no scene loop, no old welcome.
  assert.match(fresh, /^<div class="shell browse-shell" data-page="home"><header class="topbar">/);
  for (const gone of [/<aside\b/, /home-video/, /Welcome to Noopolis/, /Your projects/, /welcome-tools/]) assert.doesNotMatch(fresh, gone);
  assert.match(fresh, /Build a world\. <br\/>Watch it unfold\./);
  assert.ok(fresh.includes('data-action="starter" data-id="new"'), "New simulation opens step one");
  assert.ok(fresh.includes('data-action="starter" data-id="projects"'), "View all opens the library");
  // Nothing saved: no Return button, and our picks fill the cards, each starting its copy.
  assert.doesNotMatch(fresh, /Return to/);
  assert.match(fresh, /data-id="society-amsterdam"[\s\S]+data-id="society-scene-brewed-awakening"[\s\S]+data-id="society-scene-covid-couple"/);
  assert.equal(fresh.match(/data-action="start-template"/g)?.length, 4);
  assert.match(fresh, /covers\/society-scene-covid-couple\.avif/);
  for (const link of ['data-action="app-settings"', 'data-action="starter" data-id="saved">Open saved', '/studio/library', '/studio/about', '"https://github.com/noopolis"'])
    assert.ok(fresh.includes(link), link);
  // With nothing open there is no project to set up.
  assert.doesNotMatch(fresh, /World settings|Session settings/);
  const saved = { ...registryWorld("society/new-york-times-square"), name: "Times Square, New York 2" };
  data.societies.push(saved);
  data.active = saved.id;
  const home = render();
  assert.match(home, /Continue working/);
  assert.match(home, new RegExp('class="v33h-return" data-action="open-society" data-id="' + saved.id + '">Return to Times Square, New York 2'));
  assert.match(home, new RegExp('data-action="open-society" data-id="' + saved.id + '" aria-label="Open Times Square, New York 2" aria-current="true"'));
  assert.match(home, /Society · \d+ people/);
  // World settings and Session settings open the open project with its outline or its run setup.
  for (const [label, panel] of [["World settings", "outline"], ["Session settings", "session"]])
    assert.match(home, new RegExp('href="/studio/canvas\\?project=' + saved.id + '&amp;panel=' + panel + '"[^>]*>' + label));
  // The design's saved projects: each card's line and picture come from its data.
  data.societies = designWorkspace().societies;
  data.active = "society-amsterdam";
  const designed = render();
  for (const [name, line, art] of [["Amsterdam", "Society · 63 people", "society"], ["Canal Studio", "Team · 6 desks", "team"], ["Winter study", "Amsterdam · Jan 18", "study"]])
    assert.match(designed, new RegExp('aria-label="Open ' + name + '"[^>]*><span class="v33h-art" data-art="' + art + '"[^>]*></span><span class="v33h-card-text"><b>' + name + "</b><small>" + line));
  // Step one: what are you building, three kinds.
  const choose = render({ ...ui, start: "new" });
  assert.match(choose, /What are you building\?/);
  for (const kind of ["team", "organization", "society"]) assert.ok(choose.includes('data-action="starter" data-id="' + kind + '"'), kind);
  assert.match(choose, /<li class="lit" aria-current="step">1 · Choose a world/);
  // Steps two and three for each kind: the same card, a name to configure, then a review that creates it.
  for (const kind of ["society", "organization", "team"]) {
    const configure = render({ ...ui, start: kind });
    assert.match(configure, new RegExp('id="blank-project" class="v33h-setup" data-kind="' + kind + '" data-step="configure"'));
    assert.match(configure, /Configure your /);
    assert.match(configure, /<input name="name"/);
    assert.match(configure, new RegExp('data-action="starter" data-id="' + kind + '-review"[^>]*>Review setup ›'));
    const review = render({ ...ui, start: kind + "-review" });
    assert.match(review, /Review your /);
    assert.match(review, /Preview · (?:Sample configuration|Empty start)/);
    assert.match(review, /<li class="lit">1 · Choose a world<\/li><li class="lit">2 · Configure<\/li><li class="lit" aria-current="step">3 · Review/);
    assert.match(review, /type="submit" class="v33h-cta v33h-primary">(?:Open sample|Create \w+) ›/);
    assert.doesNotMatch(review, /<input name="name"/);
  }
  // The society starts from our first pick, Amsterdam, as the design does.
  assert.match(render({ ...ui, start: "society" }), /placeholder="Amsterdam"[\s\S]+63 residents · People, places and services[\s\S]+Amsterdam · Day 1/);
  // The preset chooser opens on Our picks: each pick with its own line, before the kinds.
  ui.start = "presets";
  ui.starterType = "picks";
  const picks = render();
  assert.match(picks, /Choose a preset/);
  assert.match(picks, /aria-label="Preset type"><button[^>]*data-id="picks"[^>]*aria-pressed="true"[^>]*>Our picks/);
  assert.match(picks, /data-id="society-amsterdam"[\s\S]+data-id="society-scene-brewed-awakening"[\s\S]+data-id="society-scene-covid-couple"[\s\S]+data-id="society-scene-clank-and-slop"/);
  assert.match(picks, /robot barista and Max run the café/);
  assert.doesNotMatch(picks, /data-id="society-tokyo"/);
  ui.starterType = "organization";
  const organizations = render();
  assert.match(organizations, /data-id="preset-clank-and-slop"/);
  assert.doesNotMatch(organizations, /data-id="society-press-shift"/);
  // About shares the sidebar-free shell.
  assert.doesNotMatch(render({ ...ui, page: "about" }), /<aside\b/);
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
