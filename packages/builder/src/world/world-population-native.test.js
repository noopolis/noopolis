import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { canalMetropolis, registryWorld } from "../presets/index.js";
import { cityLayout } from "../worlds/contract/index.ts";
import { designFiles, projectFiles } from "../simulation/export/index.ts";
import { engineModule, sessionInput } from "../simulation/live/index.ts";
import { populationInfo, resizeWorldPopulation } from "./world-population.js";

const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));

test("a new desk worker appears in the authored press simulation without changing its script", () => {
  const press = registryWorld("organization/press-shift");
  press.worldFiles.Simfile = "# Morning edition\n" + press.worldFiles.Simfile;
  const expanded = resizeWorldPopulation(press, { agents: 3 });
  const original = parse(press.worldFiles.Simfile);
  assert.deepEqual(expanded.worldFiles, press.worldFiles);
  assert.deepEqual(expanded.liveDecisions, press.liveDecisions);
  const worker = expanded.people.at(-1);
  const files = designFiles(expanded), input = sessionInput(files);
  const reopened = JSON.parse(files["noopolis.json"]).society;
  assert.deepEqual(reopened.worldFiles, press.worldFiles);
  assert.deepEqual(resizeWorldPopulation(reopened, { agents: 2 }), press);
  const world = parse(input.world);
  assert.equal(world.presence[worker.id], worker.teamIds[0]);
  assert.deepEqual(world.routes, original.routes);
  assert.deepEqual(world.rules, original.rules);
  assert.deepEqual(world.places, original.places);
  assert.match(input.world, /# Morning edition/);
  const run = createSession(input);
  for (let tick = 0; tick < 12; tick++) {
    const { sample } = run.step();
    assert.ok(sample.occupancy[worker.teamIds[0]].includes(worker.id));
    if (tick === 11) assert.equal(sample.variables.printed, 1);
  }
});

test("new inhabitants of Rome and Ostia join local houses and workplaces in the real native folder", () => {
  const original = registryWorld("society/roman-empire"), info = populationInfo(original);
  const placed = resizeWorldPopulation(original, { houses: info.houses + 2, agents: info.agents + 2 });
  const additions = placed.people.slice(original.people.length), city = cityLayout(placed);
  assert.deepEqual(placed.people.slice(0, original.people.length), original.people);
  assert.deepEqual(placed.teams.slice(0, original.teams.length), original.teams);
  for (const p of additions) {
    const [home, work] = p.teamIds.map(id => city.places.get(id));
    assert.equal(home.district, work.district);
    assert.ok(["rome", "ostia", "pompeii"].includes(home.district));
    assert.deepEqual(p.trips.map(t => [t.from, t.to]), [[home.id, work.id], [work.id, home.id]]);
  }
  const files = projectFiles(placed), input = sessionInput(files), run = createSession(input);
  const frame = run.step().frame;
  for (const p of additions) assert.ok(frame.agents.some(observed => observed.id === p.id && observed.place === p.teamIds[0]));
});

test("the original 200-agent Canal can grow past 50 houses and still open in the bundled browser engine", () => {
  const original = canalMetropolis(), expanded = resizeWorldPopulation(original, { houses: 51, agents: 204 });
  assert.deepEqual(expanded.people.slice(0, original.people.length), original.people);
  assert.deepEqual(expanded.teams.slice(0, original.teams.length), original.teams);
  const input = sessionInput(projectFiles(expanded));
  assert.ok(Buffer.byteLength(input.world) <= 1024 * 1024);
  const frame = createSession(input).step().frame;
  assert.equal(frame.agents.length, 204);
  const residents = expanded.people.slice(original.people.length);
  assert.ok(residents.some(p => p.teamIds.includes("population-home-1")));
  assert.ok(residents.every(p => frame.agents.some(agent => agent.id === p.id && agent.place === p.teamIds[0])));
});

test("extra staff in a scripted organization keep its downloadable rehearsal fully runnable", async () => {
  const { wardAssembly } = await import("../presets/index.js");
  const base = wardAssembly(1);
  const extended = resizeWorldPopulation(base, { agents: base.people.length + 1, routines: false });
  const newcomer = extended.people.at(-1), files = projectFiles(extended);
  assert.deepEqual(extended.teams, base.teams);
  assert.equal(newcomer.runtime.name, "scripted-voice");
  assert.ok(newcomer.runtime.options.lines.every(line => typeof line === "string" && line.trim()));
  assert.ok(files["rehearse.mjs"]);
  assert.ok(JSON.parse(files["rehearsal.json"]).units.some(unit => unit.speakers.includes(newcomer.id)));
});

test("reopening an extracted folder preserves adjustable actor counts and user changes in its design", async t => {
  const { mkdtemp, mkdir, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { readSource } = await import("@noopolis/model/folder");
  const { liveSessionFiles } = await import("../simulation/live/index.ts");
  const { blankProject } = await import("../presets/index.js");
  for (const initial of [blankProject("Little city"), blankProject("Office", "organization"), registryWorld("organization/press-shift")]) {
    const built = resizeWorldPopulation(initial, { agents: initial.people.length + 3 });
    built.people.at(-1).instructions = "Keep the visitor register.";
    const expected = populationInfo(built);
    const folder = await mkdtemp(path.join(tmpdir(), "noopolis-population-"));
    t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
    for (const [file, contents] of Object.entries(designFiles(built))) {
      const name = path.join(folder, file);
      await mkdir(path.dirname(name), { recursive: true });
      await writeFile(name, contents);
    }
    const { society } = await readSource(folder, liveSessionFiles);
    assert.equal(populationInfo(society).minAgents, expected.minAgents, initial.name);
    const reduced = resizeWorldPopulation(society, { agents: expected.minAgents });
    assert.ok(reduced.people.some(p => p.instructions === "Keep the visitor register."));
    const frame = createSession(sessionInput(projectFiles(reduced))).step().frame;
    assert.equal(frame.agents.length, expected.minAgents);
  }
});
