// @ts-nocheck
import { openIntervene } from "../../../../../scripts/world-toolbox-driver.ts";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, test } from "vitest";
import { canalMetropolis, registryWorld } from "../../../../simulation/catalog/index.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import { emptyWorkspace, STORAGE, cityHome } from "@noopolis/model";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";

function smallTown() {
  const project = canalMetropolis(11);
  const homes = new Map();
  for (const t of project.teams) {
    if (t.groupType === "Household" && !homes.has(t.parentId)) homes.set(t.parentId, t.id);
  }
  const keep = new Set(homes.values());
  project.people = project.people.filter(p => p.teamIds.some(id => keep.has(id)));
  const occupied = new Set([...homes.keys(), ...project.people.flatMap(p => p.teamIds)]);
  const byId = new Map(project.teams.map(team => [team.id, team]));
  for (const id of occupied) if (byId.get(id)?.parentId) occupied.add(byId.get(id).parentId);
  project.teams = project.teams.filter(t => occupied.has(t.id));
  for (const team of project.teams) for (const network of team.networks || [])
    network.rooms = network.rooms.filter(room => room.members.every(id => occupied.has(id)));
  const ids = new Set([project.id, ...project.teams.map(t => t.id), ...project.people.map(p => p.id)]);
  project.relations = project.relations.filter(r => ids.has(r.from) && ids.has(r.to));
  project.name = "Canal neighborhoods";
  project.sceneRenderer = "city";
  return project;
}

function glyphSamples(title, camera) {
  const bands = new Map();
  for (const face of title.mesh.faces) {
    if (face.points.length !== 3) continue;
    const [a, b, c] = face.points.map(p => camera.project(title.worldPoint(p)));
    const area = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
    if (area <= .05) continue;
    const x = (a.x + b.x + c.x) / 3;
    const band = Math.floor((x - title.x + title.width / 2) * 10 / title.width);
    if (!bands.has(band) || area > bands.get(band).area) bands.set(band, { area, x, y: (a.y + b.y + c.y) / 3 });
  }
  assert.ok(bands.size > 5, title.name + " has visible extruded glyph faces across the entire name");
  return [...bands.values()].sort((a, b) => b.area - a.area);
}

function contourSamples(footprint, camera) {
  const groups = [];
  for (const loop of footprint.loops) for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length];
    const from = camera.project([a[0], footprint.groundY, a[1]]), to = camera.project([b[0], footprint.groundY, b[1]]);
    if (Math.hypot(to.x - from.x, to.y - from.y) < 8) continue;
    groups.push([.15, .38, .62, .85].map(t => [from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t]));
  }
  return groups;
}

// Read the screenshot, including the native WebGL buffer. The tooltip and
// keyboard button are above the roofs. Probes here are along the actual curb.
async function changedEdges(page, before, after, edges) {
  return page.evaluate(async ({ images, edges }) => {
    const read = async source => {
      const image = new Image();
      image.src = "data:image/png;base64," + source;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height), ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height);
    };
    const [a, b] = await Promise.all(images.map(read));
    function changed([x, y]) {
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const px = Math.round(x) + dx, py = Math.round(y) + dy;
        if (px < 0 || px >= a.width || py < 0 || py >= a.height) continue;
        const k = (py * a.width + px) * 4;
        if (Math.max(...[0, 1, 2].map(c => Math.abs(a.data[k + c] - b.data[k + c]))) > 14) return true;
      }
      return false;
    }
    return edges.map(samples => samples.filter(changed).length);
  }, { images: [before, after].map(buffer => buffer.toString("base64")), edges });
}

async function saveEvidence(page, name) {
  const folder = process.env.NOOPOLIS_LIVE_ARTIFACTS;
  if (!folder) return;
  await mkdir(folder, { recursive: true });
  await page.screenshot({ path: path.join(folder, "district-" + name + ".png") });
}

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
describe.skipIf(!driver)("city titles highlight their own physical neighborhood and preserve map navigation and street editing", () => {
  let browser, createDistrictView;
  beforeAll(async () => {
    const { chromium } = await import(driver);
    ({ createDistrictView } = await import("./city-district-view.ts"));
    browser = await chromium.launch({ headless: true, channel: "chrome" });
    return () => browser.close();
  }, 75000);
  for (const variant of ["town", "metropolis", "phone"]) test(variant, { timeout: 75000 }, async t => {
    const mobile = variant === "phone", project = mobile ? registryWorld("society/european-summit-district") : variant === "metropolis" ? canalMetropolis(50) : smallTown();
    if (variant === "metropolis") assert.equal(project.people.length, 200);
    const city = project.sceneRenderer === "city" ? neighborhoodScene(project) : metropolisScene(project);
    const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 760 } : { width: 1380, height: 860 },
      hasTouch: mobile, deviceScaleFactor: 1, offline: true, reducedMotion: "reduce" });
    t.onTestFinished(() => page.close());
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(6500);
    await page.addInitScript(({ key, workspace }) => localStorage.setItem(key, JSON.stringify(workspace)),
      { key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } });
    const url = new URL(process.env.NOOPOLIS_TEST_PAGE || "../../../../../dist/offline.html", import.meta.url);
    url.searchParams.set("page", "canvas");
    url.searchParams.set("project", project.id);
    url.hash = "world";
    await page.goto(url.href);
    const pane = page.locator(".city-pane"), space = pane.locator(".orbit-space");
    await pane.locator(".city-district[data-orbit-id]").first().waitFor({ state: "attached" });
    await page.waitForSelector(".city-pane[data-live-tick]");
    const viewport = await space.boundingBox();
    const pixels = { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } };
    const camera = plan => cityCamera(city.bounds, city.height, pixels, viewport.width, viewport.height, plan);
    const iso = camera(false), view = createDistrictView(city.districtFootprints);
    const { titles } = view.prepare(iso, { plan: false });
    if (mobile) assert.deepEqual(titles.map(item => item.name), ["Lakeside neighborhood"]);
    else assert.ok(titles.length >= 2);
    const [first, second] = titles;
    const glyph = title => glyphSamples(title, iso)[0];
    const absolute = p => [viewport.x + p.x, viewport.y + p.y];
    const preview = id => page.waitForFunction(expected =>
      (document.querySelector(".city-pane").dataset.highlightedDistrict || null) === expected, id);
    const scope = () => pane.getAttribute("data-city-scope");
    const snapshot = () => space.screenshot({ animations: "disabled" });
    const label = title => pane.getByRole("button", { name: "Explore " + title.name, exact: true });
    const goOver = async title => {
      const point = absolute(glyph(title));
      assert.ok(await page.evaluate(([x,y]) => document.elementFromPoint(x,y)?.closest(".orbit-space") &&
        !document.elementFromPoint(x,y)?.closest("button"), point), "the pointer hits canvas lettering");
      await page.mouse.move(...point);
      await preview(title.id);
    };
    const clear = async () => { await page.mouse.move(1, 1); await preview(null); };
    const original = await scope();
    assert.equal(original, project.id);
    assert.equal(await label(first).evaluate(el => getComputedStyle(el).pointerEvents), "none");
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= (mobile ? 390 : 1380));
    const baseline = await snapshot();
    await saveEvidence(page, variant + "-overview");
    if (mobile) {
      await page.touchscreen.tap(...absolute(glyph(first)));
      await page.locator('.city-pane[data-city-scope="' + first.id + '"]').waitFor();
      await saveEvidence(page, "phone-open");
    } else {
      await openIntervene(pane);
      const road = pane.getByRole("button", { name: "Close road", exact: true });
      await road.click();
      await page.waitForSelector(".city-pane[data-street-tool='road']");
      const noTitles = await snapshot(), probes = glyphSamples(first, iso).map(p => [p.x, p.y]);
      const [ink] = await changedEdges(page, baseline, noTitles, [probes]);
      assert.ok(ink >= probes.length / 2, "the screenshot contains physical lettering along " + first.name);
      await road.click();
      const a = contourSamples(city.districtFootprints.get(first.id), iso);
      const b = contourSamples(city.districtFootprints.get(second.id), iso);
      await goOver(first);
      const highlighted = await snapshot(), changed = await changedEdges(page, baseline, highlighted, a);
      assert.ok(changed.filter(hits => hits >= 2).length >= 2, "hover paints multiple physical edges of " + first.name);
      assert.equal(await scope(), original);
      await saveEvidence(page, variant + "-hover");
      await goOver(second);
      const switched = await snapshot(), restored = await changedEdges(page, baseline, switched, a);
      assert.ok(changed.some((hits, i) => hits >= 2 && restored[i] === 0), first.name + " loses its outline on a switch");
      assert.ok((await changedEdges(page, baseline, switched, b)).filter(hits => hits >= 2).length >= 2);
      assert.equal(await scope(), original);
      await clear();
      assert.ok((await changedEdges(page, baseline, await snapshot(), a)).every(hits => hits === 0));
      if (variant === "town") {
        const plan = pane.getByRole("button", { name: "Street plan", exact: true });
        await plan.click();
        await clear(); // The plan toggle floats over the render; its hover tint is not a street edge.
        const planEdges = contourSamples(city.districtFootprints.get(first.id), camera(true));
        const normalPlan = await snapshot();
        await label(first).hover();
        await preview(first.id);
        assert.ok((await changedEdges(page, normalPlan, await snapshot(), planEdges)).filter(hits => hits >= 2).length >= 2);
        await saveEvidence(page, "town-plan");
        await clear();
        assert.ok((await changedEdges(page, normalPlan, await snapshot(), planEdges)).every(hits => hits === 0));
        await plan.click();
        await space.focus();
        for (let i = 0; i < 20 && !await label(first).evaluate(el => el === document.activeElement); i++) await page.keyboard.press("Tab");
        assert.equal(await label(first).evaluate(el => el === document.activeElement), true);
        await preview(first.id);
        assert.equal(await scope(), original);
        await page.keyboard.press("Enter");
        await page.locator('.city-pane[data-city-scope="' + first.id + '"]').waitFor();
      } else {
        await road.click();
        await page.mouse.move(...absolute(glyph(first)));
        await preview(null);
        assert.equal(await road.getAttribute("aria-pressed"), "true");
        await pane.getByRole("button", { name: "Street plan", exact: true }).click();
        // Pick a road in the open middle of the render, clear of the floating title card and tools.
        const middle = item => camera(true).project(item.points[0].map((n, i) => (n + item.points.at(-1)[i]) / 2));
        const section = city.streetPaths.roads.find(item => {
          if (item.points.length < 2) return false;
          const p = middle(item);
          return p.x > viewport.width * 0.35 && p.x < viewport.width * 0.8 && p.y > viewport.height * 0.3 && p.y < viewport.height * 0.8;
        });
        const point = absolute(middle(section));
        await page.mouse.move(...point);
        await page.waitForSelector('.city-pane[data-highlighted-section="' + section.id + '"]');
        await page.mouse.click(...point);
        await page.waitForSelector('.city-pane[data-closed-roads="1"]');
        await preview(null);
        assert.equal(await scope(), original);
      }
    }
    assert.deepEqual(errors, []);
  });
});
