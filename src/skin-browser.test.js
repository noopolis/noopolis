import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";
import { emptyWorkspace, STORAGE } from "./model.js";
import { europeanDistrict } from "./european-district.js";
import { summitWorld } from "./summit-worlds.js";
import { evianReplay } from "./summit-replay.js";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const options = { skip: !driver, timeout: 60000 };
async function open(t, project, width = 1440) {
  const { chromium } = await import(driver);
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width, height: width < 600 ? 844 : 900 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(6500);
  const errors = [],
    requests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  t.after(() => {
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  });
  const url = new URL("../index.html", import.meta.url);
  if (project) {
    url.searchParams.set("page", "canvas");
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

test(
  "the saved neighborhood opens each group's skin and keeps one resident across home and hospital",
  options,
  async (t) => {
    const page = await open(t, europeanDistrict());
    const scope = (id) => page.locator('.orbit-pane[data-skin-owner="' + id + '"]');
    const place = page.getByLabel("Find a place");
    await place.selectOption("lakeside");
    await scope("lakeside").waitFor();
    await page.getByRole("button", { name: "Open G7 summit venue", exact: true }).click();
    await scope("summit-venue").waitFor();
    assert.equal(await page.locator(".building-room").count(), 8);
    await page.getByRole("button", { name: "Open European Union", exact: true }).click();
    assert.match(await page.locator(".map-title").innerText(), /2 representatives/);
    await page.reload();
    await scope("summit-venue").waitFor();
    assert.equal(await page.getByLabel("Find a room").inputValue(), "european-union/1");
    await page.getByRole("button", { name: "Back to Lakeside neighborhood" }).click();
    await place.selectOption("quill-household");
    const resident = page.locator('[data-orbit-id="quill-3"]');
    await resident.click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "quill-3");
    await page.locator('.city-connections [data-city-go="hospital"]').click();
    await scope("hospital").waitFor();
    await page.getByLabel("Find a room").selectOption("clinical-team/1");
    await resident.click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "quill-3");
    await page.locator(".city-connections").getByRole("button", { name: "Quill household" }).click();
    assert.equal(await page.locator(".city-pane").getAttribute("data-city-scope"), "quill-household");
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "quill-3");
    await place.selectOption("hospital");
    await page.getByRole("button", { name: "Back to Lakeside neighborhood" }).click();
    await place.selectOption("airport");
    await scope("airport").waitFor();
    assert.match(await page.getByLabel("Find a room").innerText(), /Terminal operations/);
    await page.getByRole("button", { name: "Back to Lakeside neighborhood" }).click();
    await page.getByRole("button", { name: "Add node", exact: true }).click();
    await page.getByLabel("Component category").selectOption("Visual skins");
    await page
      .locator('[data-skin-item="hierarchy"]')
      .dragTo(page.getByRole("button", { name: "Open Regional Airport", exact: true }));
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

test("zooming over the Lakeside summit reveals its hall in the street and closes it on zoom out", options, async (t) => {
  const project = europeanDistrict();
  const page = await open(t, project);
  await page.getByLabel("Find a place").selectOption("lakeside");
  const city = page.locator('.orbit-pane[data-skin-owner="lakeside"]');
  const venue = page.getByRole("button", { name: "Open G7 summit venue", exact: true });
  await venue.hover();
  const url = page.url();
  assert.equal(await city.locator(".city-room").count(), 0);

  async function wheel(delta) {
    for (let i = 0; i < 30; i++) await page.mouse.wheel(0, delta);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  await wheel(-180);
  assert.equal(await city.getAttribute("data-cutaway"), "summit-venue");
  assert.ok(Number(await city.getAttribute("data-cut-depth")) > 0.98);
  const delegations = project.teams.filter((g) => g.parentId === "summit-venue");
  assert.deepEqual(
    (await city.locator(".city-room").allTextContents()).sort(),
    ["Plenary", ...delegations.map((g) => g.name)].sort(),
  );
  assert.ok(await city.locator(".city-room:visible").count());
  assert.equal(await city.locator(".city-resident").count(), 9);
  assert.equal(page.url(), url);

  await wheel(180);
  assert.ok(Number(await city.getAttribute("data-cut-depth")) < 0.1);
  assert.equal(await city.locator(".city-room").count(), 0);
  assert.equal(page.url(), url);
  await venue.click();
  await page.locator('.building-pane[data-skin-owner="summit-venue"]').waitFor();
  assert.equal(await page.locator(".building-room").count(), delegations.length);
});

test("new projects, the skin palette and settings edit the saved design offline", options, async (t) => {
  const page = await open(t);
  await page.getByRole("button", { name: "New organization", exact: true }).click();
  await page.getByLabel("Organization name").fill("Test summit");
  await page.getByLabel("Visual skin").selectOption("summit");
  await page.getByRole("button", { name: "Create organization", exact: true }).click();
  await page.locator('.orbit-pane[data-skin="summit"]').waitFor();
  await page.getByRole("button", { name: "Add node", exact: true }).click();
  await page.getByLabel("Component category").selectOption("Visual skins");
  assert.equal(await page.locator(".palette-entry:visible").count(), 4);
  await page.locator('[data-skin-item="city"]').click();
  await page.locator('.orbit-pane[data-skin="city"]').waitFor();
  await page.reload();
  await page.locator('.orbit-pane[data-skin="city"]').waitFor();
  await page.getByRole("button", { name: "Project settings", exact: true }).first().click();
  assert.equal(await page.getByLabel("Visual skin").inputValue(), "city");
  await page.getByLabel("Visual skin").selectOption("");
  await page.locator("#dialog button[type=submit]").click();
  await page.locator('.orbit-pane[data-skin="building"]').waitFor();
  const s = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).societies[0], STORAGE);
  assert.equal(s.name, "Test summit");
  assert.ok(!s.sceneRenderer);
  await page.getByRole("button", { name: "Add node", exact: true }).click();
  await page.getByRole("link", { name: /Manage library/ }).click();
  await page.getByRole("button", { name: /Visual skins/ }).click();
  await page
    .locator("article")
    .filter({ hasText: "Hierarchy" })
    .getByRole("button", { name: "Apply skin" })
    .click();
  await page.locator('.orbit-pane[data-skin="hierarchy"]').waitFor();
  await page.reload();
  await page.locator('.orbit-pane[data-skin="hierarchy"]').waitFor();
  const home = new URL("../index.html", import.meta.url);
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
