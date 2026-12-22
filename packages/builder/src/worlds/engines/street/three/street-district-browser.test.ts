import { openIntervene } from "../../../../../scripts/world-toolbox-driver.ts";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, test } from "vitest";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { summitNeighborhood } from "../../../../simulation/catalog/summit-neighborhood-test-support.ts";
import type { SceneCamera, ScreenPoint } from "../../../shared/layout/index.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/index.ts";
import { emptyWorkspace, cityHome } from "@noopolis/model";
import { metropolisScene, neighborhoodScene } from "../layout/street-models.ts";
import { createDistrictView } from "./city-district-view.ts";
import type { DistrictLabel } from "./city-district-view.ts";
import type { DistrictFootprint } from "../layout/street-district-footprints.ts";
import type { RoadSection } from "../layout/street-path-types.ts";
import type { Browser, Page } from "playwright-core";
import type { Society } from "@noopolis/model";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

// A value the scene must hold for the test to go on.
function must<T>(value: T | null | undefined, what = "value"): T {
  assert.ok(value !== null && value !== undefined, what + " exists");
  return value;
}
type Spot = [number, number];

function smallTown(): Society {
  const project = gridSociety(8, { layout: "metropolis" });
  const homes = new Map<string | null, string>();
  for (const t of project.teams) {
    if (t.groupType === "Household" && !homes.has(t.parentId)) homes.set(t.parentId, t.id);
  }
  const keep = new Set<string>(homes.values());
  project.people = project.people.filter(p => p.teamIds.some(id => keep.has(id)));
  const occupied = new Set<string | null>([...homes.keys(), ...project.people.flatMap(p => p.teamIds)]);
  const byId = new Map(project.teams.map(team => [team.id, team]));
  for (const id of occupied) {
    const parent = id === null ? undefined : byId.get(id)?.parentId;
    if (parent) occupied.add(parent);
  }
  project.teams = project.teams.filter(t => occupied.has(t.id));
  for (const team of project.teams) for (const network of team.networks || [])
    if (network.rooms) network.rooms = network.rooms.filter(room => (room.members ?? []).every(id => occupied.has(id)));
  const ids = new Set([project.id, ...project.teams.map(t => t.id), ...project.people.map(p => p.id)]);
  project.relations = project.relations.filter(r => ids.has(r.from) && ids.has(r.to));
  project.name = "Amsterdam neighborhoods";
  project.sceneRenderer = "city";
  project.worldLayout = "city";
  return project;
}

interface Glyph { area: number; x: number; y: number }
function glyphSamples(title: DistrictLabel, camera: SceneCamera): Glyph[] {
  const bands = new Map<number, Glyph>();
  // Glyph faces are polygons: twice each one's projected area (shoelace) and the mean of its corners.
  for (const face of title.mesh.faces) {
    const corners = face.points.map(p => camera.project(title.worldPoint([p[0] ?? 0, p[1] ?? 0, p[2] ?? 0])));
    if (corners.length < 3) continue;
    const area = Math.abs(corners.reduce((sum, a, i) => {
      const b = must(corners[(i + 1) % corners.length]);
      return sum + a.x * b.y - b.x * a.y;
    }, 0));
    if (area <= .05) continue;
    const x = corners.reduce((sum, p) => sum + p.x, 0) / corners.length, y = corners.reduce((sum, p) => sum + p.y, 0) / corners.length;
    const band = Math.floor((x - title.x + title.width / 2) * 10 / title.width);
    if (area > (bands.get(band)?.area ?? -Infinity)) bands.set(band, { area, x, y });
  }
  assert.ok(bands.size > 5, title.name + " has visible extruded glyph faces across the entire name");
  return [...bands.values()].sort((a, b) => b.area - a.area);
}

function contourSamples(footprint: DistrictFootprint, camera: SceneCamera): Spot[][] {
  const groups: Spot[][] = [];
  for (const loop of footprint.loops) for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length];
    if (!a || !b) continue;
    const from = camera.project([a[0], footprint.groundY, a[1]]), to = camera.project([b[0], footprint.groundY, b[1]]);
    if (Math.hypot(to.x - from.x, to.y - from.y) < 8) continue;
    groups.push([.15, .38, .62, .85].map((t): Spot => [from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t]));
  }
  return groups;
}

// Read the screenshot, including the native WebGL buffer. The tooltip and
// keyboard button are above the roofs. Probes here are along the actual curb.
async function changedEdges(page: Page, before: Buffer, after: Buffer, edges: Spot[][]): Promise<number[]> {
  return page.evaluate(async ({ images, edges }) => {
    const read = async (source: string) => {
      const image = new Image();
      image.src = "data:image/png;base64," + source;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height), ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("A 2D context is required.");
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height);
    };
    const [a, b] = await Promise.all(images.map(read));
    if (!a || !b) throw new Error("Both screenshots are required.");
    const left: ImageData = a, right: ImageData = b;
    function changed([x, y]: Spot) {
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const px = Math.round(x) + dx, py = Math.round(y) + dy;
        if (px < 0 || px >= left.width || py < 0 || py >= left.height) continue;
        const k = (py * left.width + px) * 4;
        if (Math.max(...[0, 1, 2].map(c => Math.abs((left.data[k + c] ?? 0) - (right.data[k + c] ?? 0)))) > 14) return true;
      }
      return false;
    }
    return edges.map(samples => samples.filter(changed).length);
  }, { images: [before, after].map(buffer => buffer.toString("base64")), edges });
}

async function saveEvidence(page: Page, name: string): Promise<void> {
  const folder = process.env.NOOPOLIS_LIVE_ARTIFACTS;
  if (!folder) return;
  await mkdir(folder, { recursive: true });
  await page.screenshot({ path: path.join(folder, "district-" + name + ".png") });
}

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
describe.skipIf(!driver)("city titles highlight their own physical neighborhood and preserve map navigation and street editing", () => {
  let browser: Browser | undefined;
  beforeAll(async () => {
    const launched = await launchChrome();
    browser = launched;
    return () => launched.close();
  }, 75000);
  for (const variant of ["town", "metropolis", "phone"] as const) test(variant, { timeout: 75000 }, async t => {
    const mobile = variant === "phone", project = mobile ? summitNeighborhood() : variant === "metropolis" ? gridSociety(20, { layout: "metropolis" }) : smallTown();
    if (variant === "metropolis") assert.equal(project.people.length, 56);
    // A clear sky: a city's climate weather can draw clouds over the district lettering this test reads.
    project.liveWeather = { mode: "scripted", pattern: ["sun"], interval: 1 };
    const city = project.sceneRenderer === "city" ? neighborhoodScene(project) : metropolisScene(project);
    const page = await must(browser).newPage({ viewport: mobile ? { width: 390, height: 760 } : { width: 1380, height: 860 },
      hasTouch: mobile, deviceScaleFactor: 1, offline: true, reducedMotion: "reduce" });
    t.onTestFinished(() => page.close());
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    const url = new URL(process.env.NOOPOLIS_TEST_PAGE || "../../../../../dist/offline.html", import.meta.url);
    url.searchParams.set("page", "canvas");
    url.searchParams.set("project", project.id);
    url.hash = "world";
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
    const pane = page.locator(".city-pane"), space = pane.locator(".orbit-space");
    await pane.locator(".city-district[data-orbit-id]").first().waitFor({ state: "attached" });
    await page.waitForSelector(".city-pane[data-live-tick]");
    const viewport = must(await space.boundingBox());
    const pixels = { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } };
    const camera = (plan: boolean) => cityCamera(city.frame || city.bounds, city.height, pixels, viewport.width, viewport.height, plan);
    const iso = camera(false), view = createDistrictView(city.districtFootprints);
    const { titles } = view.prepare(iso, { plan: false });
    if (mobile) assert.deepEqual(titles.map(item => item.name), ["Lakeside neighborhood"]);
    else assert.ok(titles.length >= 2);
    const [first, second] = titles;
    assert.ok(first);
    const glyph = (title: DistrictLabel) => must(glyphSamples(title, iso)[0]);
    const absolute = (p: { x: number; y: number }): Spot => [viewport.x + p.x, viewport.y + p.y];
    const preview = (id: string | null) => page.waitForFunction(expected =>
      (document.querySelector<HTMLElement>(".city-pane")?.dataset.highlightedDistrict || null) === expected, id);
    const scope = () => pane.getAttribute("data-city-scope");
    const snapshot = () => space.screenshot({ animations: "disabled" });
    const label = (title: DistrictLabel) => pane.getByRole("button", { name: "Explore " + title.name, exact: true });
    const goOver = async (title: DistrictLabel) => {
      const point = absolute(glyph(title));
      assert.ok(await page.evaluate(([x,y]: Spot) => document.elementFromPoint(x,y)?.closest(".orbit-space") &&
        !document.elementFromPoint(x,y)?.closest("button"), point), "the pointer hits canvas lettering");
      await page.mouse.move(...point);
      await preview(title.id);
    };
    const clear = async () => { await page.mouse.move(1, 1); await preview(null); };
    const original = await scope();
    assert.equal(original, project.id);
    assert.equal(await label(first).evaluate(el => getComputedStyle(el).pointerEvents), "none");
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= (mobile ? 390 : 1380));
    const withTitles = await snapshot();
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
      const noTitles = await snapshot(), probes = glyphSamples(first, iso).map((p): Spot => [p.x, p.y]);
      const [ink = 0] = await changedEdges(page, withTitles, noTitles, [probes]);
      assert.ok(ink >= probes.length / 2, "the screenshot contains physical lettering along " + first.name);
      await road.click();
      // Back to Live: Edit world opens its drawer over the render the baseline was taken without.
      await openIntervene(pane, false);
      const footprints = must(city.districtFootprints), other = must(second);
      const a = contourSamples(must(footprints.get(first.id)), iso);
      const b = contourSamples(must(footprints.get(other.id)), iso);
      // Compare hover and clear in the same live view. Opening Edit world can finish loading the trains and their shadows.
      await clear();
      const baseline = await snapshot();
      await goOver(first);
      const highlighted = await snapshot(), changed = await changedEdges(page, baseline, highlighted, a);
      assert.ok(changed.filter(hits => hits >= 2).length >= 2, "hover paints multiple physical edges of " + first.name);
      assert.equal(await scope(), original);
      await saveEvidence(page, variant + "-hover");
      await goOver(other);
      const switched = await snapshot(), restored = await changedEdges(page, baseline, switched, a);
      assert.ok(changed.some((hits, i) => hits >= 2 && restored[i] === 0), first.name + " loses its outline on a switch");
      assert.ok((await changedEdges(page, baseline, switched, b)).filter(hits => hits >= 2).length >= 2);
      assert.equal(await scope(), original);
      await clear();
      assert.ok((await changedEdges(page, baseline, await snapshot(), a)).every(hits => hits === 0));
      if (variant === "town") {
        await pane.locator(".map-dock").hover();
        const plan = pane.getByRole("button", { name: "Street plan", exact: true });
        await plan.click();
        await clear(); // The plan toggle floats over the render; its hover tint is not a street edge.
        const planEdges = contourSamples(must(footprints.get(first.id)), camera(true));
        const normalPlan = await snapshot();
        await label(first).hover();
        await preview(first.id);
        assert.ok((await changedEdges(page, normalPlan, await snapshot(), planEdges)).filter(hits => hits >= 2).length >= 2);
        await saveEvidence(page, "town-plan");
        await clear();
        assert.ok((await changedEdges(page, normalPlan, await snapshot(), planEdges)).every(hits => hits === 0));
        await pane.locator(".map-dock").hover();
        await plan.click();
        await space.focus();
        for (let i = 0; i < 20 && !await label(first).evaluate(el => el === document.activeElement); i++) await page.keyboard.press("Tab");
        assert.equal(await label(first).evaluate(el => el === document.activeElement), true);
        await preview(first.id);
        assert.equal(await scope(), original);
        await page.keyboard.press("Enter");
        await page.locator('.city-pane[data-city-scope="' + first.id + '"]').waitFor();
      } else {
        await openIntervene(pane);
        await road.click();
        await page.mouse.move(...absolute(glyph(first)));
        await preview(null);
        assert.equal(await road.getAttribute("aria-pressed"), "true");
        await pane.locator(".map-dock").hover();
        await pane.getByRole("button", { name: "Street plan", exact: true }).click();
        // Pick a road in the open middle of the render, clear of the floating title card and tools.
        const middle = (item: RoadSection): ScreenPoint => {
          const start = must(item.points[0]), end = must(item.points.at(-1));
          return camera(true).project([(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, (start[2] + end[2]) / 2]);
        };
        const section = must(city.streetPaths.roads.find(item => {
          if (item.points.length < 2) return false;
          const p = middle(item);
          return p.x > viewport.width * 0.35 && p.x < viewport.width * 0.8 && p.y > viewport.height * 0.3 && p.y < viewport.height * 0.8;
        }));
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
