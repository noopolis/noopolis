import assert from "node:assert/strict";
import { test } from "vitest";
import { parse, stringify } from "yaml";
import { amsterdamGrid } from "./city-slices.ts";
import { sessionInput } from "../live/index.ts";
import { dropNode, emptyWorkspace, STORAGE, validateSociety, simulationSource } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { streetTrafficSetting } from "./saved-street-settings.ts";
import { projectFiles } from "../export/index.ts";
import { projectFromTemplate } from "./projects.ts";
import { at, must } from "./catalog-test-support.ts";
import { launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const legacyCity = (): Society => {
  const project: Society = { ...amsterdamGrid(2, { layout: "metropolis" }), id: "my-saved-city" };
  delete must(project.liveSession).publicTransport;
  return project;
};
const inputFor = (project: Society) => sessionInput(projectFiles(project));

test("automated rail requires an enabled session or an authored world odometer", () => {
  const project = legacyCity(), world = parse(simulationSource(project));
  assert.equal(streetTrafficSetting(project, world, inputFor(project)), "off");
  const session: NonNullable<Society["liveSession"]> = { streetTraffic: false };
  project.liveSession = session;
  assert.equal(streetTrafficSetting(project, world, inputFor(project)), "off");
  project.sceneRenderer = "city";
  session.streetTraffic = true;
  assert.equal(streetTrafficSetting(project, world, inputFor(project)), "on");
  project.sceneRenderer = "roman-empire";
  assert.equal(streetTrafficSetting(project, world, inputFor(project)), "on", "Roman looks alone change nothing that runs");
  project.behavior = "behavior/historical-rome";
  assert.equal(streetTrafficSetting(project, world, inputFor(project)), null);
  delete project.behavior;
  project.sceneRenderer = "city";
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
  const park = { id: "de-wallen-park", name: "De Wallen Park", district: "de-wallen", kind: "park" as const };
  project.outdoorPlaces = [...(project.outdoorPlaces ?? []), park];
  const visitor = at(project.people, 0);
  visitor.trips = [...(visitor.trips ?? []), { id: "park-visit", from: "home-de-vries", to: park.id, departure: "12:00", minutes: 10, mode: "Walk", channels: [] }];
  dropNode(project, must(project.teams.find(t => t.id === park.district)));
  validateSociety(project);
  assert.equal(park.district, project.id);
  const copy = projectFromTemplate({
    id: "saved-city", source: "", root: "", name: "Cloned town", teams: [], people: [], relations: [], societyPreset: project,
  });
  assert.equal(copy.outdoorPlaces?.find(p => p.id === park.id)?.district, copy.id);
  assert.ok(inputFor(copy).places[park.id]);
});

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("the Session independently switches legacy rail animation on a saved city", {
  skip: !driver, timeout: 40000,
}, async t => {
  const project = legacyCity();
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1280, height: 840 } });
  const errors: string[] = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.context().setOffline(true);
  const url = new URL(process.env.NOOPOLIS_TEST_PAGE || "../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const session = page.getByRole("button", { name: "Edit live session" });
  const apply = page.getByRole("button", { name: "Apply and restart" });
  const trigger = page.getByRole("button", { name: "Find a place", exact: true });
  const traffic = page.getByRole("combobox", { name: "Automated rail service" });
  const saved = (): Promise<Society> =>
    page.evaluate((key: string) => JSON.parse(localStorage.getItem(key) ?? "null").societies[0], STORAGE);
  await session.click();
  await page.locator("summary", { hasText: "Legacy rail animation" }).click();
  assert.equal(await traffic.inputValue(), "off");
  await traffic.selectOption("on");
  await apply.click();
  await page.getByRole("region", { name: "Session settings" }).waitFor({ state: "detached" });
  const updated = await saved();
  assert.ok(inputFor(updated).publicVariables.includes("street_traffic_distance"));
  await session.click();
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
