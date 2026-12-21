import { skins, blueprints } from "../core/index.ts";
import { choosePlace, openPlaceFinder } from "../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";
import type { Locator } from "playwright-core";
import { emptySociety, readDesign, STORAGE, teamFields, sceneBranch, type Society } from "@noopolis/model";
import { must } from "../shared/layout/layout-test-support.ts";
import { options, open, signPoint } from "./skin-browser-test-support.ts";
import { gridSociety } from "../../simulation/cities/index.ts";
import { summitNeighborhood } from "../../simulation/catalog/summit-neighborhood-test-support.ts";
import { cityLayout, dot, type Point, type Vec3, GLIDE_MAX_MS } from "../shared/layout/index.ts";
import { drawnMetropolisScene as metropolisScene } from "../engines/street/index.ts";
import { summitWorld, evianReplay } from "../../simulation/summit/index.ts";
test("looks preview and save independently of the Metropolis layout", options, async t => {
  const page = await open(t);
  await page.getByRole("button", { name: "New simulation", exact: true }).click();
  await page.getByRole("button", { name: /^Society / }).click();
  await page.locator('[aria-controls="v33h-world"]').click();
  await page.getByRole("textbox", { name: "Simulation name" }).fill("Courtyard city");
  await page.getByRole("radio", { name: "Metropolis", exact: true }).click();
  await page.getByRole("button", { name: "Review setup ›" }).click();
  await page.locator('#blank-project[data-step="review"] button[type="submit"]').click();
  const world = page.locator('.orbit-pane[data-skin="metropolis"]');
  await world.waitFor();
  await page.reload();
  await world.waitFor();
  const edit = async () => {
    await page.getByRole("button", { name: "Project settings", exact: true }).click();
    await page.getByRole("button", { name: "Edit society", exact: true }).click();
    return page.getByRole("dialog", { name: "Project settings" });
  };
  let dialog = await edit();
  const looks = dialog.getByRole("combobox", { name: "Skin (looks only)", exact: true });
  assert.equal(await dialog.getByRole("combobox", { name: "Layout", exact: true }).inputValue(), "metropolis");
  const image = dialog.getByRole("figure").getByRole("img");
  const before = await image.getAttribute("src");
  await looks.selectOption("rome");
  await dialog.getByRole("img", { name: /^Imperial Rome \(AD 320\) preview of / }).waitFor();
  assert.notEqual(await image.getAttribute("src"), before);
  const preview = dialog.getByRole("link", { name: "Preview Imperial Rome (AD 320) skin in a new tab" });
  const href = new URL(must(await preview.getAttribute("href")));
  assert.deepEqual([href.searchParams.get("skin"), href.searchParams.get("layout")], ["rome", "metropolis"]);
  assert.equal(await dialog.getByRole("combobox", { name: "Behavior", exact: true }).inputValue(), "");
  await dialog.getByRole("combobox", { name: "Behavior", exact: true }).selectOption("behavior/historical-rome");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await page.locator('.orbit-pane[data-skin="rome"][data-world-layout="metropolis"]').waitFor();
  const saved = await page.evaluate((key: string): Society => JSON.parse(localStorage.getItem(key) ?? "null").societies[0], STORAGE);
  assert.equal(saved.sceneRenderer, "rome");
  assert.equal(saved.worldLayout, "metropolis", "the looks change; the layout the simulation reads stays");
  assert.equal(saved.behavior, "behavior/historical-rome", "the behavior is chosen apart from the skin");
  await page.reload();
  dialog = await edit();
  assert.equal(await dialog.getByRole("combobox", { name: "Skin (looks only)", exact: true }).inputValue(), "rome");
  assert.equal(await dialog.getByRole("combobox", { name: "Layout", exact: true }).inputValue(), "metropolis");
});

test(
  "the same neighborhood contains its nested summit, hospital and residents",
  options,
  async (t) => {
    // Live play runs in real time by default; a minute a second brings the 07:30 walk to the hospital in seconds.
    const project = summitNeighborhood();
    project.liveSession = { ...project.liveSession, speed: 60 };
    const page = await open(t, project);
    const scope = (id: string) => page.locator('.city-pane[data-city-scope="' + id + '"]');
    await choosePlace(page, "lakeside");
    await scope("lakeside").waitFor();
    await page.getByRole("button", { name: "Open G7 summit venue", exact: true }).press("Enter");
    await scope("summit-venue").waitFor();
    assert.equal(await page.getByLabel("Find a room").locator("option").count(), 9);
    await page.getByRole("button", { name: "Open European Union", exact: true }).click();
    assert.match(await page.locator(".map-title").innerText(), /2 representatives/);
    await page.reload();
    await scope("european-union").waitFor();
    assert.equal(await page.getByLabel("Find a room").inputValue(), "european-union/1");
    await page.getByRole("button", { name: "Back to Lakeside neighborhood" }).click();
    await choosePlace(page, "quill-household");
    const resident = page.locator('.city-resident[data-place-kind=person][data-orbit-id="quill-3"]');
    await resident.click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "quill-3");
    await choosePlace(page, "hospital");
    await scope("hospital").waitFor();
    await page.getByLabel("Find a room").selectOption("clinical-team/1");
    await resident.waitFor({ state: "attached" });
    assert.equal(await resident.isVisible(), false, "opening the workplace leaves the agent at home");
    await page.getByRole("button", { name: "Play live simulation" }).click();
    await resident.waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Pause live simulation" }).click();
    await resident.click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "quill-3");
    // The inspected resident's household row travels there and keeps the resident inspected.
    await page.locator("#inspector").getByRole("button", { name: /^Quill household/ }).click();
    await scope("quill-household").waitFor();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "quill-3");
    await choosePlace(page, "hospital");
    await page.getByRole("button", { name: "Back to Lakeside neighborhood" }).click();
    await choosePlace(page, "airport");
    await scope("airport").waitFor();
    assert.match(await page.getByLabel("Find a room").innerText(), /Terminal operations/);
    await page.getByRole("button", { name: "Back to Lakeside neighborhood" }).click();
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("tab", { name: "Worlds" }).click();
    const airport = await signPoint(page.getByRole("button", { name: "Open Regional Airport", exact: true }));
    const street = page.locator(".city-pane .orbit-space"), bounds = must(await street.boundingBox());
    await page.locator('[data-skin-item="hierarchy"]').dragTo(street, {
      targetPosition: { x: airport.x - bounds.x, y: airport.y - bounds.y },
    });
    await page.locator('.orbit-pane[data-skin="hierarchy"][data-skin-owner="airport"]').waitFor();
    await page.reload();
    const saved = await page.evaluate((key: string): Society => JSON.parse(localStorage.getItem(key) ?? "null").societies[0], STORAGE);
    assert.equal(saved.sceneRenderer, "city");
    assert.equal(saved.teams.find((g) => g.id === "airport")?.sceneRenderer, "hierarchy");
    assert.equal(saved.teams.find((g) => g.id === "summit-venue")?.sceneRenderer, "summit");
    // Export opens its sheet; the Project ZIP tab downloads the same files the old one-click Export did.
    await page.getByRole("button", { name: "Export", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: /^Export / });
    await sheet.getByRole("button", { name: /^Project ZIP/ }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      sheet.getByRole("button", { name: "Download project ZIP" }).click(),
    ]);
    const files = unzipSync(await readFile(await download.path()));
    const design: Society = readDesign(strFromU8(must(files["noopolis.json"])));
    assert.deepEqual(design, saved);
    // No agent runs on a model, so the whole cast is the browser preview's organization and there is no root Spawnfile.
    assert.equal(files["Spawnfile"], undefined);
    assert.ok(files["preview/organization/teams/lakeside/teams/summit-venue/teams/canada/Spawnfile"]);
    assert.equal(Object.keys(files).filter((path) => path.startsWith("preview/organization/") && path.endsWith("/AGENTS.md")).length, 17);
  },
);

test("entering and leaving a summit connects the hall to its place in the neighborhood", options, async t => {
  const page = await open(t, summitNeighborhood());
  await choosePlace(page, "lakeside");
  const world = page.locator('[data-pane="world"]');
  const canvas = must(await world.locator("#orbit").elementHandle());
  const sameCanvas = () => canvas.evaluate(el => el === document.querySelector("#orbit"));
  const zoom = async () => Number(await world.locator("[data-zoom]").getAttribute("data-zoom-level"));
  const streetZoom = await zoom();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const time = new Date("2026-03-01T12:00:00Z");
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(time.getTime() + 1000));
  await world.getByRole("button", { name: "Open G7 summit venue" }).evaluate((b: HTMLElement) => b.click());
  const start = await zoom();
  await page.clock.runFor(288);
  const entering = await zoom();
  assert.ok(entering > start);
  assert.ok(await sameCanvas());
  // A glide's length follows the distance and zoom it covers; it never outlasts GLIDE_MAX_MS.
  await page.clock.runFor(GLIDE_MAX_MS - 288);
  assert.equal(await world.locator(".city-pane").getAttribute("data-city-scope"), "summit-venue");
  assert.ok(await zoom() > entering);
  await world.getByRole("button", { name: "Back to Lakeside neighborhood" }).evaluate((b: HTMLElement) => b.click());
  assert.ok(await sameCanvas());
  const entrance = await zoom();
  await page.clock.runFor(288);
  const middle = await zoom();
  assert.ok(entrance > middle && middle > streetZoom, JSON.stringify([entrance, middle, streetZoom]));
  await page.clock.runFor(GLIDE_MAX_MS - 288);
  assert.equal(await zoom(), streetZoom);
});

test("every Lakeside place stays closed on zoom, opens on click and closes on Escape", { ...options, timeout: 180000 }, async (t) => {
  const project = summitNeighborhood();
  const page = await open(t, project);
  await choosePlace(page, "lakeside");
  const city = page.locator('.orbit-pane[data-skin="city"]');
  const url = page.url();

  for (const place of cityLayout(sceneBranch(project, "lakeside")).places.values()) {
    const entrance = page.getByRole("button", { name: "Open " + place.name, exact: true });
    const roof = await signPoint(entrance);
    await page.mouse.click(roof.x, roof.y);
    // A furnished floor opens in slices. Read its rooms once that exact cutaway is on screen.
    await page.locator('.orbit-pane[data-skin="city"][data-cutaway="' + place.id + '"]').waitFor();
    assert.equal(await city.getAttribute("data-cutaway"), place.id, place.name);
    assert.ok(Number(await city.getAttribute("data-cut-depth")) > 0.98, place.name);
    const rooms = await city.locator(".city-room").allTextContents();
    assert.ok(await city.locator(".city-room:visible").count(), place.name);
    const occupants = await city.locator(".city-resident[data-place-kind=person]")
      .evaluateAll((nodes: HTMLElement[]) => nodes.map((n) => n.dataset["orbitId"]));
    assert.deepEqual(occupants.sort(), place.members.map((p) => p.id).sort(), place.name);

    await page.keyboard.press("Escape");
    assert.equal(await city.getAttribute("data-cutaway"), "", place.name);
    assert.equal(await city.getAttribute("data-cut-depth"), "0", place.name);
    assert.equal(await city.locator(".city-room").count(), 0);
    assert.equal(page.url(), url);
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    await choosePlace(page, "lakeside");
    if (place.childSkin) {
      await entrance.press("Enter");
      const hall = page.locator('.city-pane[data-city-scope="' + place.id + '"]');
      await hall.locator(".city-room:visible").first().waitFor();
      const hallRooms = await hall.locator(".city-room").allTextContents();
      assert.deepEqual(rooms.sort(), hallRooms.sort());
      await page.getByRole("button", { name: "Back to Lakeside neighborhood" }).click();
      await city.waitFor();
    } else {
      for (const room of place.plan.rooms) assert.ok(rooms.includes(room.name), place.name + " " + room.name);
    }
  }
});

test("Show interior opens a building in a town with no houses", options, async (t) => {
  const town: Society = { ...emptySociety("Clinic town"), sceneRenderer: "city" };
  town.teams.push(
    { ...teamFields("clinic", "Town clinic"), sceneRenderer: "building", buildingUse: "hospital" },
    teamFields("staff", "Clinical team", "clinic"),
  );
  const page = await open(t, town);
  await page.getByRole("button", { name: "Show interior", exact: true }).click();
  const inside = page.locator('.city-pane[data-cutaway="clinic"][data-cut-depth="1"]');
  await inside.getByText("Clinical team", { exact: true }).waitFor();
});

test("new projects, the Worlds palette and settings edit the saved design offline", options, async (t) => {
  const page = await open(t);
  await page.getByRole("button", { name: "New simulation", exact: true }).click();
  await page.getByRole("button", { name: /^Organization / }).click();
  await page.getByRole("textbox", { name: "Simulation name" }).fill("Test office");
  await page.locator('[aria-controls="v33h-world"]').click();
  await page.getByRole("radio", { name: "Empty organization", exact: true }).click();
  await page.getByRole("button", { name: "Review setup ›" }).click();
  await page.locator('#blank-project[data-step="review"] button[type="submit"]').click();
  // A new organization is its own office building standing in the town, opened on its staffed floor.
  const office = page.locator('.orbit-pane[data-skin="city"][data-cutaway]:not([data-cutaway=""])');
  await office.locator(".city-resident[data-place-kind=person]:visible").first().waitFor();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("tab", { name: "Worlds" }).click();
  // World presets first, then the views no preset bundles.
  assert.equal(await page.locator(".palette-entry:visible").count(), blueprints.all.length + skins.all.filter((each) => !blueprints.get(each.id)).length);
  assert.equal(new URL(must(await page.getByRole("link", { name: "Preview City skin in a new tab" }).getAttribute("href"))).searchParams.get("skin"), "city");
  for (const entry of await page.locator(".palette-entry:visible").all()) {
    await entry.scrollIntoViewIfNeeded();
    const id = must(await entry.getAttribute("data-skin-item"));
    await entry.locator(`[data-cover="${blueprints.get(id)?.skin ?? id}"] img`).evaluate((img: HTMLImageElement) => img.decode());
  }
  const [preview] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("link", { name: "Preview World Summit skin in a new tab" }).click(),
  ]);
  await preview.getByRole("dialog", { name: "World Summit" }).getByLabel("Find a room").waitFor();
  await preview.close();
  await page.locator('[data-skin-item="summit"]').click();
  await page.locator('.orbit-pane[data-skin="summit"]').waitFor();
  await page.reload();
  await page.locator('.orbit-pane[data-skin="summit"]').waitFor();
  // Project settings opens the organization in the sidebar, where its own edit button holds the world fields.
  await page.getByRole("button", { name: "Project settings", exact: true }).click();
  await page.getByRole("complementary", { name: "Inspector" }).getByRole("button", { name: "Edit organization", exact: true }).click();
  const looks = page.getByRole("dialog").getByRole("combobox", { name: "Skin (looks only)", exact: true });
  assert.equal(await looks.inputValue(), "summit");
  await page.getByRole("dialog").getByRole("img", { name: "World Summit preview of G7 Summit, Évian-les-Bains" }).waitFor();
  await looks.selectOption("hierarchy");
  await page.getByRole("dialog").getByRole("img", { name: "Hierarchy preview of Local newsroom" }).waitFor();
  assert.equal(new URL(must(await page.getByRole("dialog").getByRole("link", { name: "Preview Hierarchy skin in a new tab" }).getAttribute("href"))).searchParams.get("skin"), "hierarchy");
  // Back to the defaults: the sample shows the skin the organization falls back to.
  await looks.selectOption("");
  await page.getByRole("dialog").getByRole("combobox", { name: "Layout", exact: true }).selectOption("");
  await page.getByRole("dialog").getByRole("img", { name: new RegExp("^" + must(skins.get("building")).name + " preview of ") }).waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Save changes" }).click();
  await page.locator('.orbit-pane[data-skin="building"]').waitFor();
  const s = await page.evaluate((key: string): Society => JSON.parse(localStorage.getItem(key) ?? "null").societies[0], STORAGE);
  assert.equal(s.name, "Test office");
  assert.ok(!s.sceneRenderer);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("link", { name: /Browse Library/ }).click();
  await page.getByRole("button", { name: /^Worlds\b/ }).click();
  const card = page.getByRole("article", { name: "Hierarchy", exact: true });
  const libraryUrl = page.url();
  const saved = () => page.evaluate((key: string) => localStorage.getItem(key), STORAGE);
  const original = await saved();
  await card.getByRole("button", { name: "Preview Hierarchy", exact: true }).click();
  const viewer = page.getByRole("dialog", { name: "Hierarchy" });
  await viewer.getByRole("button", { name: "Inspect Pica-4", exact: true }).click();
  await viewer.getByRole("status").getByText("Pica-4").waitFor();
  await viewer.getByRole("button", { name: "Back to Library" }).click();
  await page.waitForURL(libraryUrl);
  assert.equal(await saved(), original);
  await card.getByRole("button", { name: "Apply world" }).click();
  await page.locator('.orbit-pane[data-skin="hierarchy"]').waitFor();
  await page.reload();
  await page.locator('.orbit-pane[data-skin="hierarchy"]').waitFor();
  const home = new URL("../../../dist/offline.html", import.meta.url);
  await page.goto(home.href);
  await page.getByRole("button", { name: "New simulation", exact: true }).click();
  await page.getByRole("button", { name: /^Society / }).click();
  await page.locator('[aria-controls="v33h-world"]').click();
  await page.getByRole("radio", { name: "Hierarchy", exact: true }).click();
  await page.getByRole("button", { name: "Review setup ›" }).click();
  await page.locator('#blank-project[data-step="review"] button[type="submit"]').click();
  await page.locator('.orbit-pane[data-skin="hierarchy"]').waitFor();
});

test("the G20 fits all floors and delegations on a phone, with direct zoom to any deck", options, async (t) => {
  const page = await open(t, summitWorld("G20"), 390);
  const floors = page.locator(".summit-floor:visible");
  await page.locator(".building-pane").waitFor();
  assert.equal(await floors.count(), 3);
  assert.equal(await page.getByLabel("Building floor").count(), 0);
  assert.equal(await page.locator(".building-room:visible").count(), 21);
  assert.equal(await page.locator(".floor-landing:visible").count(), 3);
  const covered = await page.locator(".building-room:visible, .summit-floor:visible").evaluateAll((labels: HTMLElement[]) => {
    const stairs = [...document.querySelectorAll(".floor-landing:not([hidden])")].map(el => el.getBoundingClientRect());
    return labels.filter(el => {
      const r=el.getBoundingClientRect();
      return stairs.some(s => r.left<s.right && r.right>s.left && r.top<s.bottom && r.bottom>s.top);
    }).map(el => el.textContent);
  });
  assert.deepEqual(covered, []);
  await page.getByRole("button", { name: "Zoom to floor 3" }).click();
  assert.ok(Number.parseInt(String(await page.locator("[data-zoom]").first().textContent())) > 100);
  const au = page.getByRole("button", { name: "Open African Union", exact: true });
  await au.click();
  assert.equal(await page.getByLabel("Find a room").inputValue(), "african-union/1");
  assert.match(await page.locator(".map-title").innerText(), /2 representatives/);
  await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
  assert.equal(await floors.count(), 3);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll<HTMLElement>(".building-room")).filter(
        (n) => !n.hidden && n.textContent === "European Union",
      ).length === 1,
  );
  assert.equal(await page.locator(".building-room:visible").count(), 21);
});

test("a delegation reveals its own commission and lets you inspect an adviser", options, async (t) => {
  // The replay opens in its Évian press centre; the summit skin draws each delegation and its commission as rooms.
  const s = Object.assign(evianReplay(), { sceneRenderer: "summit", worldLayout: "summit" }),
    page = await open(t, s);
  const commission = page.locator('[data-orbit-id="commission-canada/1"]');
  await page.getByRole("button", { name: "Open Canada", exact: true }).click();
  await commission.click();
  const p = must(s.people.find((person) => person.teamIds.includes("commission-canada")));
  await page.getByRole("button", { name: "Inspect " + p.name, exact: true }).click();
  assert.equal(await page.locator("#inspector").getAttribute("data-entity"), p.id);
  assert.match(await page.locator(".orbit-path").innerText(), /Canada/);
});

test("roof and park lettering can be found in the world, by keyboard and on the phone street plan", options, async t => {
  // The clinic's roof name stays clear of the North district name on the phone street plan.
  const project = gridSociety(1, { layout: "metropolis" }), id = "north-clinic", name = "North Health Centre";
  project.outdoorPlaces = [{ id: "north-park", name: "North Park", district: "north", kind: "park" }];
  must(project.teams.find(t => t.id === id)).name = name;
  const city = metropolisScene(project), sign = must(city.buildings.get(id)).roofSign;
  assert.equal(sign?.name, name);
  const page = await open(t, project, 1440, true), pane = page.locator(".city-pane");
  const button = (label: string) => pane.getByRole("button", { name: label, exact: true });
  const roof = button("Open " + name), fit = page.getByRole("button", { name: "Fit view", exact: true }).first();
  const appearance = (el: Locator) => el.evaluate((n: Element) => [getComputedStyle(n).opacity, getComputedStyle(n).pointerEvents]);
  await roof.waitFor();
  assert.deepEqual(await appearance(roof), ["0", "none"]);
  const park = button("Open North Park");
  assert.deepEqual(await appearance(park), ["0", "none"]);
  const space = pane.locator(".orbit-space"), bounds = must(await space.boundingBox());
  // The projection the street view drew with, as it stamps it on the pane (cameraKey: size, scale, origin, axes).
  const [, , scale = 0, ox = 0, oy = 0, ...axes] = must(await pane.getAttribute("data-camera")).split(" ").map(Number);
  const [right, down] = [axes.slice(0, 3), axes.slice(3, 6)] as unknown as [Vec3, Vec3];
  const camera = { project: (p: Point) => ({ x: ox + dot(p, right) * scale, y: oy + dot(p, down) * scale }) };
  const parkBuilding = must([...city.buildings.values()].find(b => b.name === "North Park"));
  const letter = must(city.mesh.faces[must(parkBuilding.parkSign).firstFace]);
  const parkAt = camera.project([0,1,2].map(axis => letter.points.reduce((sum, p) => sum + (p[axis] ?? 0), 0) / letter.points.length));
  await page.mouse.move(parkAt.x + bounds.x, parkAt.y + bounds.y);
  await pane.locator(".city-tip").filter({ hasText: "North Park" }).waitFor();
  await page.mouse.click(parkAt.x + bounds.x, parkAt.y + bounds.y);
  await page.locator('[data-city-scope="' + parkBuilding.id + '"]').waitFor();
  await fit.click();
  await park.focus();
  assert.deepEqual(await appearance(park), ["1", "none"]);
  await space.focus();
  const at = camera.project(must(sign).at), x = at.x + bounds.x, y = at.y + bounds.y;
  await page.mouse.move(x,y);
  await pane.locator(".city-tip").filter({ hasText: name + " ·" }).waitFor();
  await page.mouse.click(x,y);
  await page.locator('[data-city-scope="' + id + '"]').waitFor();
  await fit.click();
  await space.focus();
  for (let i = 0; i < 12 && !(await roof.evaluate((n: Element) => n === document.activeElement)); i++) await page.keyboard.press("Tab");
  assert.ok(await roof.evaluate((n: Element) => n === document.activeElement), "the authored name is in the normal tab order");
  assert.deepEqual(await appearance(roof), ["1", "none"]);
  await page.keyboard.press("Enter");
  await page.locator('[data-city-scope="' + id + '"] .city-room').first().waitFor();
  await fit.click();
  await page.setViewportSize({ width: 390, height: 760 });
  await button("Street plan").click();
  const finder = await openPlaceFinder(pane);
  assert.equal(await finder.getByRole("option", { name: parkBuilding.name, exact: true }).count(), 1);
  assert.deepEqual(await appearance(roof), ["1", "auto"]);
  assert.equal(await finder.getByRole("option", { name, exact: true }).count(), 1);
  await finder.getByRole("button", { name: "Close finder" }).click();
  const label = must(await roof.boundingBox());
  assert.ok(label.x >= 0 && label.x + label.width <= 390);
  await roof.tap();
  await page.locator('[data-city-scope="' + id + '"]').waitFor();
  await fit.click();
  await choosePlace(pane, id);
  await page.locator('[data-city-scope="' + id + '"]').waitFor();
});
