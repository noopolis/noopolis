import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { parse, stringify } from "yaml";
import { canalMetropolis } from "@noopolis/builder/canal-ward.js";
import { liveChecks } from "@noopolis/builder/export-checks.js";
import { liveSessionFiles } from "@noopolis/builder/live-design.js";
import { sessionInput } from "@noopolis/builder/live-input.js";
import { FORMAT } from "@noopolis/builder/model.js";
import { projectFiles } from "@noopolis/builder/spawnfile.js";
import { metropolisScene } from "@noopolis/builder/street-models.js";
import { createStreetRouter } from "@noopolis/builder/street-paths.js";
import { streetClearancePath } from "@noopolis/builder/street-clearance-path.js";
import { mergeCompanion } from "./native.js";
import { loadWorkspace, saveWorkspace } from "./workspace.js";

const car = "car:spindle-003", home = "home-amber", work = "lockside-works";

async function fixture(t, { visual, includeParking = true, bare = false, foreign = false }) {
  const root = await mkdtemp(path.join(tmpdir(), "noopolis-saved-car-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = canalMetropolis(2), files = projectFiles(project);
  const session = JSON.parse(files["live-session.json"]);
  const parking = session.parking;
  if (!includeParking) delete session.parking;
  const world = parse(files[session.world]);
  if (foreign) {
    for (const body of Object.values(world.bodies)) body.at[0] += 1000;
    for (const route of Object.values(world.routes))
      for (const clearance of Object.values(route.clearance || {}))
        for (const row of clearance.path) row[1] += 1000;
  }
  if (bare) {
    delete files[session.world];
    delete files["live-session.json"];
    world.spawnfile = "./Spawnfile";
    files.Simfile = stringify(world);
  } else {
    files[session.world] = stringify(world);
    files["live-session.json"] = JSON.stringify(session);
  }
  if (visual) files["noopolis.json"] = JSON.stringify({ format: FORMAT, society: project });
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(root, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  return { root, session, parking, world, decisions: JSON.parse(files["browser-agents.json"]).decisions };
}

for (const { label, visual, includeParking } of [
  { label: "with the visual design", visual: true, includeParking: true },
  { label: "with just native files", visual: false, includeParking: true },
  { label: "with older session metadata", visual: true, includeParking: false },
]) {
  test("the saved morning drive survives reopening and exporting " + label, async t => {
    const { root, session, parking, world, decisions } = await fixture(t, { visual, includeParking });
    const first = (await loadWorkspace(root)).view;
    const saved = await saveWorkspace(root, { revision: first.revision, society: first.society });
    assert.equal(saved.draft, false);
    const revision = JSON.parse(await readFile(path.join(root, saved.target, "live-session.json"), "utf8"));
    assert.deepEqual(revision.parking, parking);
    const reopened = (await loadWorkspace(root)).view;
    const exported = projectFiles(reopened.society), input = sessionInput(exported);
    assert.deepEqual(input.settings.parking, parking);
    assert.equal(input.settings.ticks, session.ticks);
    assert.equal(input.settings.startMinute, session.startMinute);
    assert.deepEqual(JSON.parse(exported["browser-agents.json"]).decisions, decisions);
    const compiled = parse(input.world);
    assert.deepEqual(compiled.bodies, world.bodies);
    assert.deepEqual(compiled.routes, world.routes);
    const module = path.join(root, "engine.mjs");
    await writeFile(module, liveChecks(exported["live-session.json"])["preview/engine.mjs"]);
    const { createSession } = await import(pathToFileURL(module));
    const run = createSession(input), frames = Array.from({ length: 28 }, () => run.step().frame);
    assert.deepEqual(frames[0].vehicles.find(v => v.id === car).at, world.bodies[car].at);
    const driver = frames[2].agents.find(a => a.id === "spindle-003");
    assert.equal(driver.mode, "car");
    assert.deepEqual([driver.fromParking, driver.toParking], [parking[car][home], parking[car][work]]);
    const parkedAtWork = frames.flatMap(f => f.vehicles).find(v => v.id === car && v.place === work);
    assert.ok(parkedAtWork, "the driver walks to the car and parks it at work that morning");
    assert.notDeepEqual(parkedAtWork.at, world.bodies[car].at);
  });
}

test("a copied physical Simfile recovers only parking that exists in the open city", async t => {
  for (const foreign of [false, true]) {
    const { root, parking, world } = await fixture(t, { visual: true, includeParking: false, bare: true, foreign });
    const { society } = (await loadWorkspace(root)).view;
    const input = sessionInput(projectFiles(society));
    assert.deepEqual(input.settings.parking, foreign ? undefined : parking);
    assert.deepEqual(parse(input.world).bodies, world.bodies);
  }
});

test("a different authored bay and a conflicting start are resolved by their real coordinates", () => {
  const project = canalMetropolis(2), input = sessionInput(projectFiles(project));
  const world = parse(input.world), router = createStreetRouter(metropolisScene(project));
  const original = input.settings.parking[car], body = world.bodies[car], initial = body.at;
  const garage = router.parkingSpaces(home).find(bay => !Object.values(original).includes(bay.id));
  for (const route of Object.values(world.routes)) {
    const clearance = route.clearance?.["spindle-003"];
    if (!clearance) continue;
    const parking = { ...original, [home]: garage.id };
    const path = router(route.from, route.to, "car", {
      vehicleId: car, fromParking: parking[route.from], toParking: parking[route.to],
    });
    clearance.path = streetClearancePath(path, true, true);
  }
  function recover() {
    const files = liveSessionFiles(project, { Simfile: stringify(world) });
    return JSON.parse(files["live-session.json"]).parking[car];
  }
  body.at = [...garage.at, garage.heading];
  assert.deepEqual(recover(), { [home]: garage.id, [work]: original[work] });
  body.at = initial;
  assert.deepEqual(recover(), { [work]: original[work] });
});

test("a companion fills missing parking and decision declarations while keeping edited ones", () => {
  const choice = { id: "morning", tick: 4 }, edited = { ...choice, tick: 7 };
  const design = { people: [], teams: [], liveSession: { ticks: 25, parking: { [car]: { [work]: "my-bay" } } },
    liveDecisions: [edited] };
  mergeCompanion(design, { worldFiles: { Simfile: "world" }, people: [], teams: [],
    liveSession: { ticks: 80, startMinute: 400, parking: { [car]: { [home]: "home-bay", [work]: "work-bay" } } },
    liveDecisions: [choice, { id: "return", tick: 20 }] });
  assert.deepEqual(design.liveSession, { ticks: 25, startMinute: 400,
    parking: { [car]: { [home]: "home-bay", [work]: "my-bay" } } });
  assert.deepEqual(design.liveDecisions, [edited, { id: "return", tick: 20 }]);
});
