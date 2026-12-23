// Measures contrast in the actual canvas at Dam Square, with the same seed and clock on both runs.
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { test } from "vitest";
import { emptyWorkspace, projectPopulation, resolvePopulationGroups } from "@noopolis/model";
import type { Page } from "playwright-core";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { cityMapScene, PEDESTRIAN_SHAPE_OFFSET, populations, sceneCamera } from "../src/worlds/contract/index.ts";
import { CAPTURE_CSS, waitFrames } from "./capture-helpers.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { jumpToRushTime } from "./time-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";
import { serveDist } from "./static-site-driver.ts";

declare global {
  interface Window { hidePedestrians?: boolean }
}

// Hide just pedestrian markers in a second render. Seats and vehicle dots, buildings, and their lighting still render.
function installPedestrianMask(shapeOffset: number): void {
  const gl = WebGL2RenderingContext.prototype;
  const shaderSource = gl.shaderSource;
  gl.shaderSource = function (shader, source) {
    if (source.includes("vShapeRing") && source.includes("gl_FragColor")) {
      source = source.replace("void main(){", `uniform float testHidePedestrians;
void main(){
  if (testHidePedestrians > 0.5 && vShapeRing.x >= ${shapeOffset.toFixed(1)}) discard;`);
    }
    shaderSource.call(this, shader, source);
  };
  const draws = gl.drawElementsInstanced;
  const locations = new WeakMap<WebGLProgram, WebGLUniformLocation | null>();
  gl.drawElementsInstanced = function (mode, count, type, offset, instances) {
    if (window.hidePedestrians !== undefined) {
      const program: WebGLProgram | null = this.getParameter(this.CURRENT_PROGRAM);
      if (program) {
        let location = locations.get(program);
        if (location === undefined) {
          location = this.getUniformLocation(program, "testHidePedestrians");
          locations.set(program, location);
        }
        if (location) this.uniform1f(location, window.hidePedestrians ? 1 : 0);
      }
    }
    draws.call(this, mode, count, type, offset, instances);
  };
}

const viewport = { width: 1440, height: 900 };
// Zoom 12 was calibrated to city.bounds for a district view of Dam Square where pedestrians render as
// far-walker markers; scale it onto city.frame so both frame the same ground scale.
function damPose(project: ReturnType<typeof amsterdamSociety>) {
  const city = cityMapScene(project, false, false);
  const opening = city.frame || city.bounds;
  const base = { yaw: 0.45, tilt: 0.69, zoom: 1, orbitPan: { x: 0, y: 0 } };
  const fullFit = sceneCamera(city.bounds, city.height, base, viewport.width, viewport.height, false).fit;
  const frameFit = sceneCamera(opening, city.height, base, viewport.width, viewport.height, false).fit;
  return { cityAnchor: [-27.1143, 0, -4.3658], yaw: 0.45, tilt: 0.69, zoom: 12 * fullFit / frameFit };
}

function visiblePixels(withPeople: PNG, withoutPeople: PNG, confirmation: PNG): number {
  assert.deepEqual([withPeople.width, withPeople.height], [viewport.width, viewport.height]);
  let visible = 0;
  // The square and its approach sidewalks are in the centre of this fixed district view.
  for (let y = 250; y < 710; y++) for (let x = 420; x < 1110; x++) {
    const p = (y * withPeople.width + x) * 4;
    const red = Math.abs(withPeople.data[p]! - withoutPeople.data[p]!);
    const green = Math.abs(withPeople.data[p + 1]! - withoutPeople.data[p + 1]!);
    const blue = Math.abs(withPeople.data[p + 2]! - withoutPeople.data[p + 2]!);
    const settled = Math.max(
      Math.abs(withoutPeople.data[p]! - confirmation.data[p]!),
      Math.abs(withoutPeople.data[p + 1]! - confirmation.data[p + 1]!),
      Math.abs(withoutPeople.data[p + 2]! - confirmation.data[p + 2]!),
    );
    if (settled <= 4 && Math.max(red, green, blue) >= 32) visible++;
  }
  return visible;
}

async function damPixels(page: Page, origin: string, quarterCrowd: boolean): Promise<number> {
  const project = amsterdamSociety();
  const settings = projectPopulation(project, populations.preset);
  assert.ok(settings?.groups);
  const population = resolvePopulationGroups(settings).reduce((sum, group) => sum + group.count, 0);
  if (quarterCrowd) {
    // Round cumulative counts so each group contains whole people and the total is exactly one quarter.
    let people = 0;
    project.populationSettings = { groups: settings.groups.flatMap(group => {
      if (!("count" in group.size)) return [];
      const before = Math.round(people / 4);
      people += group.size.count;
      return [{ id: group.id, label: group.label, size: { count: Math.round(people / 4) - before } }];
    }) };
  }
  const crowd = projectPopulation(project, populations.preset);
  assert.ok(crowd);
  project.liveSession = { ...project.liveSession, speed: 1 };
  await page.addInitScript(installPedestrianMask, PEDESTRIAN_SHAPE_OFFSET);
  await page.addInitScript(id => sessionStorage.setItem("noopolis.view.v2." + id, JSON.stringify({
    view: "3d", cityVersion: 2, canvasLayout: 2, selected: id, focus: id, cityTourSeen: true, hideDistrictTitles: true,
  })), project.id);
  const quality = process.env.NOOPOLIS_SWIFTSHADER ? "" : "&quality=high";
  const url = origin + "canvas/?project=" + project.id + quality + "#world";
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const pane = page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]');
  // The opening preview plays before the complete population takes over. Seek and capture that complete session.
  const expected = String(resolvePopulationGroups(crowd).reduce((sum, group) => sum + group.count, 0));
  assert.equal(Number(expected), quarterCrowd ? population / 4 : population);
  await pane.and(page.locator(`[data-crowd-total="${expected}"]`)).waitFor({ timeout: 90000 });
  // The mapped Dam Square shopping trips start from 08:40 to 09:20. The weekday counts cover 09:00.
  await jumpToRushTime(page, "09:00");
  await page.getByRole("button", { name: "Close session panel" }).click();
  assert.equal(await pane.getAttribute("data-crowd-total"), expected);
  const dam = damPose(project);
  await page.addStyleTag({ content: CAPTURE_CSS });
  await page.evaluate(detail => {
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail }));
  }, dam);
  await waitFrames(page, 45);
  await page.clock.install();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const capture = async (hide: boolean) => {
    await page.evaluate(({ hide, detail }) => {
      window.hidePedestrians = hide;
      window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail }));
    }, { hide, detail: dam });
    await page.clock.runFor(16);
    return PNG.sync.read(await page.screenshot());
  };
  const withoutPeople = await capture(true), withPeople = await capture(false);
  return visiblePixels(withPeople, withoutPeople, await capture(true));
}

test("Dam Square at 09:00 has visibly more pedestrian pixels with the full crowd than with a quarter of it", {
  skip: !driver, timeout: 180_000,
}, async (t) => {
  const browser = await launchChrome(), site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  const pixels: number[] = [];
  for (const quarterCrowd of [true, false]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    try { pixels.push(await damPixels(page, site.origin, quarterCrowd)); }
    catch (error) {
      const status = await page.evaluate(() => (document.querySelector(".live-mount")?.textContent ||
        document.body.innerText).trim().slice(0, 500));
      throw new Error(`Dam Square session status: ${status ?? "unavailable"}${errors.length ? "\n" + errors.join("\n") : ""}`, { cause: error });
    } finally { await page.context().close(); }
    assert.deepEqual(errors, []);
  }
  const [baseline = 0, crowd = 0] = pixels;
  console.log(`Dam Square: ${baseline} → ${crowd} visible pedestrian pixels at 09:00`);
  assert.ok(baseline >= 100, `the baseline crowd itself must be visible (got ${baseline} pixels)`);
  assert.ok(crowd >= 900 && crowd >= baseline * 1.8 && crowd - baseline >= 500, `expected a clear rise from ${baseline} to ${crowd} pixels`);
});
