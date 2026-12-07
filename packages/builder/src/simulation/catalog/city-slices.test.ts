import { afterAll, test } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { posix } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import {
  FORMAT, MAX_WORLD_UTF8_BYTES, buildCanvasScene, compileProject, isHousehold, teamFields, utf8ByteLength, validTrip, validateSociety,
  type Society,
} from "@noopolis/model";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CanvasPane, type CanvasActions } from "../../workbench/editor/index.ts";
import { initialView } from "../../workbench/shared/index.ts";
import { amsterdamJordaan, berlinSpandauerVorstadt } from "./city-slices.ts";
import { gridSociety, metropolisGrid } from "./grid-sample.ts";
import { amsterdamSociety } from "./amsterdam-society.ts";
import { projectFromTemplate } from "./projects.ts";
import { societyPresets } from "./presets.ts";
import { designFiles } from "../export/index.ts";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../live/index.ts";
import { frameIn, manifest, must, textFile, tripOf, tripsOf, type Manifest } from "./catalog-test-support.ts";

interface Engine { createSession(input: SessionInput): LiveSession }

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-slice-live-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
await writeFile(moduleFile, engineModule());
const { createSession } = (await import(pathToFileURL(moduleFile).href)) as Engine;

test("real-city slices have valid households, workplaces, trips and private rooms", () => {
  for (const [label, slice] of [
    ["amsterdam-jordaan", amsterdamJordaan()],
    ["berlin-spandauer-vorstadt", berlinSpandauerVorstadt({ government: true })],
  ] as const) {
    const s = validateSociety(slice);
    const homes = s.teams.filter(isHousehold);
    const sites = s.teams.filter((t) => t.groupType === "Organization");
    const validPlaces = new Set([...s.teams.map((t) => t.id), ...(s.outdoorPlaces ?? []).map((p) => p.id)]);
    assert.equal(homes.length, 8, label + " homes");
    assert.ok(s.people.length >= 24, label + " people");
    assert.equal(new Set(s.people.map((p) => p.name)).size, s.people.length);
    for (const p of s.people) {
      assert.ok(homes.some((h) => h.id === p.teamIds[0]), p.id + " home");
      assert.ok(sites.some((w) => w.id === p.teamIds[1]), p.id + " workplace");
      const trips = tripsOf(p);
      assert.ok(trips.length >= 2 && trips.every(validTrip), p.id + " trips");
      assert.equal(trips[0]?.from, p.teamIds[0]);
      assert.equal(trips.at(-1)?.to, p.teamIds[0]);
      for (const tr of trips) assert.ok(validPlaces.has(tr.from) && validPlaces.has(tr.to), p.id + " " + tr.id);
    }
  }
  for (const n of [1, 2, 4, 8, 20]) assert.equal(gridSociety(n).teams.filter(isHousehold).length, n);
  for (const n of [1, 2, 4, 8, 20]) assert.equal(metropolisGrid(n).teams.filter(isHousehold).length, n);
  for (const n of [0, -1, 21, NaN, 1.5]) assert.throws(() => gridSociety(n), /households/);
});

test("export keeps one native agent per resident and both group memberships", () => {
  const s = gridSociety(2), files = designFiles(s);
  assert.deepEqual(JSON.parse(textFile(files, "noopolis.json")), { format: FORMAT, society: s });
  assert.equal(parse(textFile(files, "Simfile")).spawnfile, "./Spawnfile");
  assert.ok(files.Moltnet);
  const manifests = Object.entries(files).filter(([name]) => name.endsWith("Spawnfile"));
  const teams = manifests.map(([name]): [string, Manifest] => [name, manifest(files, name)]).filter(([, m]) => m.kind === "team");
  const rooms = teams.flatMap(([, m]) => (m.networks || []).flatMap((n) => n.rooms));
  assert.ok(rooms.length >= 4);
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
  const preset = must(societyPresets().find((p) => p.id === "society-amsterdam-jordaan"));
  const instance = projectFromTemplate(preset);
  assert.equal(instance.projectType, "society");
  tripOf(instance.people[0], 0).to = "Edited destination";
  assert.notEqual(tripOf(instance.people[0], 0).to, tripOf(must(preset.societyPreset).people[0], 0).to);
});

test("small real-city examples compile deterministically under 1 MB and run live through morning commutes", { timeout: 120_000 }, () => {
  for (const [label, make] of [
    ["amsterdam-jordaan", () => amsterdamJordaan()],
    ["berlin-spandauer-vorstadt", () => berlinSpandauerVorstadt({ government: true })],
  ] as const) {
    const s = validateSociety(make());
    s.liveSession = { ...s.liveSession, startMinute: 465 };
    const files = compileProject(s, liveSessionFiles);
    const simfile = String(files["preview/Simfile"]);
    const bytes = utf8ByteLength(simfile);
    assert.ok(bytes > 0 && bytes <= MAX_WORLD_UTF8_BYTES, `${label} Simfile is ${bytes} bytes`);
    const repeat = validateSociety(make());
    repeat.liveSession = { ...repeat.liveSession, startMinute: 465 };
    assert.equal(String(compileProject(repeat, liveSessionFiles)["preview/Simfile"]), simfile);

    const session = createSession(sessionInput(files));
    assert.deepEqual(session.warnings, [], label + " warnings");
    let sawMovement = false;
    let sawTransit = false;
    let sawWorkplaceArrival = false;
    const workplaces = new Set(s.teams.filter((t) => t.groupType === "Organization").map((t) => t.id));
    for (let tick = 0; tick <= 600; tick++) {
      const { frame, sample } = session.step();
      if (sample.transit.length > 0 || frame.agents.some((a) => Boolean(a.route))) sawMovement = true;
      if (frame.vehicles?.some((v) => v.service)) sawTransit = true;
      if (frame.agents.some((a) => a.place && workplaces.has(a.place))) sawWorkplaceArrival = true;
    }
    assert.ok(sawMovement, label + " residents move during the morning");
    assert.ok(sawTransit, label + " real transit vehicles run");
    assert.ok(sawWorkplaceArrival, label + " residents arrive at workplaces");
  }
});

test("a large real-city canvas opens by district, then by household, then by resident", () => {
  const s = amsterdamSociety(), overview = buildCanvasScene(s), district = buildCanvasScene(s, "jordaan");
  assert.equal(overview.frames.length, 5);
  assert.ok((frameIn(overview, "jordaan").summary?.people ?? 0) >= 13);
  assert.ok((frameIn(overview, "negen-straatjes").summary?.people ?? 0) >= 12);
  assert.ok(frameIn(district, "home-hoekstra"));
  assert.equal(district.actors.filter((a) => a.node.teamIds.includes("home-hoekstra")).length, 4);
  const home = buildCanvasScene(s, "home-hoekstra");
  assert.equal(home.actors.length, 4);
  assert.ok(home.edges.some((e) => e.rel?.type === "Cares for"));
  const site = buildCanvasScene(s, "jordaan-school");
  assert.ok(site.actors.length > 1 && site.actors.every((a) => a.node.teamIds.includes("jordaan-school")));
});

test("only an empty district offers Add a member on its folded card", (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/canvas.html") });
  t.onTestFinished(() => {
    if (previous) Object.defineProperty(globalThis, "location", previous);
    else Reflect.deleteProperty(globalThis, "location");
  });
  const s: Society = amsterdamSociety();
  s.teams.push(teamFields("empty-desk", "Empty desk", null));
  const ui = { ...initialView(s), page: "map" as const, view: "map" as const, zoom: 1, memories: new Map() };
  const actions: CanvasActions = { persist() {}, toast() {}, connect() {}, drop() {}, dropSkin() {}, dropAsset() {}, dropPreset() {} };
  const html = renderToStaticMarkup(createElement(CanvasPane, { project: s, ui, revision: 0, actions, onGraph() {} }));
  const addButtons = [...html.matchAll(/class="blank-group" data-action="new-person" data-id="([^"]+)"/g)];
  assert.deepEqual(addButtons.map((m) => m[1]), ["empty-desk"]);
  assert.equal((html.match(/class="group-summary"/g) || []).length, 5);
  assert.match(html, /aria-label="Open Jordaan"><span>\d+ groups · \d+ agents<\/span>/);
});
