import { test } from "vitest";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { emptySociety, emptyWorkspace, type Society } from "@noopolis/model";
import { registryWorld, societyPresets, type LibraryWorkspace } from "../simulation/catalog/index.ts";
import { restoreFolder } from "../simulation/export/index.ts";
import { isSceneStart, loadNewSimulation, StartProject } from "../workbench/home/index.ts";
import { createLibraryStore } from "../workbench/library/index.ts";
import { SocietyPreview, type ViewState } from "../workbench/shared/index.ts";
import { BrowseWorkspace } from "./BrowseWorkspace.tsx";
import { readWorkspace } from "./workspace-storage.ts";
const societyPreview = (society: Society): string => renderToStaticMarkup(createElement(SocietyPreview, { society }));
const restore = (name: "location" | "localStorage", original: PropertyDescriptor | undefined): void => {
  if (original) Object.defineProperty(globalThis, name, original);
  else Reflect.deleteProperty(globalThis, name);
};

test("the landing restores the sidebar, scene loop and Our picks, and New simulation walks the V33 creation steps", async (t) => {
  const { NewSimulation } = await loadNewSimulation();
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/studio/") });
  t.onTestFinished(() => restore("location", original));
  const data: LibraryWorkspace = { ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] },
    ui: ViewState = { page: "home", start: "welcome", starterType: "society", memories: new Map(), focus: "" };
  const render = (view: ViewState = ui): string => renderToStaticMarkup(createElement(BrowseWorkspace, {
    data, ui: view, onCreate: () => {}, starter: isSceneStart(view) ? NewSimulation : StartProject, libraries: createLibraryStore(() => data, () => {}), onAction: () => {},
  }));
  const fresh = render();
  // Original landing: glass shell over scene loop, left sidebar, center banner, Our picks with original captions.
  assert.match(fresh, /^<div class="shell browse-shell has-backdrop" data-page="home"><div class="home-video"/);
  assert.match(fresh, /<aside id="project-sidebar" class="workspace-sidebar" aria-label="Workspace sidebar">/);
  assert.match(fresh, /Welcome to Noopolis/);
  assert.match(fresh, /Your projects/);
  assert.match(fresh, /No saved projects yet\./);
  assert.match(fresh, /data-action="starter" data-id="new"/);
  // No V33 blue hero, no Return to project, no World settings or Session settings on landing.
  for (const gone of [/v33h-hero/, /Build a world\./, /Return to /, /World settings/, /Session settings/]) assert.doesNotMatch(fresh, gone);
  // Our picks with original captions, always visible.
  assert.match(fresh, /data-id="society-amsterdam"[\s\S]+data-id="society-scene-brewed-awakening"[\s\S]+data-id="society-scene-covid-couple"[\s\S]+data-id="society-scene-clank-and-slop"/);
  assert.equal(fresh.match(/data-action="start-template"/g)?.length, 4);
  assert.match(fresh, /The old city on its canals, with trams, bikes and a busy crowd\./);
  assert.match(fresh, /A robot barista and Max run the café at the top of the Berlin TV tower\./);
  assert.match(fresh, /covers\/society-scene-covid-couple\.avif/);
  assert.doesNotMatch(fresh, /data-action="starter" data-id="saved"/, "Open saved appears only once a project is saved");
  for (const link of ['data-action="app-settings"', '/studio/library', '/studio/about', '"https://github.com/noopolis"', '"https://github.com/orgs/noopolis/repositories"'])
    assert.ok(fresh.includes(link), link);

  // Returning user with a saved project: sidebar lists it, Our picks stays visible, Open saved appears for mobile,
  // and landing still has no Return to project, World settings or Session settings.
  const saved = { ...registryWorld("society/new-york-times-square"), name: "Times Square, New York 2" };
  data.societies.push(saved);
  data.active = saved.id;
  const home = render();
  assert.match(home, /<aside id="project-sidebar" class="workspace-sidebar"/);
  assert.match(home, new RegExp('data-action="open-society" data-id="' + saved.id + '"'));
  assert.match(home, /Our picks/);
  assert.equal(home.match(/data-action="start-template"/g)?.length, 4);
  assert.match(home, /data-action="starter" data-id="saved"/);
  for (const gone of [/v33h-hero/, /Return to /, /World settings/, /Session settings/]) assert.doesNotMatch(home, gone);

  // Mobile saved-projects view marks the sidebar as browsing.
  assert.match(render({ ...ui, start: "saved" }), /<aside id="project-sidebar" class="workspace-sidebar is-browsing"/);

  // Vertical New simulation picker: existing sidebar, quiet rows opening in place, Amsterdam expanded by default, no 3-step wizard.
  const scene = render({ ...ui, start: "new" });
  assert.match(scene, /data-home-mode="scene"/);
  assert.match(scene, /<aside id="project-sidebar" class="workspace-sidebar"/);
  assert.doesNotMatch(scene, /home-video/);
  assert.doesNotMatch(scene, /What are you building\?/);
  assert.doesNotMatch(scene, /Review setup/);
  assert.doesNotMatch(scene, /v34-switcher/);
  assert.match(scene, /id="blank-project" class="ns-root" data-kind="society"/);
  assert.match(scene, /class="ns-btn-primary" data-start-scene=""[^>]*><span>Start Amsterdam<\/span>/);
  assert.match(scene, /data-scene-choice="empty-town"/);
  // Society, organization and team routes each open directly into the picker with that kind expanded.
  for (const kind of ["society", "organization", "team"]) {
    const view = render({ ...ui, start: kind });
    assert.match(view, new RegExp('id="blank-project" class="ns-root" data-kind="' + kind + '"'));
    assert.match(view, /class="ns-btn-primary" data-start-scene=""/);
    assert.doesNotMatch(view, /Review setup/);
  }
  // The society starts from our first pick, Amsterdam, as the design does.
  assert.match(render({ ...ui, start: "society" }), /Amsterdam[\s\S]+63 residents[\s\S]+Start Amsterdam/);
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
  // About keeps the workspace sidebar, has no video backdrop, and links the shipped notices.
  const about = render({ ...ui, page: "about" });
  assert.match(about, /<aside id="project-sidebar" class="workspace-sidebar"/);
  assert.doesNotMatch(about, /home-video/);
  assert.match(about, /Credits and third-party notices/);
  assert.ok(about.includes("/studio/third-party-notices.txt"));
  assert.ok(about.includes("/studio/font-license.txt"));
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
