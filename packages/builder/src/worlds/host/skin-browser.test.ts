// @ts-nocheck
import { skins } from "../contract/skins.ts";
import { choosePlace, openPlaceFinder } from "../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";
import { emptySociety, emptyWorkspace, STORAGE, teamFields, sceneBranch } from "@noopolis/model";
import { registryWorld, canalMetropolis } from "../../simulation/catalog/index.ts";
import { cityLayout } from "../shared/layout/city-layout.ts";
import { metropolisScene } from "../engines/street/three/street-models.ts";
import { summitWorld, evianReplay } from "../../simulation/summit/index.ts";
import { sceneCamera as cityCamera } from "../shared/layout/scene-camera.ts";
const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const options = { skip: !driver, timeout: 60000 };
async function signPoint(label) {
  const r = await label.boundingBox();
  return { x: r.x + r.width / 2, y: r.y + r.height * .82 };
}
async function open(t, project, width = 1440, hasTouch = false) {
  const { chromium } = await import(driver);
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({
    viewport: { width, height: width < 600 ? 844 : 900 },
    reducedMotion: "reduce", hasTouch,
  });
  page.setDefaultTimeout(6500);
  const errors = [],
    requests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  t.onTestFinished(() => {
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  });
  const url = new URL("../../../dist/offline.html", import.meta.url);
  if (project) {
    url.searchParams.set("page", "canvas");
    url.searchParams.set("project", project.id);
    await page.addInitScript(
      ({ key, workspace }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
      },
      { key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } },
    );
  }
  await page.context().setOffline(true);
  await page.goto(url.href);
  return page;
}

test("architecture previews and saves independently of the Metropolis layout", options, async t => {
  const page = await open(t);
  await page.getByRole("button", { name: "New society", exact: true }).click();
  await page.getByLabel("Society name").fill("Courtyard city");
  await page.getByLabel("Visual skin").selectOption("metropolis");
  const image = page.getByRole("img", { name: "Metropolis preview of Canal Metropolis" });
  await image.waitFor();
  const before = await image.getAttribute("src");
  await page.getByLabel("City architecture").selectOption("roman");
  await page.waitForFunction(src => document.querySelector(".skin-sample img")?.src !== src, before);
  const preview = page.getByRole("link", { name: "Preview Metropolis skin in a new tab" });
  assert.equal(new URL(await preview.getAttribute("href")).searchParams.get("architecture"), "roman");
  await page.getByRole("button", { name: "Create society", exact: true }).click();
  const world = page.locator('.orbit-pane[data-skin="metropolis"]');
  await world.waitFor();
  await page.reload();
  await world.waitFor();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Edit society", exact: true }).click();
  assert.equal(await page.getByLabel("City architecture").inputValue(), "roman");
  await page.getByLabel("City architecture").selectOption("modern");
  await page.getByRole("button", { name: "Save changes" }).click();
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).societies[0], STORAGE);
  assert.equal(saved.sceneRenderer, "metropolis");
  assert.equal(saved.cityArchitecture, "modern");
});

test(
  "the same neighborhood contains its nested summit, hospital and residents",
  options,
  async (t) => {
    const page = await open(t, registryWorld("society/european-summit-district"));
    const scope = (id) => page.locator('.city-pane[data-city-scope="' + id + '"]');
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
    const resident = page.locator('[data-orbit-id="quill-3"]');
    await resident.click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "quill-3");
    await page.locator('.city-connections [data-city-go="hospital"]').click();
    await scope("hospital").waitFor();
    await page.getByLabel("Find a room").selectOption("clinical-team/1");
    await resident.waitFor({ state: "attached" });
    assert.equal(await resident.isVisible(), false, "opening the workplace leaves the agent at home");
    await page.getByRole("button", { name: "Play live simulation" }).click();
    await resident.waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Pause live simulation" }).click();
    await resident.click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "quill-3");
    await page.locator(".city-connections").getByRole("button", { name: "Quill household" }).click();
    assert.equal(await page.locator(".city-pane").getAttribute("data-city-scope"), "quill-household");
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "quill-3");
    await choosePlace(page, "hospital");
    await page.getByRole("button", { name: "Back to Lakeside neighborhood" }).click();
    await choosePlace(page, "airport");
    await scope("airport").waitFor();
    assert.match(await page.getByLabel("Find a room").innerText(), /Terminal operations/);
    await page.getByRole("button", { name: "Back to Lakeside neighborhood" }).click();
    await page.getByRole("button", { name: "Add node", exact: true }).click();
    await page.getByRole("tab", { name: "Skins" }).click();
    const airport = await signPoint(page.getByRole("button", { name: "Open Regional Airport", exact: true }));
    const street = page.locator(".city-pane .orbit-space"), bounds = await street.boundingBox();
    await page.locator('[data-skin-item="hierarchy"]').dragTo(street, {
      targetPosition: { x: airport.x - bounds.x, y: airport.y - bounds.y },
    });
    await page.locator('.orbit-pane[data-skin="hierarchy"][data-skin-owner="airport"]').waitFor();
    await page.reload();
    const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).societies[0], STORAGE);
    assert.equal(saved.sceneRenderer, "city");
    assert.equal(saved.teams.find((g) => g.id === "airport").sceneRenderer, "hierarchy");
    assert.equal(saved.teams.find((g) => g.id === "summit-venue").sceneRenderer, "summit");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export", exact: true }).click(),
    ]);
    const files = unzipSync(await readFile(await download.path()));
    const design = JSON.parse(strFromU8(files["noopolis.json"])).society;
    assert.deepEqual(design, saved);
    assert.ok(files["teams/lakeside/teams/summit-venue/teams/canada/Spawnfile"]);
    assert.equal(Object.keys(files).filter((path) => path.endsWith("/AGENTS.md")).length, 17);
  },
);

test("entering and leaving a summit connects the hall to its place in the neighborhood", options, async t => {
  const page = await open(t, registryWorld("society/european-summit-district"));
  await choosePlace(page, "lakeside");
  const world = page.locator('[data-pane="world"]');
  const canvas = await world.locator("#orbit").elementHandle();
  const sameCanvas = () => canvas.evaluate(el => el === document.querySelector("#orbit"));
  const zoom = async () => parseInt(await world.locator("[data-zoom]").innerText());
  const streetZoom = await zoom();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const time = new Date("2026-03-01T12:00:00Z");
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(time.getTime() + 1000));
  await world.getByRole("button", { name: "Open G7 summit venue" }).evaluate(b => b.click());
  const start = await zoom();
  await page.clock.runFor(288);
  const entering = await zoom();
  assert.ok(entering > start);
  assert.ok(await sameCanvas());
  await page.clock.runFor(512);
  assert.equal(await world.locator(".city-pane").getAttribute("data-city-scope"), "summit-venue");
  assert.ok(await zoom() > entering);
  await world.getByRole("button", { name: "Back to Lakeside neighborhood" }).evaluate(b => b.click());
  assert.ok(await sameCanvas());
  const entrance = await zoom();
  await page.clock.runFor(288);
  const middle = await zoom();
  assert.ok(entrance > middle && middle > streetZoom, [entrance, middle, streetZoom]);
  await page.clock.runFor(512);
  assert.equal(await zoom(), streetZoom);
});

// Twelve sweeps of thirty real wheel events: headless Chrome acknowledges each one only after about
// three rendered frames. The two-core CI runner draws this street with software GL, so the budget
// follows that frame count instead of a fast desktop GPU.
test("every Lakeside roof reveals its rooms and occupants on zoom and closes again in the street", { ...options, timeout: 180000 }, async (t) => {
  const project = registryWorld("society/european-summit-district");
  const page = await open(t, project);
  await choosePlace(page, "lakeside");
  const city = page.locator('.orbit-pane[data-skin="city"]');
  const url = page.url();

  async function wheel(delta) {
    for (let i = 0; i < 30; i++) await page.mouse.wheel(0, delta);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  for (const place of cityLayout(sceneBranch(project, "lakeside")).places.values()) {
    const entrance = page.getByRole("button", { name: "Open " + place.name, exact: true });
    const roof = await signPoint(entrance);
    await page.mouse.move(roof.x, roof.y);
    await wheel(-180);
    assert.equal(await city.getAttribute("data-cutaway"), place.id, place.name);
    assert.ok(Number(await city.getAttribute("data-cut-depth")) > 0.98, place.name);
    const rooms = await city.locator(".city-room").allTextContents();
    assert.ok(await city.locator(".city-room:visible").count(), place.name);
    const occupants = await city.locator(".city-resident")
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.orbitId));
    assert.deepEqual(occupants.sort(), place.members.map((p) => p.id).sort(), place.name);
    assert.equal(page.url(), url);

    await wheel(180);
    assert.ok(Number(await city.getAttribute("data-cut-depth")) < 0.1, place.name);
    assert.equal(await city.locator(".city-room").count(), 0);
    assert.equal(page.url(), url);
    if (place.childSkin) {
      await entrance.press("Enter");
      const hall = page.locator('.city-pane[data-city-scope="' + place.id + '"]');
      await hall.waitFor();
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
  const town = { ...emptySociety("Clinic town"), sceneRenderer: "city" };
  town.teams.push(
    { ...teamFields("clinic", "Town clinic"), sceneRenderer: "building", buildingUse: "hospital" },
    teamFields("staff", "Clinical team", "clinic"),
  );
  const page = await open(t, town);
  await page.getByRole("button", { name: "Show interior", exact: true }).click();
  const inside = page.locator('.city-pane[data-cutaway="clinic"][data-cut-depth="1"]');
  await inside.getByText("Clinical team", { exact: true }).waitFor();
});

test("new projects, the skin palette and settings edit the saved design offline", options, async (t) => {
  const page = await open(t);
  await page.getByRole("button", { name: "New organization", exact: true }).click();
  await page.getByLabel("Organization name").fill("Test summit");
  await page.getByLabel("Visual skin").selectOption("summit");
  await page.getByRole("img", { name: "World Summit preview of G7 world" }).waitFor();
  const [preview] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("link", { name: "Preview World Summit skin in a new tab" }).click(),
  ]);
  await preview.getByRole("dialog", { name: "World Summit" }).getByLabel("Find a room").waitFor();
  await preview.close();
  assert.equal(await page.getByLabel("Organization name").inputValue(), "Test summit");
  await page.getByRole("button", { name: "Create organization", exact: true }).click();
  await page.locator('.orbit-pane[data-skin="summit"]').waitFor();
  await page.getByRole("button", { name: "Add node", exact: true }).click();
  await page.getByRole("tab", { name: "Skins" }).click();
  assert.equal(await page.locator(".palette-entry:visible").count(), skins.all.length);
  assert.equal(new URL(await page.getByRole("link", { name: "Preview City skin in a new tab" }).getAttribute("href")).searchParams.get("skin"), "city");
  for (const entry of await page.locator(".palette-entry:visible").all()) {
    await entry.scrollIntoViewIfNeeded();
    const id = await entry.getAttribute("data-skin-item");
    await entry.locator(`[data-cover="${id}"] img`).evaluate(img => img.decode());
  }
  await page.locator('[data-skin-item="city"]').click();
  await page.locator('.orbit-pane[data-skin="city"]').waitFor();
  await page.reload();
  await page.locator('.orbit-pane[data-skin="city"]').waitFor();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Edit organization", exact: true }).click();
  assert.equal(await page.getByLabel("Visual skin").inputValue(), "city");
  await page.getByRole("dialog").getByRole("img", { name: "City preview of Canal Ward" }).waitFor();
  await page.getByLabel("Visual skin").selectOption("hierarchy");
  await page.getByRole("dialog").getByRole("img", { name: "Hierarchy preview of Local newsroom" }).waitFor();
  assert.equal(new URL(await page.getByRole("dialog").getByRole("link", { name: "Preview Hierarchy skin in a new tab" }).getAttribute("href")).searchParams.get("skin"), "hierarchy");
  await page.getByLabel("Visual skin").selectOption("");
  assert.equal(await page.getByRole("dialog").locator(".skin-sample").isVisible(), false);
  await page.locator("#dialog button[type=submit]").click();
  await page.locator('.orbit-pane[data-skin="building"]').waitFor();
  const s = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).societies[0], STORAGE);
  assert.equal(s.name, "Test summit");
  assert.ok(!s.sceneRenderer);
  await page.getByRole("button", { name: "Add node", exact: true }).click();
  await page.getByRole("link", { name: /Browse Library/ }).click();
  await page.getByRole("button", { name: /Visual skins/ }).click();
  const card = page.getByRole("article", { name: "Hierarchy", exact: true });
  const libraryUrl = page.url();
  const saved = () => page.evaluate(key => localStorage.getItem(key), STORAGE);
  const original = await saved();
  await card.getByRole("button", { name: /Preview skin/ }).click();
  const viewer = page.getByRole("dialog", { name: "Hierarchy" });
  await viewer.getByRole("button", { name: "Inspect Pica-4", exact: true }).click();
  await viewer.getByRole("status").getByText("Pica-4").waitFor();
  await viewer.getByRole("button", { name: "Back to Library" }).click();
  await page.waitForURL(libraryUrl);
  assert.equal(await saved(), original);
  await card.getByRole("button", { name: "Apply skin" }).click();
  await page.locator('.orbit-pane[data-skin="hierarchy"]').waitFor();
  await page.reload();
  await page.locator('.orbit-pane[data-skin="hierarchy"]').waitFor();
  const home = new URL("../../../dist/offline.html", import.meta.url);
  await page.goto(home.href);
  await page.getByRole("button", { name: "New society", exact: true }).click();
  await page.getByLabel("Visual skin").selectOption("hierarchy");
  await page.getByRole("button", { name: "Create society", exact: true }).click();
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
  const covered = await page.locator(".building-room:visible, .summit-floor:visible").evaluateAll(labels => {
    const stairs = [...document.querySelectorAll(".floor-landing:not([hidden])")].map(el => el.getBoundingClientRect());
    return labels.filter(el => {
      const r=el.getBoundingClientRect();
      return stairs.some(s => r.left<s.right && r.right>s.left && r.top<s.bottom && r.bottom>s.top);
    }).map(el => el.textContent);
  });
  assert.deepEqual(covered, []);
  await page.getByRole("button", { name: "Zoom to floor 3" }).click();
  assert.ok(Number.parseInt(await page.locator("[data-zoom]").first().textContent()) > 100);
  const au = page.getByRole("button", { name: "Open African Union", exact: true });
  await au.click();
  assert.equal(await page.getByLabel("Find a room").inputValue(), "african-union/1");
  assert.match(await page.locator(".map-title").innerText(), /2 representatives/);
  await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
  assert.equal(await floors.count(), 3);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll(".building-room")).filter(
        (n) => !n.hidden && n.textContent === "European Union",
      ).length === 1,
  );
  assert.equal(await page.locator(".building-room:visible").count(), 21);
});

test("a delegation reveals its own commission and lets you inspect an adviser", options, async (t) => {
  const s = evianReplay(),
    page = await open(t, s);
  const commission = page.locator('[data-orbit-id="commission-canada/1"]');
  await page.getByRole("button", { name: "Open Canada", exact: true }).click();
  await commission.click();
  const p = s.people.find((person) => person.teamIds.includes("commission-canada"));
  await page.getByRole("button", { name: "Inspect " + p.name, exact: true }).click();
  assert.equal(await page.locator("#inspector").getAttribute("data-entity"), p.id);
  assert.match(await page.locator(".orbit-path").innerText(), /Canada/);
});

test("roof and park lettering can be found in the world, by keyboard and on the phone street plan", options, async t => {
  const project = canalMetropolis(1), id = "lockside-works", name = "East Canal Gazette";
  project.teams.find(t => t.id === id).name = name;
  const city = metropolisScene(project), sign = city.buildings.get(id).roofSign;
  assert.equal(sign?.name, name);
  const page = await open(t, project, 1440, true), pane = page.locator(".city-pane");
  const button = label => pane.getByRole("button", { name: label, exact: true });
  const roof = button("Open " + name), fit = page.getByRole("button", { name: "Fit view", exact: true }).first();
  const appearance = el => el.evaluate(n => [getComputedStyle(n).opacity, getComputedStyle(n).pointerEvents]);
  await roof.waitFor();
  assert.deepEqual(await appearance(roof), ["0", "none"]);
  const park = button("Open Lockside Park");
  assert.deepEqual(await appearance(park), ["0", "none"]);
  const space = pane.locator(".orbit-space"), bounds = await space.boundingBox();
  const camera = cityCamera(city.bounds, city.height, { yaw: -.65, tilt: .64, zoom: 1, orbitPan: {x:0,y:0} }, bounds.width, bounds.height);
  const parkBuilding = [...city.buildings.values()].find(b => b.name === "Lockside Park");
  const letter = city.mesh.faces[parkBuilding.parkSign.firstFace];
  const parkAt = camera.project([0,1,2].map(axis => letter.points.reduce((sum, p) => sum + p[axis], 0) / letter.points.length));
  await page.mouse.move(parkAt.x + bounds.x, parkAt.y + bounds.y);
  await pane.locator(".city-tip").filter({ hasText: "Lockside Park" }).waitFor();
  await page.mouse.click(parkAt.x + bounds.x, parkAt.y + bounds.y);
  await page.locator('[data-city-scope="' + parkBuilding.id + '"]').waitFor();
  await fit.click();
  await park.focus();
  assert.deepEqual(await appearance(park), ["1", "none"]);
  await space.focus();
  const at = camera.project(sign.at), x = at.x + bounds.x, y = at.y + bounds.y;
  await page.mouse.move(x,y);
  await pane.locator(".city-tip").filter({ hasText: name + " ·" }).waitFor();
  await page.mouse.click(x,y);
  await page.locator('[data-city-scope="' + id + '"]').waitFor();
  await fit.click();
  await space.focus();
  for (let i = 0; i < 12 && !(await roof.evaluate(n => n === document.activeElement)); i++) await page.keyboard.press("Tab");
  assert.ok(await roof.evaluate(n => n === document.activeElement), "the authored name is in the normal tab order");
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
  const label = await roof.boundingBox();
  assert.ok(label.x >= 0 && label.x + label.width <= 390);
  await roof.tap();
  await page.locator('[data-city-scope="' + id + '"]').waitFor();
  await fit.click();
  await choosePlace(pane, id);
  await page.locator('[data-city-scope="' + id + '"]').waitFor();
});
