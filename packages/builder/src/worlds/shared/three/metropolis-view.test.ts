import { choosePlace } from "../../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { canalWard } from "../../../simulation/catalog/index.ts";
import { metropolisFloor } from "../layout/metropolis-layout.ts";
import { drawnMetropolisScene as metropolisScene } from "../../engines/street/three/street-drawing.ts";
import type { StreetBuilding, StreetScene } from "../../engines/street/layout/street-scene.ts";
import { emptySociety, emptyWorkspace, STORAGE } from "@noopolis/model";
import type { Society } from "@noopolis/model";

const need = <T>(value: T | null | undefined): T => {
  assert.ok(value !== undefined && value !== null);
  return value;
};

test("Metropolis stacks the Ward households without changing a resident's real destinations", () => {
  const project = canalWard();
  const scene: StreetScene = metropolisScene(project);
  const apartments = [...scene.buildings.values()].filter(p => p.use === "apartments");
  assert.equal(apartments.length, 10);
  assert.equal(scene.buildings.size, 20);
  assert.equal(scene.places.size, 60);
  assert.equal(scene.memberships.size, 200);
  assert.ok(scene.canalX !== null);
  assert.ok(apartments.some(p => p.plan.floors.length >= 6));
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
  const project = canalWard(3);
  const modern = metropolisScene(project), roman = metropolisScene({ ...project, cityArchitecture: "roman" });
  assert.deepEqual(roman.bounds, modern.bounds);
  assert.deepEqual([...roman.places].map(([id, p]) => [id, p.floor, p.building.x, p.building.z]),
    [...modern.places].map(([id, p]) => [id, p.floor, p.building.x, p.building.z]));
  assert.ok(modern.streetPaths.stops["rail"]?.length);
  assert.equal(roman.streetPaths.stops["rail"]?.length, 0);
  assert.notDeepEqual(roman.mesh.vertices, modern.mesh.vertices);
});

test("The busiest modern workplaces shape the skyline without losing any seats", () => {
  const project = canalWard();
  const modern = metropolisScene(project), roman = metropolisScene({ ...project, cityArchitecture: "roman" });
  const towers = [...modern.buildings.values()].filter(p => p.tower);
  const homes = [...modern.buildings.values()].filter(p => p.kind === "house");
  const height = (scene: StreetScene, building: StreetBuilding): number =>
    need(need(scene.mesh.owners.get(building.id)).max[1]);
  const highestHome = Math.max(...homes.map(p => height(modern, p)));
  assert.deepEqual(towers.map(p => p.members.length), [23, 23]);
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
  const person = need(canalWard(1).people[0]);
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
      ...canalWard(), sceneRenderer: "metropolis", cityArchitecture: "roman",
    };
    need(project.teams.find(team => team.id === "switchyard-works")).sceneRenderer = "building";
    const { chromium } = (await import(driver ?? "")) as typeof import("playwright-core");
    const browser = await chromium.launch({ headless: true, channel: "chrome" });
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(({ key, workspace }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
    }, { key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } });
    const url = new URL("../../../../dist/offline.html", import.meta.url);
    url.searchParams.set("page", "canvas");
    url.searchParams.set("project", project.id);
    await page.context().setOffline(true);
    await page.goto(url.href);
    const world = page.locator('[data-pane="world"]');
    await world.getByRole("button", { name: "Find a place", exact: true }).waitFor();
    assert.equal(await world.locator(".orbit-space").getAttribute("data-mode"), "pan");
    await choosePlace(world, "home-alder");
    assert.equal(await world.locator(".orbit-pane").getAttribute("data-cut-depth"), "1");
    await world.getByRole("button", { name: "Go up one floor" }).click();
    assert.equal(await world.locator(".city-pane").getAttribute("data-city-scope"), "home-amber");
    assert.equal(new URL(page.url()).searchParams.get("place"), "home-amber");
    await choosePlace(world, "home-anvil");
    await world.locator('.city-resident[data-orbit-id="orbit-006"]').click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "orbit-006");
    await world.locator('.city-connections [data-city-go="switchyard-works"]').click();
    await world.locator('[data-skin="metropolis"][data-city-scope="switchyard-works"]').waitFor();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "orbit-006");
    await world.locator(".city-connections").getByRole("button", { name: "Anvil household" }).click();
    await world.locator('[data-skin="metropolis"][data-city-scope="home-anvil"]').waitFor();
    assert.equal(await world.locator(".city-resident.chosen").getAttribute("data-orbit-id"), "orbit-006");
    assert.deepEqual(errors, []);
  });
