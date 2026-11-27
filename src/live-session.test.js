import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parse, stringify } from "yaml";
import { pressShift } from "./press-shift.js";
import { projectFiles } from "./spawnfile.js";
import { sessionInput } from "./live-input.js";
import { configureWeather } from "./simulation.js";
import { frameTransition } from "./live-motion.js";
import { liveChecks } from "./export-checks.js";
import { canalWard } from "./canal-ward.js";
import { validateSociety } from "./model.js";
import { blankProject } from "./projects.js";

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-live-test-"));
test.after(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
const checked = liveChecks('{"ticks":30,"world":"Simfile"}');
assert.equal(createHash("sha256").update(checked["preview/engine.mjs"]).digest("hex"), JSON.parse(checked["preview/engine-versions.json"]).sha256);
await writeFile(moduleFile, checked["preview/engine.mjs"]);
const { createSession } = await import(pathToFileURL(moduleFile));
function run(p) {
  const input = sessionInput(projectFiles(p)), session = createSession(input);
  return { ticks: Array.from({ length: input.settings.ticks }, () => session.step()), session };
}

test("the exported newsroom uses the same cast, weather, room transport and place-bound press on every loop", () => {
  const project = validateSociety(pressShift());
  const { ticks, session } = run(project);
  assert.deepEqual(ticks, run(project).ticks);
  assert.deepEqual(ticks[4].frame.agents.find(a => a.id === "kit"), { id: "kit", from: "desk", to: "press", progress: 0.5 });
  assert.deepEqual(ticks[6].sample.occupancy.press, ["kit"]);
  assert.equal(ticks[8].sample.variables.printed, 1);
  assert.deepEqual(session.organization.read("kit", { network: "daily", room: "newsroom" }).messages.map(m => m.from), ["mara", "kit", "mara"]);
  assert.equal(ticks[11].frame.weather.wet, 1);
  assert.ok(ticks[14].frame.weather.rain < 0.05 && ticks[14].frame.weather.wet > 0.6);
  assert.equal(ticks[23].frame.weather.wet, 0);
  const edit = parse(project.worldFiles.Simfile);
  edit.routes.crossing.travel_ticks = 11;
  project.worldFiles.Simfile = stringify(edit);
  const late = run(project).ticks;
  assert.deepEqual(late[13].sample.occupancy.press, ["kit"]);
  assert.equal(late.at(-1).sample.variables.printed, 0);
  project.liveDecisions = project.liveDecisions.filter(d => d.id !== "leave-desk");
  assert.equal(run(project).ticks.at(-1).sample.variables.printed, 0);
});

test("probability endpoints and seed changes affect native draws and preserve replay", () => {
  const project = pressShift();
  configureWeather(project, { mode: "weighted", chance: 0, interval: 2 });
  project.liveSession = { ...project.liveSession, mode: "weighted", chance: 0 };
  const dry = run(project).ticks;
  assert.ok(dry.every(t => t.frame.weather.rain === 0 && t.messages.length === 0 && t.frame.agents.every(a => a.place === "desk")));
  configureWeather(project, { mode: "weighted", chance: 100, interval: 2 });
  project.liveSession.chance = 100;
  assert.ok(run(project).ticks.every(t => t.frame.weather.rain > 0.7));
  configureWeather(project, { mode: "weighted", chance: 50, interval: 2 });
  project.liveSession.chance = 55;
  const mixed = run(project).ticks;
  assert.deepEqual(mixed, run(project).ticks);
  const world = parse(project.worldFiles.Simfile);
  world.clock.seed = "another-edition";
  project.worldFiles.Simfile = stringify(world);
  assert.notDeepEqual(mixed.map(t => t.frame.weather.rain), run(project).ticks.map(t => t.frame.weather.rain));
  configureWeather(project, null);
  const clear = run(project).ticks;
  assert.equal(clear[3].frame.weather, undefined);
  assert.deepEqual(clear[9].messages, []);
  assert.equal(liveChecks(projectFiles(project)["live-session.json"])["preview/weather.mcp.cjs"], undefined);
});

test("agent decisions see only public readings and messages in their room", () => {
  const project = pressShift(), world = parse(project.worldFiles.Simfile);
  world.variables.weather_rain.scope = "agent:kit";
  project.worldFiles.Simfile = stringify(world);
  project.liveDecisions = project.liveDecisions.filter(d => d.id !== "editor-brief");
  const { ticks } = run(project);
  assert.ok(ticks[8].sample.variables.weather_rain > 0.5);
  assert.deepEqual(ticks[1].messages, []);
  assert.deepEqual(ticks[9].messages, []);
});

test("an empty world can play and export weather before it has a cast", () => {
  const project = blankProject("Rain garden");
  configureWeather(project, { mode: "scripted", pattern: ["rain"], interval: 1 });
  const files = projectFiles(project), { ticks, session } = run(project);
  assert.equal(parse(files.Simfile).spawnfile, undefined);
  assert.equal(files.Spawnfile, undefined);
  assert.equal(session.organization, null);
  assert.ok(ticks.at(-1).frame.weather.wet > 0.9);
  assert.deepEqual(ticks[0].frame.agents, []);
});

test("a household shares its real members with the workplace and the authored commute keeps its duration", () => {
  const ward = canalWard(1);
  const input = sessionInput(projectFiles(ward)), session = createSession(input);
  assert.equal(input.settings.world, "preview/Simfile");
  const actor = ward.people[0], target = actor.teamIds[1];
  const duration = Math.ceil(actor.trips[0].minutes / 5);
  let departure, arrival;
  for (let i = 0; i < 24; i++) {
    const { frame } = session.step();
    const a = frame.agents.find(a => a.id === actor.id);
    if (a.from && departure === undefined) departure = i;
    if (a.place === target && arrival === undefined) arrival = i;
    assert.equal(frame.agents.filter(a => a.id === actor.id).length, 1);
  }
  assert.equal(arrival - departure, duration);
  assert.equal(input.settings.warnings.length, 0);
});

test("motion interpolates confirmed transit and never interpolates between loops", () => {
  const frame = (tick, agent, loop = 0) => ({ tick, loop, agents: [{ id: "a", ...agent }] });
  const midway = frame(2, { from: "home", to: "work", progress: 0.5 });
  const arrival = frame(3, { place: "work" });
  assert.equal(frameTransition(midway, arrival)(0.5).agents[0].progress, 0.75);
  assert.equal(frameTransition(midway, arrival)(1), arrival);
  assert.equal(frameTransition(arrival, frame(0, { place: "home" }, 1)), null);
});
