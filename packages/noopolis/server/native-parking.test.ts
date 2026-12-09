import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test, type TestContext } from "vitest";
import { parse, stringify } from "yaml";
import { metropolisGrid } from "@noopolis/builder/presets";
import { liveChecks, projectFiles } from "@noopolis/builder/export";
import { liveSessionFiles, sessionInput } from "@noopolis/builder/live";
import { FORMAT, setAgentMind, type Society } from "@noopolis/model";
import { createStreetRouter, metropolisScene, streetClearancePath } from "@noopolis/builder/worlds";
import { mergeCompanion } from "@noopolis/model/folder";
import { loadWorkspace, saveWorkspace } from "./workspace.ts";

type Pose = number[];
type Parking = Record<string, Record<string, string>>;
type Files = Record<string, string>;
interface Route { from: string; to: string; clearance?: Record<string, { path: number[][] }> }
interface World { bodies: Record<string, { at: Pose }>; routes: Record<string, Route>; spawnfile?: string }
interface Session { world: string; parking?: Parking; ticks: number; startMinute: number }
interface Input { world: string; settings: { parking?: Parking; ticks: number; startMinute: number } }
interface Frame {
  vehicles: { id: string; at: Pose; place?: string }[];
  agents: { id: string; mode: string; fromParking?: string; toParking?: string }[];
}
interface Bay { id: string; at: Pose; heading: number }
interface Router {
  (from: string, to: string, mode: string, options: object): unknown;
  parkingSpaces(place: string): Bay[];
}
interface Engine { createSession(input: Input): { step(): { frame: Frame } } }
interface Fixture { visual: boolean; includeParking?: boolean; bare?: boolean; foreign?: boolean }

const files = (society: Society | undefined): Files => {
  assert.ok(society);
  return projectFiles(society) as Files;
};
const input = (exported: Files): Input => sessionInput(exported) as Input;
const json = <T>(text: string | undefined): T => JSON.parse(text ?? "null") as T;
const readWorld = (text: string | undefined): World => parse(text ?? "") as World;

const driverId = "nora-lin", car = "car:" + driverId, home = "home-1", work = "north-press";

function drivingCity(): Society {
  const project = metropolisGrid(2) as Society;
  const driver = project.people.find((p) => p.id === driverId);
  assert.ok(driver?.trips?.length);
  for (const trip of driver.trips) {
    if (trip.id === "out" || trip.id === "back") {
      trip.mode = "Car";
      trip.departure = trip.id === "out" ? "07:30" : "18:00";
    }
  }
  driver.trips = driver.trips.filter((t) => t.id === "out" || t.id === "back");
  // The drive is about parking: its people are LLM agents, so the native files hold the whole organization at the root.
  for (const person of project.people) setAgentMind(person, { body: "llm" });
  return project;
}

async function fixture(t: TestContext, { visual, includeParking = true, bare = false, foreign = false }: Fixture) {
  const root = await mkdtemp(path.join(tmpdir(), "noopolis-saved-car-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const project = drivingCity(), output = files(project);
  const session = json<Session>(output["live-session.json"]);
  const parking = session.parking;
  if (!includeParking) delete session.parking;
  const physical = readWorld(output[session.world]);
  if (foreign) {
    for (const body of Object.values(physical.bodies)) body.at[0] = (body.at[0] ?? 0) + 1000;
    for (const route of Object.values(physical.routes))
      for (const clearance of Object.values(route.clearance || {}))
        for (const row of clearance.path) row[1] = (row[1] ?? 0) + 1000;
  }
  if (bare) {
    delete output[session.world];
    delete output["live-session.json"];
    physical.spawnfile = "./Spawnfile";
    output.Simfile = stringify(physical);
  } else {
    output[session.world] = stringify(physical);
    output["live-session.json"] = JSON.stringify(session);
  }
  if (visual) output["noopolis.json"] = JSON.stringify({ format: FORMAT, society: project });
  for (const [name, content] of Object.entries(output)) {
    const target = path.join(root, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  return { root, session, parking, world: physical, decisions: json<{ decisions: unknown }>(output["browser-agents.json"]).decisions };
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
    const revision = json<Session>(await readFile(path.join(root, saved.target, "live-session.json"), "utf8"));
    assert.deepEqual(revision.parking, parking);
    const reopened = (await loadWorkspace(root)).view;
    const exported = files(reopened.society), opened = input(exported);
    assert.deepEqual(opened.settings.parking, parking);
    assert.equal(opened.settings.ticks, session.ticks);
    assert.equal(opened.settings.startMinute, session.startMinute);
    assert.deepEqual(json<{ decisions: unknown }>(exported["browser-agents.json"]).decisions, decisions);
    const compiled = readWorld(opened.world);
    assert.deepEqual(compiled.bodies, world.bodies);
    assert.deepEqual(compiled.routes, world.routes);
    const module = path.join(root, "engine.mjs");
    await writeFile(module, (liveChecks(exported["live-session.json"]) as Files)["preview/engine.mjs"] ?? "");
    const { createSession } = await import(pathToFileURL(module).href) as Engine;
    const run = createSession(opened), frames = Array.from({ length: 1800 }, () => run.step().frame);
    assert.deepEqual(frames[0]?.vehicles.find(v => v.id === car)?.at, world.bodies[car]?.at);
    const driver = frames.flatMap(f => f.agents).find(a => a.id === driverId && a.mode === "car");
    assert.equal(driver?.mode, "car");
    assert.deepEqual([driver?.fromParking, driver?.toParking], [parking?.[car]?.[home], parking?.[car]?.[work]]);
    const parkedAtWork = frames.flatMap(f => f.vehicles).find(v => v.id === car && v.place === work);
    assert.ok(parkedAtWork, "the driver walks to the car and parks it at work that morning");
    assert.notDeepEqual(parkedAtWork.at, world.bodies[car]?.at);
  });
}

test("a copied physical Simfile recovers only parking that exists in the open city", async t => {
  for (const foreign of [false, true]) {
    const { root, parking, world } = await fixture(t, { visual: true, includeParking: false, bare: true, foreign });
    const { society } = (await loadWorkspace(root)).view;
    const recovered = input(files(society));
    assert.deepEqual(recovered.settings.parking, foreign ? undefined : parking);
    assert.deepEqual(parse(recovered.world).bodies, world.bodies);
  }
});

test("a different authored bay and a conflicting start are resolved by their real coordinates", () => {
  const project = drivingCity(), opened = input(files(project));
  const physical = readWorld(opened.world), router = createStreetRouter(metropolisScene(project)) as Router;
  const original = opened.settings.parking?.[car] ?? {}, body = physical.bodies[car], initial = body?.at;
  const garage = router.parkingSpaces(home).find(bay => !Object.values(original).includes(bay.id));
  assert.ok(body && initial && garage);
  for (const route of Object.values(physical.routes)) {
    const clearance = route.clearance?.[driverId];
    if (!clearance) continue;
    const parking: Record<string, string | undefined> = { ...original, [home]: garage.id };
    const path = router(route.from, route.to, "car", {
      vehicleId: car, fromParking: parking[route.from], toParking: parking[route.to],
    });
    clearance.path = streetClearancePath(path as Parameters<typeof streetClearancePath>[0], true, true) as number[][];
  }
  function recover() {
    const recovered = liveSessionFiles(project, { Simfile: stringify(physical) }) as Files;
    return json<Session>(recovered["live-session.json"]).parking?.[car];
  }
  body.at = [...garage.at, garage.heading];
  assert.deepEqual(recover(), { [home]: garage.id, [work]: original[work] });
  body.at = initial;
  assert.deepEqual(recover(), { [work]: original[work] });
});

test("a companion fills missing parking and decision declarations while keeping edited ones", () => {
  const choice = { id: "morning", tick: 4 }, edited = { ...choice, tick: 7 };
  const empty = { id: "parking", name: "Parking", description: "", people: [], teams: [], relations: [] };
  const design: Society = { ...empty, liveSession: { ticks: 25, parking: { [car]: { [work]: "my-bay" } } },
    liveDecisions: [edited] };
  mergeCompanion(design, { ...empty, worldFiles: { Simfile: "world" },
    liveSession: { ticks: 80, startMinute: 400, parking: { [car]: { [home]: "home-bay", [work]: "work-bay" } } },
    liveDecisions: [choice, { id: "return", tick: 20 }] }, liveSessionFiles);
  assert.deepEqual(design.liveSession, { ticks: 25, startMinute: 400,
    parking: { [car]: { [home]: "home-bay", [work]: "my-bay" } } });
  assert.deepEqual(design.liveDecisions, [edited, { id: "return", tick: 20 }]);
});
