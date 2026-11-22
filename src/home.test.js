import test from "node:test";
import assert from "node:assert/strict";
import { workspace } from "./views.js";
import { bulletinDesign } from "./bulletin-example.js";
import { emptyWorkspace, readWorkspace } from "./model.js";
import { restoreFolder } from "./io.js";
import { societyPresets } from "./projects.js";
import { societyPreview } from "./society-preview.js";

test("Home keeps the canvas empty and provides direct creation actions with or without saved projects", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/studio/") });
  t.after(() => (original ? Object.defineProperty(globalThis, "location", original) : delete globalThis.location));
  const data = emptyWorkspace(),
    ui = { page: "home", start: "welcome", starterType: "society" };
  const render = () => workspace(data, data.societies[0], ui, null);
  const fresh = render();
  assert.match(fresh, /Welcome to Noopolis/);
  assert.doesNotMatch(fresh, /Evening edition|data-frame=|data-node=|data-action="export"/i);
  assert.match(fresh, /No saved projects yet/);
  const saved = { ...bulletinDesign(), name: "Evening edition 2" };
  data.societies.push(saved);
  data.active = saved.id;
  const home = render();
  const [sidebar, canvas] = home.split('<section class="viewport welcome-canvas"');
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
  t.after(() =>
    original ? Object.defineProperty(globalThis, "localStorage", original) : delete globalThis.localStorage,
  );
  assert.deepEqual(readWorkspace(), emptyWorkspace());
  const data = emptyWorkspace();
  const folder = { name: "New folder", key: "example-key", revision: "empty", source: "empty", society: null };
  assert.deepEqual(restoreFolder(folder, data, assert.fail), { s: null, dirty: false });
  assert.deepEqual(data, emptyWorkspace());
});
