// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { liveChecks, projectFiles } from "../../../../simulation/export/index.ts";
import { sessionInput, frameTransition } from "../../../../simulation/live/index.ts";
import { footprintsClear } from "../../../../../scripts/verify-clearance.mjs";
import { emptyWorkspace, STORAGE } from "@noopolis/model";

test("Canal rush hour clears the junction and every driver's car reaches its assigned school or work bay", async () => {
  const project = canalMetropolis(50), files = projectFiles(project);
  const module = liveChecks(files["live-session.json"])["preview/engine.mjs"];
  const { createSession, sessionInput } = await import("data:text/javascript;base64," + Buffer.from(module).toString("base64"));
  const input = sessionInput(files), { bodies, routes } = parse(input.world), session = createSession(input);
  assert.deepEqual(input.bodySizes, Object.fromEntries(Object.entries(bodies).map(([id, spec]) => [id, spec.size])));
  const owners = input.privateVehicles.parked;
  assert.equal(owners.length, 10);
  assert.equal(project.people.length, 200);
  const trips = new Map(owners.map(owner => [owner.id, input.privateVehicles.moves.find(m => m.id === owner.id && m.from === owner.place)]));
  const delayed = new Set(), moved = new Set();
  let previous;
  for (let i = 0; i < 48; i++) {
    const { frame } = session.step();
    const draw = previous && frameTransition(previous, frame);
    const slices = Math.max(1, ...frame.vehicles.map(car => (car.trail?.length || 1) - 1));
    for (let part = 0; part <= 2 * slices; part++) {
      const { vehicles } = draw ? draw(part / (2 * slices)) : frame;
      for (let j = 1; j < vehicles.length; j++) for (let k = 0; k < j; k++) {
        const a = vehicles[j], b = vehicles[k];
        assert.ok(footprintsClear(a.at, bodies[a.id].size, b.at, bodies[b.id].size),
          a.id + " overlaps " + b.id + " at tick " + i + ", fraction " + part / (2 * slices));
      }
    }
    for (const car of frame.vehicles) {
      if (car.from) moved.add(car.id);
      if (car.motion?.some((n, i, all) => i > 0 && n === all[i - 1])) delayed.add(car.id);
    }
    previous = frame;
    if (owners.every(owner => frame.vehicles.find(car => car.id === owner.id)?.place === trips.get(owner.id).to)) break;
  }
  assert.equal(moved.size, owners.length);
  assert.ok(delayed.size > 0, "the real morning journeys compete for space");
  const parked = new Set();
  for (const owner of owners) {
    const trip = trips.get(owner.id);
    const car = previous.vehicles.find(c => c.id === owner.id);
    assert.equal(car.place, trip.to, car.id + " must reach the first scheduled destination");
    assert.deepEqual(car.at, routes[trip.route].clearance[car.driver].path.at(-1).slice(1));
    assert.ok(car.parking && !parked.has(car.parking));
    parked.add(car.parking);
  }
});

test("the offline city shows a real queue, then ten parked cars at their morning destinations", { skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 45000 }, async t => {
  const { chromium } = await import(process.env.NOOPOLIS_PLAYWRIGHT);
  const project = canalMetropolis(50);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 }, reducedMotion: "reduce" });
  await page.context().setOffline(true);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), {
    key: STORAGE, data: { ...emptyWorkspace(), active: project.id, societies: [project] },
  });
  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  await page.goto(url.href);
  const pane = page.locator(".orbit-pane");
  await page.waitForFunction(() => Number(document.querySelector(".orbit-pane")?.dataset.liveCarsParked) === 10);
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.locator(".live-fleet summary").click();
  const fleet = page.locator(".live-fleet li");
  await fleet.first().waitFor();
  assert.equal(await fleet.count(), 10);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("button", { name: "Play live simulation" }).click();
  await page.waitForFunction(() => {
    const listed = document.querySelectorAll(".live-fleet li[data-vehicle-state='waiting']").length;
    return listed > 0 && listed === Number(document.querySelector(".orbit-pane")?.dataset.liveCarsWaiting);
  });
  const artifacts = process.env.NOOPOLIS_LIVE_ARTIFACTS;
  if (artifacts) {
    await mkdir(artifacts, { recursive: true });
    await page.screenshot({ path: path.join(artifacts, "canal-morning-queue.png") });
  }
  const input = sessionInput(projectFiles(project));
  const firstStops = Object.fromEntries(input.privateVehicles.parked.map(owner => {
    const trip = input.privateVehicles.moves.find(m => m.id === owner.id && m.from === owner.place);
    return [owner.id, input.places[trip.to].label];
  }));
  await page.waitForFunction(stops => {
    const pane = document.querySelector(".orbit-pane");
    const parked = [...document.querySelectorAll(".live-fleet li[data-vehicle-state='parked']")];
    return Number(pane?.dataset.liveCarsParked) === 10 && parked.length === 10 &&
      parked.every(row => row.querySelector("span").textContent.startsWith("Parked at " + stops[row.dataset.vehicle]));
  }, firstStops);
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  assert.equal(await pane.getAttribute("data-live-cars-waiting"), "0");
  assert.equal(await pane.getAttribute("data-live-cars-driving"), "0");
  assert.equal(await page.locator(".live-fleet li[data-vehicle-state='parked']").count(), 10);
  if (artifacts) await page.screenshot({ path: path.join(artifacts, "canal-morning-parked.png") });
  assert.deepEqual(errors, []);
});
