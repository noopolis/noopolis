import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import { sessionInput } from "../../../../simulation/live/index.ts";
import { emptyWorkspace } from "@noopolis/model";
import { projectFiles } from "../../../../simulation/export/index.ts";
import { metropolisScene } from "./street-models.ts";
import type { CameraPose } from "../../../shared/layout/scene-camera.ts";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("World identifies the same car in its parking space, on the road and at work", { skip: !driver, timeout: 30000 }, async t => {
  const project = amsterdamGrid(3, { layout: "metropolis" });
  for (const [i, person] of project.people.entries()) {
    for (const trip of person.trips ?? []) trip.mode = i === 0 ? "Car" : "Walk";
  }
  const input = sessionInput(projectFiles(project)), native = parse(input.world);
  const original = must(must(input.privateVehicles).parked[0]), body = native.bodies[original.id];
  const label = (id: string): string => (input.places[id] as { label: string }).label;
  const name = must(project.people.find(p => p.id === original.driver)).name;
  const city = metropolisScene(project);
  const url = process.env.NOOPOLIS_VEHICLE_PROOF_URL ? new URL(process.env.NOOPOLIS_VEHICLE_PROOF_URL)
    : new URL("../../../../../dist/offline.html", import.meta.url);
  if (url.protocol === "file:") url.searchParams.set("page", "canvas");
  else assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  url.searchParams.set("project", project.id);
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1300, height: 840 } });
  const errors: string[] = [];
  page.on("pageerror", (e: Error) => errors.push(e.message));
  if (url.protocol === "file:") await page.context().setOffline(true);
  else await page.route("**/*", (req: { request(): { url(): string }; continue(): unknown; abort(): unknown }) => new URL(req.request().url()).origin === url.origin ? req.continue() : req.abort());
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const pane = page.locator("[data-pane=world] .orbit-pane");
  await page.waitForSelector(".orbit-pane[data-live-cars-parked='1']");
  await button("Show session activity").click();
  await page.locator(".live-fleet summary").click();
  const row = page.locator(".live-fleet li[data-vehicle='" + original.id + "']");
  assert.match(await row.innerText(), new RegExp(name));
  assert.ok((await row.innerText()).includes("Parked at " + label(body.place)));
  await button("Close session panel").click();
  await button("Street plan").click();
  const space = await pane.locator(".orbit-space").boundingBox();
  assert.ok(space);
  const cam = cityCamera(city.bounds, city.height, { zoom: 1, orbitPan: { x: 0, y: 0 } } as CameraPose, space.width, space.height, true);
  const tip = pane.locator(".city-tip[data-vehicle='" + original.id + "']");
  // Leave the car's center clear of any nearby map label in the top-down plan.
  for (const dx of [0, -.6, .65, -.9, .95]) {
    const p = cam.project([body.at[0] + dx, body.at[1] + .6, body.at[2]]);
    await page.mouse.move(space.x + p.x, space.y + p.y);
    try { await tip.waitFor({ state: "visible", timeout: 320 }); break; } catch { /* try the next offset */ }
  }
  assert.ok(await tip.isVisible());
  assert.ok((await tip.innerText()).includes(name + " · Car · Parked at " + label(body.place)));
  await page.mouse.down(); await page.mouse.up();
  const inspector = page.locator("#inspector[data-entity='" + original.driver + "']");
  await inspector.waitFor();
  assert.ok(await pane.getByRole("button", { name: "Follow " + name + "’s car", exact: true }).isVisible());
  await button("Close inspector").click();
  await button("Show session activity").click();
  await page.locator(".live-fleet summary").click();
  await button("Play live simulation").click();
  await page.waitForSelector(".live-fleet li[data-vehicle-state='driving']");
  assert.equal(await pane.getAttribute("data-live-cars-driving"), "1");
  const destination = native.routes[must(must(input.privateVehicles).moves.find(m => m.from === body.place)).route].to;
  assert.ok((await row.innerText()).includes("Driving from " + label(body.place) + " to " + label(destination)));
  await page.waitForFunction(({ id, text }: { id: string; text: string }) => {
    const r = [...document.querySelectorAll<HTMLElement>(".live-fleet li")].find(e => e.dataset.vehicle === id);
    return r?.dataset.vehicleState === "parked" && r.textContent.includes("Parked at " + text);
  }, { id: original.id, text: label(destination) });
  assert.equal(await pane.getAttribute("data-live-cars-parked"), "1");
  await button("Inspect " + name).click();
  await inspector.waitFor();
  assert.deepEqual(errors, []);
});
