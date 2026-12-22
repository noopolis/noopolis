import { choosePlace } from "../../../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { metropolisFloor } from "../../../shared/layout/index.ts";
import { drawnMetropolisScene as metropolisScene } from "./street-drawing.ts";
import type { StreetBuilding, StreetScene } from "../layout/street-scene.ts";
import { emptySociety, emptyWorkspace } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

const need = <T>(value: T | null | undefined): T => {
  assert.ok(value !== undefined && value !== null);
  return value;
};

test("Metropolis stacks grid households without changing a resident's real destinations", () => {
  const project = gridSociety(20);
  const scene: StreetScene = metropolisScene(project);
  const apartments = [...scene.buildings.values()].filter(p => p.use === "apartments");
  assert.equal(apartments.length, 4);
  assert.ok(scene.buildings.size >= 20);
  const expectedPlaces = 20 + project.teams.filter(t => t.groupType === "Organization").length + (project.outdoorPlaces?.length ?? 0);
  assert.equal(scene.places.size, expectedPlaces);
  assert.equal(scene.memberships.size, project.people.length);
  assert.ok(scene.canalX !== null);
  assert.ok(apartments.some(p => p.plan.floors.length >= 4));
  for (const person of project.people) {
    const destinations = need(scene.memberships.get(person.id));
    assert.deepEqual(destinations.map(p => p.id).sort(), [...person.teamIds].sort());
    for (const place of destinations) {
      const floor = metropolisFloor(place, person.id);
      assert.ok(need(place.building.plan.floors[floor]).some(room => room.people.includes(person)));
    }
  }
  for (const building of scene.buildings.values()) {
    const faces = need(scene.mesh.owners.get(building.id)).faces;
    const vertices = faces.reduce((count, face) => count + (face.points.length - 2) * 3, 0);
    assert.equal(building.shell.end - building.shell.first, vertices);
  }
});

test("Roman architecture shares the layout and switches the exterior mesh", () => {
  const project = gridSociety(3);
  const modern = metropolisScene(project), roman = metropolisScene({ ...project, layoutFamily: "roman" });
  assert.deepEqual(roman.bounds, modern.bounds);
  assert.deepEqual([...roman.places].map(([id, p]) => [id, p.floor, p.building.x, p.building.z]),
    [...modern.places].map(([id, p]) => [id, p.floor, p.building.x, p.building.z]));
  assert.ok(modern.streetPaths.stops["rail"]?.length);
  assert.equal(roman.streetPaths.stops["rail"]?.length, 0);
  assert.notDeepEqual(roman.mesh.vertices, modern.mesh.vertices);
});

test("The busiest modern workplaces shape the skyline without losing any seats", () => {
  const project = gridSociety(20);
  for (const [i, person] of project.people.slice(0, 44).entries()) {
    const officeId = i < 22 ? "north-press" : "east-market";
    if (!person.teamIds.includes(officeId)) person.teamIds = [person.teamIds[0]!, officeId];
  }
  const modern = metropolisScene(project), roman = metropolisScene({ ...project, layoutFamily: "roman" });
  const towers = [...modern.buildings.values()].filter(p => p.tower);
  const homes = [...modern.buildings.values()].filter(p => p.kind === "house");
  const height = (scene: StreetScene, building: StreetBuilding): number =>
    need(need(scene.mesh.owners.get(building.id)).max[1]);
  const highestHome = Math.max(...homes.map(p => height(modern, p)));
  assert.equal(towers.length, 2);
  assert.ok(towers.every(p => p.members.length >= 22));
  for (const tower of towers) {
    const other = need(roman.buildings.get(tower.id));
    assert.ok(height(modern, tower) > highestHome * 1.35);
    assert.ok(tower.shell.width * tower.shell.depth < other.shell.width * other.shell.depth);
    const workerIds = (building: StreetBuilding): string[] =>
      building.plan.floors.flatMap(rooms => rooms.flatMap(room => room.people.map(person => person.id))).sort();
    assert.deepEqual(workerIds(tower), workerIds(other));
    assert.deepEqual(workerIds(tower), tower.members.map(person => person.id).sort());
  }
});

test("Empty and unassigned societies have a scene without fabricated memberships", () => {
  const project = emptySociety("");
  const vacant = metropolisScene(project);
  assert.equal(vacant.buildings.size, 0);
  assert.ok(vacant.mesh.vertices.length > 0);
  const person = need(gridSociety(1).people[0]);
  const occupied = metropolisScene({ ...project, people: [{ ...person, teamIds: [] }] });
  assert.equal(occupied.buildings.size, 1);
  assert.equal(occupied.places.size, 0);
  assert.equal(occupied.memberships.size, 0);
  const hall = need(occupied.buildings.values().next().value);
  assert.deepEqual(hall.plan.floors.flatMap(rooms => rooms.flatMap(room => room.people.map(p => p.id))), [person.id]);
});

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("Apartment visits and cross-skin trips keep the real household and person in the editor",
  { skip: !driver, timeout: 60000 }, async t => {
    const project: Society = {
      ...gridSociety(20, { layout: "metropolis" }), cityArchitecture: "roman",
    };
    need(project.teams.find(team => team.id === "north-bakery")).sceneRenderer = "building";
    const browser = await launchChrome();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const url = new URL("../../../../../dist/offline.html", import.meta.url);
    url.searchParams.set("page", "canvas");
    url.searchParams.set("project", project.id);
    await page.context().setOffline(true);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
    const world = page.locator('[data-pane="world"]');
    await world.locator('.orbit-pane[data-world-layer="meshes"]').waitFor();
    assert.equal(await world.locator(".orbit-space").getAttribute("data-mode"), "pan");
    await choosePlace(world, "home-1");
    assert.equal(await world.locator(".orbit-pane").getAttribute("data-cut-depth"), "1");
    await world.locator(".floor-landing").first().getByRole("button", { name: "Take stairs up" }).click();
    assert.equal(await world.locator(".city-pane").getAttribute("data-city-scope"), "home-2");
    assert.equal(new URL(page.url()).searchParams.get("place"), "home-2");
    await choosePlace(world, "home-3");
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "home-3");
    await page.getByRole("button", { name: "Close inspector", exact: true }).click();
    await world.getByRole("button", { name: "Inspect Clara Silva", exact: true }).click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "clara-silva");
    // The inspector lists the person's groups; choosing one travels there with the person still selected.
    const groups = page.locator("#inspector [data-action=select]");
    await groups.and(page.locator('[data-id="north-bakery"]')).first().click();
    await world.locator('[data-skin="metropolis"][data-city-scope="north-bakery"]').waitFor();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "clara-silva");
    await groups.and(page.locator('[data-id="home-3"]')).first().click();
    await world.locator('[data-skin="metropolis"][data-city-scope="home-3"]').waitFor();
    assert.equal(await world.locator(".city-resident.chosen").getAttribute("data-orbit-id"), "clara-silva");
    assert.deepEqual(errors, []);
  });
