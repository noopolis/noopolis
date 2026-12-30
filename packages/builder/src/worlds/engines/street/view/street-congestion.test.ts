import assert from "node:assert/strict";
import { test } from "vitest";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { liveChecks, projectFiles } from "../../../../simulation/export/index.ts";
import { sessionInput, frameTransition } from "../../../../simulation/live/index.ts";
import type { FrameVehicle, LiveFrame, SessionInput } from "../../../../simulation/live/index.ts";
import { footprintsClear } from "../../../../../scripts/verify-clearance.mjs";
import { emptyWorkspace, parseWorldSource } from "@noopolis/model";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { installPacedClock, playToTick } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

type Pose = Parameters<typeof footprintsClear>[0];
type Size = Parameters<typeof footprintsClear>[1];
interface Session { step(): { frame: LiveFrame } }
interface Engine { createSession(input: SessionInput): Session; sessionInput: typeof sessionInput }
// The parts of the world file this test reads: each body's size and each route's recorded clearance path.
interface WorldFile {
  bodies: Record<string, { size: Size }>;
  routes: Record<string, { clearance: Record<string, { path: number[][] }> }>;
}

function found<T>(item: T | null | undefined): T {
  assert.ok(item !== undefined && item !== null, "not found");
  return item;
}
const pose = (at: number[] | undefined): Pose => {
  const [x, y, z, heading] = found(at);
  return [found(x), found(y), found(z), found(heading)];
};

function rushHourCity(bicycles = true) {
  const project = gridSociety(20, { layout: "metropolis" });
  const drivenHomes = new Set<string>();
  for (const person of project.people) {
    const first = person.trips?.[0];
    const home = person.teamIds[0] ?? "";
    if (!first || person.householdRole === "child") {
      if (!bicycles) for (const trip of person.trips ?? []) if (trip.mode === "Bicycle" || trip.mode === "Car") trip.mode = "Walk";
      continue;
    }
    if (drivenHomes.size < 10 && !drivenHomes.has(home)) {
      first.mode = "Car";
      first.departure = "08:00";
      drivenHomes.add(home);
      // A driver who cycles home would keep a bicycle at the door beside the car.
      if (!bicycles) for (const trip of person.trips ?? []) if (trip.mode === "Bicycle") trip.mode = "Walk";
    } else if (!bicycles) {
      for (const trip of person.trips ?? []) if (trip.mode === "Bicycle" || trip.mode === "Car") trip.mode = "Walk";
    } else if (first.mode === "Car") {
      first.mode = "Bicycle";
    }
  }
  project.liveSession = { ...project.liveSession, startMinute: 479.75 };
  return project;
}

test("Amsterdam rush hour clears the junction and every driver's car reaches its assigned school or work bay", async () => {
  const project = rushHourCity(), files = projectFiles(project);
  const module = found(liveChecks(String(found(files["live-session.json"])))["preview/engine.mjs"]);
  const { createSession, sessionInput } = (await import("data:text/javascript;base64," + Buffer.from(module).toString("base64"))) as Engine;
  const input = sessionInput(files), { bodies, routes } = parseWorldSource(input.world, input.worldFiles) as unknown as WorldFile, session = createSession(input);
  assert.deepEqual(input.bodySizes, Object.fromEntries(Object.entries(bodies).map(([id, spec]) => [id, spec.size])));
  const plan = found(input.privateVehicles), owners = plan.parked.filter(v => v.mode === "car");
  assert.equal(owners.length, 10);
  assert.ok(plan.parked.length > owners.length, "bicycles also join the private fleet");
  assert.equal(project.people.length, 56);
  const trips = new Map(owners.map(owner => [owner.id, plan.moves.find(m => m.id === owner.id && m.from === owner.place)]));
  const delayed = new Set<string>(), moved = new Set<string>();
  const sizeOf = (car: FrameVehicle): Size => found(bodies[car.id]).size;
  let previous: LiveFrame | undefined;
  for (let i = 0; i < 48; i++) {
    const { frame } = session.step();
    const draw = previous && frameTransition(previous, frame);
    const slices = Math.max(1, ...(frame.vehicles ?? []).map(car => (car.trail?.length || 1) - 1));
    for (let part = 0; part <= 2 * slices; part++) {
      const { vehicles = [] } = draw ? draw(part / (2 * slices)) : frame;
      for (let j = 1; j < vehicles.length; j++) for (let k = 0; k < j; k++) {
        const a = found(vehicles[j]), b = found(vehicles[k]);
        assert.ok(footprintsClear(pose(a.at), sizeOf(a), pose(b.at), sizeOf(b)),
          a.id + " overlaps " + b.id + " at tick " + i + ", fraction " + part / (2 * slices));
      }
    }
    for (const car of frame.vehicles ?? []) {
      if (car.mode !== "car") continue;
      if (car.from || car.arrivalMotion) moved.add(car.id);
      if (car.motion?.some((n, i, all) => i > 0 && n === all[i - 1])) delayed.add(car.id);
    }
    previous = frame;
    if (owners.every(owner => frame.vehicles?.find(car => car.id === owner.id)?.place === trips.get(owner.id)?.to)) break;
  }
  assert.equal(moved.size, owners.length);
  assert.ok(delayed.size > 0, "the real morning journeys compete for space");
  const parked = new Set<string>();
  for (const owner of owners) {
    const trip = found(trips.get(owner.id));
    const car = found(found(previous).vehicles?.find(c => c.id === owner.id));
    assert.equal(car.place, trip.to, car.id + " must reach the first scheduled destination");
    assert.deepEqual(car.at, found(found(routes[trip.route]).clearance[found(car.driver)]).path.at(-1)?.slice(1));
    assert.ok(car.parking && !parked.has(car.parking));
    parked.add(car.parking);
  }
});

test("the offline city shows a real queue, then ten parked cars at their morning destinations", { skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 45000 }, async t => {
  const project = rushHourCity(false);
  // Playback defaults to real time; ten times faster still draws every tick of the queue.
  project.liveSession = { ...project.liveSession, speed: 10 };
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 }, reducedMotion: "reduce" });
  await page.context().setOffline(true);
  await installPacedClock(page);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const pane = page.locator(".orbit-pane");
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveCarsParked"]) === 10);
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("tab", { name: "Transit", exact: true }).click();
  const fleet = page.locator(".live-fleet li");
  await fleet.first().waitFor();
  assert.equal(await fleet.count(), 10);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // Step deterministically to tick 4 so slow software frames cannot skip past the two-tick waiting queue.
  await playToTick(page, 4, 1500);
  await page.waitForFunction(() => {
    const listed = document.querySelectorAll(".live-fleet li[data-vehicle-state='waiting']").length;
    return listed > 0 && listed === Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveCarsWaiting"]);
  });
  const artifacts = process.env.NOOPOLIS_LIVE_ARTIFACTS;
  if (artifacts) {
    await mkdir(artifacts, { recursive: true });
    await page.screenshot({ path: path.join(artifacts, "amsterdam-morning-queue.png") });
  }
  // The queue showed in animated playback. The rest of the morning plays without in-between frames: each one is
  // a full software GL draw on a runner without a GPU, and they delay every step behind them.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Play live simulation" }).click();
  const input = sessionInput(projectFiles(project));
  const plan = found(input.privateVehicles);
  const firstStops = Object.fromEntries(plan.parked.map(owner => {
    const trip = found(plan.moves.find(m => m.id === owner.id && m.from === owner.place));
    return [owner.id, (input.places[trip.to] as { label: string }).label];
  }));
  await page.waitForFunction((stops: Record<string, string>) => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane");
    const parked = [...document.querySelectorAll<HTMLElement>(".live-fleet li[data-vehicle-state='parked']")];
    return Number(pane?.dataset["liveCarsParked"]) === 10 && parked.length === 10 &&
      parked.every(row => !!row.querySelector(".activity-row-sub")?.textContent?.startsWith("Parked at " + stops[row.dataset["vehicle"] ?? ""]));
  }, firstStops);
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  assert.equal(await pane.getAttribute("data-live-cars-waiting"), "0");
  assert.equal(await pane.getAttribute("data-live-cars-driving"), "0");
  assert.equal(await page.locator(".live-fleet li[data-vehicle-state='parked']").count(), 10);
  if (artifacts) await page.screenshot({ path: path.join(artifacts, "amsterdam-morning-parked.png") });
  assert.deepEqual(errors, []);
});
