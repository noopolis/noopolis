import { test } from "vitest";
import assert from "node:assert/strict";
import { posix } from "node:path";
import { parse } from "yaml";
import { canalWard, wardPopulation } from "./canal-ward.ts";
import { FORMAT, teamFields, validTrip, validateSociety } from "@noopolis/model";
import { buildCanvasScene } from "@noopolis/model";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CanvasPane, type CanvasActions } from "../../workbench/editor/index.ts";
import { initialView } from "../../workbench/shared/index.ts";
import { projectFromTemplate } from "./projects.ts";
import { societyPresets } from "./presets.ts";
import { designFiles } from "../export/index.ts";
import { frameIn, manifest, must, textFile, tripOf, tripsOf, type Manifest } from "./catalog-test-support.ts";

test("the adjustable society has stable residents in households, schools and workplaces", () => {
  const s = validateSociety(canalWard()), homes = s.teams.filter((t) => t.groupType === "Household");
  const sites = s.teams.filter((t) => t.groupType === "Organization");
  const homeOf = new Map(s.people.map((p) => [p.id, p.teamIds[0]]));
  assert.equal(s.people.length, 200);
  assert.equal(homes.length, 50);
  assert.equal(sites.length, 10);
  assert.equal(new Set(s.people.map((p) => p.name)).size, 200);
  assert.equal(new Set(s.people.map((p) => p.story)).size, 200);
  assert.equal(s.relations.length, 175);
  assert.equal(s.relations.filter((r) => homeOf.get(r.from) !== homeOf.get(r.to)).length, 25);
  for (const size of [2, 3, 4, 5, 6])
    assert.equal(homes.filter((h) => s.people.filter((p) => homeOf.get(p.id) === h.id).length === size).length, 10);
  for (const p of s.people) {
    assert.ok(homes.some((t) => t.id === p.teamIds[0]));
    assert.ok(sites.some((t) => t.id === p.teamIds[1]));
    assert.equal(tripsOf(p).length, 2);
    assert.ok(tripsOf(p).every(validTrip));
    assert.equal(tripOf(p, 0).from, tripOf(p, 1).to);
    assert.equal(tripOf(p, 0).to, tripOf(p, 1).from);
  }
  assert.deepEqual(s.people.filter((p) => p.seed).map((p) => p.id), ["relay-001"]);
  assert.notEqual(s.id, canalWard(32).id);
  for (const n of [1, 2, 8, 32, 49, 50]) assert.equal(canalWard(n).people.length, wardPopulation(n));
  for (const n of [0, -1, 51, NaN, 1.5]) assert.throws(() => canalWard(n), /households/);
});

test("export keeps one native agent per resident and both group memberships", () => {
  const s = canalWard(2), files = designFiles(s);
  assert.deepEqual(JSON.parse(textFile(files, "noopolis.json")), { format: FORMAT, society: s });
  assert.equal(parse(textFile(files, "Simfile")).spawnfile, "./Spawnfile");
  assert.ok(files.Moltnet);
  const manifests = Object.entries(files).filter(([name]) => name.endsWith("Spawnfile"));
  const teams = manifests.map(([name]): [string, Manifest] => [name, manifest(files, name)]).filter(([, m]) => m.kind === "team");
  const rooms = teams.flatMap(([, m]) => (m.networks || []).flatMap((n) => n.rooms));
  assert.equal(rooms.length, 4);
  assert.ok(rooms.every((r) => r.visibility === "private" && r.write_policy === "members"));
  for (const p of s.people) {
    const agent = "agents/" + p.id;
    assert.equal(manifest(files, agent + "/Spawnfile").runtime.name, "picoclaw");
    const groups = teams.filter(([, m]) => m.members.some((member) => member.id === p.id));
    assert.deepEqual(groups.map(([, m]) => m.name).sort(), [...p.teamIds].sort());
    for (const [name, m] of groups) {
      const ref = must(m.members.find((member) => member.id === p.id)).ref;
      assert.equal(posix.join(posix.dirname(name), ref), agent);
      assert.ok(rooms.some((r) => r.members.includes(m.name) && r.id === m.name));
    }
    assert.ok(textFile(files, agent + "/AGENTS.md").includes(tripOf(p, 1).departure));
    assert.ok(textFile(files, agent + "/AGENTS.md").includes(String(tripOf(p, 0).channels[0])));
  }
  const preset = must(societyPresets().find((p) => p.id === "society-canal-ward"));
  const instance = projectFromTemplate(preset);
  assert.equal(instance.projectType, "society");
  tripOf(instance.people[0], 0).to = "Edited destination";
  assert.notEqual(tripOf(instance.people[0], 0).to, tripOf(must(preset.societyPreset).people[0], 0).to);
});

test("a large canvas opens by district, then by household, then by resident", () => {
  const s = canalWard(), overview = buildCanvasScene(s), district = buildCanvasScene(s, "lockside");
  assert.equal(overview.frames.length, 6);
  assert.equal(frameIn(overview, "lockside").summary?.people, 40);
  assert.equal(frameIn(overview, "civic-life").summary?.people, 200);
  assert.equal(overview.edges.filter((edge) => edge.overlap === 40).length, 5);
  assert.equal(frameIn(district, "home-alder").summary?.people, 2);
  const home = buildCanvasScene(s, "home-alder");
  assert.deepEqual(home.actors.map((a) => a.id), ["relay-001", "echo-002"]);
  assert.deepEqual(home.edges.map((e) => e.rel?.type), ["Cares for"]);
  const site = buildCanvasScene(s, "lockside-works");
  assert.ok(site.actors.length > 1 && site.actors.every((a) => a.node.teamIds.includes("lockside-works")));
});

test("only an empty workplace offers Add a member on its folded card", (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/canvas.html") });
  t.onTestFinished(() => {
    if (previous) Object.defineProperty(globalThis, "location", previous);
    else Reflect.deleteProperty(globalThis, "location");
  });
  const s = canalWard();
  s.teams.push(teamFields("empty-desk", "Empty desk", "civic-life"));
  const ui = { ...initialView(s), page: "map" as const, view: "map" as const, focus: "civic-life", zoom: 1, memories: new Map() };
  const actions: CanvasActions = { persist() {}, toast() {}, connect() {}, drop() {}, dropSkin() {}, dropAsset() {}, dropPreset() {} };
  const html = renderToStaticMarkup(createElement(CanvasPane, { project: s, ui, revision: 0, actions, onGraph() {} }));
  const addButtons = [...html.matchAll(/class="blank-group" data-action="new-person" data-id="([^"]+)"/g)];
  assert.deepEqual(addButtons.map((m) => m[1]), ["empty-desk"]);
  assert.equal((html.match(/class="group-summary"/g) || []).length, 10);
  assert.match(html, /aria-label="Open The Canal Ledger"><span>22 agents<\/span>/);
});
