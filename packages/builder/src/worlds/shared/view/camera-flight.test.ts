import { choosePlace, openPlaceFinder } from "../../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { framingPose } from "./camera-flight.ts";
import { canalWard } from "../../../simulation/catalog/index.ts";
import { sceneCamera as cityCamera, moveCamera } from "../layout/scene-camera.ts";
import { emptyWorkspace, STORAGE, type Workspace } from "@noopolis/model";

declare global { interface Window { originalCityCanvas?: Element } }

const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 0.00001, a + " should be near " + b);

test("the first frame preserves every landmark and the destination tracks straight to the center", () => {
  const town = [-80, 90, -55, 72], house = [41, 48, 22, 27];
  for (const plan of [true, false]) {
    const state = { zoom: 1.8, orbitPan: { x: 92, y: -54 }, yaw: 0.43, tilt: 0.9 };
    const from = cityCamera(town, 7, state, 1050, 680, plan);
    const end = cityCamera(house, 3, { ...state, zoom: 1, orbitPan: { x: 0, y: 0 } }, 800, 520);
    const pose = framingPose(state, from, end, end.fit);
    const initial = from.project(end.center);
    for (const t of [0, 0.2, 0.5, 0.8, 1]) {
      pose(t);
      const current = cityCamera(house, 3, state, 800, 520);
      const center = current.project(end.center);
      near(center.x, initial.x + (400 - initial.x) * t);
      near(center.y, initial.y + (260 - initial.y) * t);
      near(current.scale, from.scale * (end.scale / from.scale) ** t);
      if (!t) for (const point of [[2, 1, -8], [-65, 0, -31], [46, 2, 26]]) {
        near(current.project(point).x, from.project(point).x);
        near(current.project(point).y, from.project(point).y);
      }
      const office = moveCamera(from, end, t).project(end.center);
      near(office.x, center.x);
      near(office.y, center.y);
    }
  }
});

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("district and house clicks ease on the same split-view canvas and hand back control mid-flight",
  { skip: !driver, timeout: 30000 }, async t => {
    const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
    const browser = await chromium.launch({ headless: true, channel: "chrome" });
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1500, height: 940 } });
    const s = canalWard(12), errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(({ key, workspace }: { key: string; workspace: Workspace }) => {
      localStorage.setItem(key, JSON.stringify(workspace));
      sessionStorage.setItem("noopolis.view.v2." + workspace.active, JSON.stringify({ cityVersion: 2, cityTourSeen: true }));
    }, { key: STORAGE, workspace: { ...emptyWorkspace(), active: s.id, societies: [s] } });
    const url = new URL("../../../../dist/offline.html", import.meta.url);
    url.search = new URLSearchParams({ page: "canvas", project: s.id }).toString();
    url.hash = "split";
    await page.context().setOffline(true);
    await page.goto(url.href);
    const world = page.locator('[data-pane="world"]');
    const zoom = async () => parseInt(await world.locator("[data-zoom]").innerText());
    const clock = new Date("2026-03-01T12:00:00Z");
    await page.clock.install({ time: clock });
    await page.clock.pauseAt(new Date(clock.getTime() + 1000));
    const city = world.locator("#orbit");
    await city.evaluate(c => { window.originalCityCanvas = c; });
    const clickNode = (id: string) => world.locator('[data-orbit-id="' + id + '"]').evaluate(button => { if (button instanceof HTMLElement) button.click(); });
    const overview = await zoom();
    await clickNode("reedbank");
    const start = await zoom();
    await page.clock.runFor(256);
    const middle = await zoom();
    assert.equal(start, overview);
    assert.ok(middle > start, JSON.stringify([start, middle]));
    await clickNode("home-brook");
    const redirected = await zoom();
    await page.clock.runFor(192);
    assert.ok(await zoom() > redirected);
    await world.locator(".orbit-space").press("ArrowRight");
    const interrupted = await zoom();
    await page.clock.runFor(1000);
    assert.equal(await zoom(), interrupted);
    await choosePlace(world, "lockside");
    await page.clock.runFor(80);
    const finder = await openPlaceFinder(world);
    const held = await zoom();
    await page.clock.runFor(1300);
    await finder.getByRole("combobox").press("Escape");
    assert.equal(await zoom(), held);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await choosePlace(world, "home-cable");
    assert.ok(await zoom() > middle);
    assert.equal(await world.locator(".city-pane").getAttribute("data-cutaway"), "home-cable");
    assert.equal(new URL(page.url()).searchParams.get("place"), "home-cable");
    assert.ok(await city.evaluate(c => c === window.originalCityCanvas));
    assert.deepEqual(errors, []);
  });
