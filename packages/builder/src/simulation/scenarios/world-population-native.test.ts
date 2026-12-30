import assert from "node:assert/strict";
import { test } from "vitest";
import { registryWorld } from "../catalog/index.ts";
import { amsterdamAssembly, metropolisGrid } from "../cities/index.ts";
import { cityLayout } from "../../worlds/contract/index.ts";
import { designFiles, projectFiles } from "../export/index.ts";
import { sessionInput } from "../live/index.ts";
import { populationInfo, resizeWorldPopulation } from "../world/world-population.ts";
import { readDesign, type Society } from "@noopolis/model";
import { at, loadEngine, must, readWorld, textFile } from "../world/world-test-support.ts";
import { pressShiftWorld } from "../catalog/press-shift-test-support.ts";

const { createSession } = await loadEngine();

test("a new desk worker appears in the authored press simulation without changing its script", () => {
  const press: Society = pressShiftWorld(), pressFiles = must(press.worldFiles);
  pressFiles.Simfile = "# Morning edition\n" + pressFiles.Simfile;
  const expanded = resizeWorldPopulation(press, { agents: 3 });
  const original = readWorld(pressFiles.Simfile);
  assert.deepEqual(expanded.worldFiles, press.worldFiles);
  assert.deepEqual(expanded.liveDecisions, press.liveDecisions);
  const worker = at(expanded.people, -1), workplace = at(worker.teamIds, 0);
  const files = designFiles(expanded), input = sessionInput(files);
  const reopened: Society = readDesign(textFile(files, "noopolis.json"));
  assert.deepEqual(reopened.worldFiles, press.worldFiles);
  assert.deepEqual(resizeWorldPopulation(reopened, { agents: 2 }), press);
  const world = readWorld(input.world);
  assert.equal(world.presence[worker.id], workplace);
  assert.deepEqual(world.routes, original.routes);
  assert.deepEqual(world.rules, original.rules);
  assert.deepEqual(world.places, original.places);
  assert.match(input.world, /# Morning edition/);
  const run = createSession(input);
  for (let tick = 0; tick < 12; tick++) {
    const { sample } = run.step();
    assert.ok(must(sample.occupancy[workplace]).includes(worker.id));
    if (tick === 11) assert.equal(sample.variables.printed, 1);
  }
});

test("new inhabitants of Imperial Rome join local houses and workplaces in the real native folder", () => {
  const original: Society = registryWorld("society/rome"), info = populationInfo(original);
  const placed = resizeWorldPopulation(original, { houses: info.houses + 2, agents: info.agents + 2 });
  const additions = placed.people.slice(original.people.length), city = cityLayout(placed);
  assert.deepEqual(placed.people.slice(0, original.people.length), original.people);
  assert.deepEqual(placed.teams.slice(0, original.teams.length), original.teams);
  for (const p of additions) {
    const [home, work] = p.teamIds.map(id => must(city.places.get(id), id));
    assert.ok(home && work);
    assert.equal(home.district, work.district);
    assert.ok(["forum-capitoline", "subura", "colosseum-oppian", "palatine-circus"].includes(home.district));
    assert.deepEqual(must(p.trips).map(t => [t.from, t.to]), [[home.id, work.id], [work.id, home.id]]);
  }
  const files = projectFiles(placed), input = sessionInput(files), run = createSession(input);
  const frame = run.step().frame;
  // At the 10:30 opening (#126) both morning trips have ended. Check home before departure too.
  assert.equal(input.settings.startMinute, 630);
  for (const p of additions) assert.ok(frame.agents.some(observed => observed.id === p.id && observed.place === p.teamIds[1]));
  const early = { ...placed, liveSession: { ...placed.liveSession, startMinute: 375 } };
  const morning = createSession(sessionInput(projectFiles(early))).step().frame;
  for (const p of additions) assert.ok(morning.agents.some(observed => observed.id === p.id && observed.place === p.teamIds[0]));
});

test("a real-city grid can grow its houses and residents and still open in the bundled browser engine", () => {
  const original: Society = metropolisGrid(20), beforeHomes = original.teams.filter((t) => t.groupType === "Household").length;
  const expanded = resizeWorldPopulation(original, { houses: beforeHomes + 2, agents: original.people.length + 4 });
  assert.deepEqual(expanded.people.slice(0, original.people.length), original.people);
  assert.deepEqual(expanded.teams.slice(0, original.teams.length), original.teams);
  const input = sessionInput(projectFiles(expanded));
  assert.ok(Buffer.byteLength(input.world) <= 1024 * 1024);
  const frame = createSession(input).step().frame;
  assert.equal(frame.agents.length, original.people.length + 4);
  const residents = expanded.people.slice(original.people.length);
  assert.ok(residents.some(p => p.teamIds.includes("population-home-1")));
  assert.ok(residents.every(p => frame.agents.some(agent => agent.id === p.id && agent.place === p.teamIds[0])));
});

test("extra staff in a scripted organization keep its downloadable rehearsal fully runnable", async () => {
  const base: Society = amsterdamAssembly(1);
  const extended = resizeWorldPopulation(base, { agents: base.people.length + 1, routines: false });
  const newcomer = at(extended.people, -1), files = projectFiles(extended), runtime = must(newcomer.runtime);
  assert.ok(typeof runtime === "object");
  assert.deepEqual(extended.teams, base.teams);
  assert.equal(runtime.name, "scripted-voice");
  assert.ok(must(runtime.options?.lines).every(line => typeof line === "string" && line.trim()));
  assert.ok(files["rehearse.mjs"]);
  const units: { speakers: string[] }[] = JSON.parse(textFile(files, "rehearsal.json")).units;
  assert.ok(units.some(unit => unit.speakers.includes(newcomer.id)));
});

test("reopening an extracted folder preserves adjustable actor counts and user changes in its design", async t => {
  const { mkdtemp, mkdir, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { readSource } = await import("@noopolis/model/folder");
  const { liveSessionFiles } = await import("../live/index.ts");
  const { blankProject } = await import("../catalog/index.ts");
  const initials: Society[] = [blankProject("Little city"), blankProject("Office", "organization"), pressShiftWorld()];
  for (const initial of initials) {
    const built = resizeWorldPopulation(initial, { agents: initial.people.length + 3 });
    at(built.people, -1).instructions = "Keep the visitor register.";
    const expected = populationInfo(built);
    const folder = await mkdtemp(path.join(tmpdir(), "noopolis-population-"));
    t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
    for (const [file, contents] of Object.entries(designFiles(built))) {
      const name = path.join(folder, file);
      await mkdir(path.dirname(name), { recursive: true });
      await writeFile(name, contents);
    }
    const { society } = await readSource(folder, liveSessionFiles);
    assert.ok(society, "Expected a design in " + folder);
    assert.equal(populationInfo(society).minAgents, expected.minAgents, initial.name);
    const reduced = resizeWorldPopulation(society, { agents: expected.minAgents });
    assert.ok(reduced.people.some(p => p.instructions === "Keep the visitor register."));
    const frame = createSession(sessionInput(projectFiles(reduced))).step().frame;
    assert.equal(frame.agents.length, expected.minAgents);
  }
});
