import { openPlaceFinder } from "../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse, stringify } from "yaml";
import { canAddCanalRoutines } from "./canal-routines.ts";
import { canalWard } from "./canal-ward.ts";
import { sessionInput } from "../live/index.ts";
import { dropNode, emptyWorkspace, STORAGE, validateSociety, simulationSource } from "@noopolis/model";
import type { Society, Workspace } from "@noopolis/model";
import { adoptSavedCanalRoutines, streetTrafficSetting } from "./saved-street-settings.ts";
import { projectFiles } from "../export/index.ts";
import { projectFromTemplate } from "./projects.ts";
import { at, must, textFile, tripOf, tripsOf } from "./catalog-test-support.ts";

const legacyCity = (): Society => {
  const project: Society = { ...canalWard(2), id: "my-saved-city", sceneRenderer: "metropolis" };
  delete must(project.liveSession).publicTransport;
  return project;
};
const inputFor = (project: Society) => sessionInput(projectFiles(project));
const simfile = (project: Society) => parse(textFile(must(project.worldFiles), "Simfile"));

test("a saved Canal timetable upgrade keeps edited trips, custom residents, parks and native world settings", () => {
  const project = legacyCity();
  const world = parse(simulationSource(project));
  world.clock.seed = "my-weather";
  project.worldFiles = { Simfile: stringify(world) };
  const existing = [{ id: "rose-garden", name: "Rose Garden", district: "lockside", kind: "park" }];
  project.outdoorPlaces = structuredClone(existing);
  tripOf(project.people[2], 0).minutes = 42;
  const edited = structuredClone(tripsOf(project.people[2]));
  project.people.push({ ...structuredClone(at(project.people, 0)), id: "new-resident", trips: undefined });
  const { id, from, to, departure, mode, minutes, channels } = tripOf(project.people[0], 0);
  tripsOf(project.people[0])[0] = { channels, minutes, mode, departure, to, from, id };
  assert.equal(canAddCanalRoutines(project, world), true);
  adoptSavedCanalRoutines(project, world);
  assert.deepEqual(tripsOf(project.people[2]), edited);
  assert.equal(at(project.people, -1).trips, undefined);
  assert.deepEqual(project.outdoorPlaces, existing);
  assert.equal(tripsOf(project.people[0]).find(t => t.id === "park-break")?.to, "Rose Garden");
  assert.ok(tripOf(project.people[0], 0).party);
  assert.equal(tripOf(project.people[0], 0).party, tripOf(project.people[1], 0).party);
  assert.equal(simfile(project).clock.seed, "my-weather");
  assert.equal(canAddCanalRoutines(project, world), false);
  const saved = structuredClone(project);
  adoptSavedCanalRoutines(project, world);
  assert.deepEqual(project, saved);
  const native = legacyCity();
  const fixedRoutes = { places: { home: { label: "My home" } }, routes: {} };
  const original = structuredClone(native);
  adoptSavedCanalRoutines(native, fixedRoutes);
  assert.deepEqual(native, original);
});

test("automated rail requires an enabled session or an authored world odometer", () => {
  const project = legacyCity(), world = parse(simulationSource(project));
  assert.equal(streetTrafficSetting(project, world, inputFor(project)), "off");
  const session: NonNullable<Society["liveSession"]> = { streetTraffic: false };
  project.liveSession = session;
  assert.equal(streetTrafficSetting(project, world, inputFor(project)), "off");
  project.sceneRenderer = "city";
  session.streetTraffic = true;
  assert.equal(streetTrafficSetting(project, world, inputFor(project)), "on");
  project.cityArchitecture = "roman";
  assert.equal(streetTrafficSetting(project, world, inputFor(project)), null);
  delete project.cityArchitecture;
  world.variables = { street_traffic_distance: { initial: 27, scope: "global" } };
  const files = { Simfile: stringify(world) };
  project.worldFiles = files;
  session.streetTraffic = false;
  const compiled = inputFor(project);
  assert.equal(streetTrafficSetting(project, world, compiled), "source");
  assert.deepEqual(parse(compiled.world).variables.street_traffic_distance, world.variables.street_traffic_distance);
  assert.equal(parse(compiled.world).generators?.street_traffic_odometer, undefined);
  delete world.variables.street_traffic_distance;
  world.generators = { street_traffic_odometer: { kind: "deterministic", variable: "custom_distance", delta_eq: "1" } };
  world.variables.custom_distance = { scope: "global", initial: 0, range: "0..10000" };
  files.Simfile = stringify(world);
  delete session.streetTraffic;
  assert.equal(parse(inputFor(project).world).variables.street_traffic_distance, undefined);
});

test("an edited district keeps its park and its trips when the city is saved as a preset", () => {
  const project = legacyCity();
  adoptSavedCanalRoutines(project, parse(simulationSource(project)));
  const park = at(project.outdoorPlaces, 0);
  dropNode(project, must(project.teams.find(t => t.id === park.district)));
  validateSociety(project);
  assert.equal(park.district, project.id);
  const copy = projectFromTemplate({
    id: "saved-city", source: "", root: "", name: "Cloned town", teams: [], people: [], relations: [], societyPreset: project,
  });
  assert.equal(at(copy.outdoorPlaces, 0).district, copy.id);
  assert.ok(inputFor(copy).places[park.id]);
});

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("the Session upgrades a saved city in place and independently switches street traffic", {
  skip: !driver, timeout: 40000,
}, async t => {
  const project = legacyCity();
  tripOf(project.people[2], 0).minutes = 43;
  const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1280, height: 840 } });
  const errors: string[] = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.context().setOffline(true);
  await page.addInitScript(({ key, workspace }: { key: string; workspace: Workspace }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
  }, { key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } });
  const url = new URL(process.env.NOOPOLIS_TEST_PAGE || "../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  await page.goto(url.href);
  const session = page.getByRole("button", { name: "Edit live session" });
  const apply = page.getByRole("button", { name: "Apply and restart" });
  const trigger = page.getByRole("button", { name: "Find a place", exact: true });
  const park = page.getByRole("option", { name: "Lockside Park", exact: true });
  const upgrade = page.getByRole("checkbox", { name: "Add school runs and park breaks" });
  const traffic = page.getByRole("combobox", { name: "Automated rail service" });
  const saved = (): Promise<Society> =>
    page.evaluate((key: string) => JSON.parse(localStorage.getItem(key) ?? "null").societies[0], STORAGE);
  const original = await openPlaceFinder(page);
  assert.equal(await park.count(), 0);
  await original.getByRole("button", { name: "Close finder" }).click();
  await session.click();
  assert.equal(await upgrade.isChecked(), false);
  await page.locator("summary", { hasText: "Legacy rail animation" }).click();
  assert.equal(await traffic.inputValue(), "off");
  await upgrade.check();
  await page.getByRole("button", { name: "Close session panel" }).click();
  assert.equal((await saved()).outdoorPlaces, undefined);
  await session.click();
  await upgrade.check();
  await page.locator("summary", { hasText: "Legacy rail animation" }).click();
  await traffic.selectOption("on");
  await apply.click();
  await page.getByRole("region", { name: "Session settings" }).waitFor({ state: "detached" });
  const updatedFinder = await openPlaceFinder(page);
  await park.waitFor();
  assert.equal(await park.getAttribute("data-place-id"), "lockside-park");
  await updatedFinder.getByRole("button", { name: "Close finder" }).click();
  const updated = await saved();
  assert.deepEqual(tripsOf(updated.people[2]), tripsOf(project.people[2]));
  assert.ok(tripsOf(updated.people[0]).some(trip => trip.id === "school-run"));
  assert.ok(inputFor(updated).publicVariables.includes("street_traffic_distance"));
  await session.click();
  assert.equal(await upgrade.count(), 0);
  await page.locator("summary", { hasText: "Legacy rail animation" }).click();
  assert.equal(await traffic.inputValue(), "on");
  await trigger.evaluate(el => { el.dataset.testSavedScene = "same"; });
  await traffic.selectOption("off");
  await apply.click();
  await page.getByRole("region", { name: "Session settings" }).waitFor({ state: "detached" });
  assert.equal(await trigger.getAttribute("data-test-saved-scene"), "same");
  assert.equal(inputFor(await saved()).publicVariables.includes("street_traffic_distance"), false);
  assert.deepEqual(errors, []);
});
