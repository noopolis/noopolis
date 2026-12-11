import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, parseWorldSource, tickMinutes, validateSociety } from "@noopolis/model";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { engineModule, liveSessionFiles, sessionInput } from "../../../../simulation/live/index.ts";
import type { LiveFrame, SessionInput } from "../../../../simulation/live/index.ts";
import { citySolids, floorInPlan, lamplight, streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import {
  FERNSEHTURM, FERNSEHTURM_CAFE_Y, FERNSEHTURM_DECK_Y, FERNSEHTURM_LIFT_CAPACITY, FERNSEHTURM_LIFT_SECONDS,
  FERNSEHTURM_TOP,
} from "./berlin-landmark-fernsehturm.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityMapScene } from "./city-map-scene.ts";
import type { NavWorld, Session } from "./navigation-test-support.ts";

const { createSession }: { createSession(input: SessionInput): Session<LiveFrame> } = await import(
  "data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64")
);

const map = cityMap("berlin");
const towerBuilding = map.buildings.find((b) => b.name === "Berliner Fernsehturm" && !b.hidden && b.partOf === undefined)!;

test("Fernsehturm is found from the Berlin map by name and builds a 368 m tower with a dark steel ball, lit windows and red beacons", () => {
  assert.ok(towerBuilding, "Berliner Fernsehturm exists in baked Berlin map");
  const resolved = mapLandmark(map, towerBuilding);
  assert.equal(resolved, FERNSEHTURM, "mapLandmark resolves Berliner Fernsehturm by name");
  const m = citySolids();
  const top = resolved.draw(m, map, towerBuilding);
  assert.ok(Math.abs(top * CITY_UNIT - 368) < 1, "top matches 368 m");
  assert.ok(Math.abs(FERNSEHTURM_TOP * CITY_UNIT - 368) < 1);
  let maxY = 0;
  let selfLitBeacons = 0;
  let litSphereFacets = 0, steelSphereFacets = 0;
  let litSphereWindows = 0;
  for (const face of m.faces) {
    let fMaxY = 0;
    for (const p of face.points) {
      maxY = Math.max(maxY, p[1] ?? 0);
      fMaxY = Math.max(fMaxY, p[1] ?? 0);
    }
    if (face.paint.selfLit && fMaxY > 255 / CITY_UNIT && face.paint.rgb[0] > .8 && face.paint.rgb[1] < .3) selfLitBeacons++;
    const shell = fMaxY > 192 / CITY_UNIT && fMaxY < 223.5 / CITY_UNIT && !(fMaxY > 202 / CITY_UNIT && fMaxY < 210.2 / CITY_UNIT);
    if (shell && face.paint.emissive) litSphereFacets++;
    if (shell && !face.paint.emissive) steelSphereFacets++;
    if (face.paint.emissive && fMaxY > 202 / CITY_UNIT && fMaxY < 211 / CITY_UNIT && face.points.length === 4) {
      litSphereWindows++;
      // What the pane gives off after dusk (shader-chunks.ts): a self-lit colour 1.15 times its own, else the lamplight.
      const [r, g, b] = face.paint.selfLit ? face.paint.rgb.map((v) => Math.min(1, v * 1.15)) : [...lamplight];
      assert.ok(r! > g! && g! > b! && b! < .4, "a pane glows warm amber: " + [r, g, b]);
      assert.ok(Math.max(r!, g!, b!) < .9 && .2126 * r! + .7152 * g! + .0722 * b! < .7, "a pane's light stays below white and the bloom: " + [r, g, b]);
    }
  }
  assert.ok(Math.abs(maxY * CITY_UNIT - 368) < 2, "drawn height near 368 m (" + (maxY * CITY_UNIT).toFixed(1) + " m)");
  assert.ok(selfLitBeacons >= 20, "self-lit red aviation beacons on antenna (" + selfLitBeacons + ")");
  assert.ok(steelSphereFacets >= 200, "faceted steel panels on the sphere (" + steelSphereFacets + ")");
  assert.equal(litSphereFacets, 0, "the ball's steel gives no light of its own after dusk, only its windows do");
  assert.ok(litSphereWindows >= 40, "emissive panoramic window facets on sphere (" + litSphereWindows + ")");
});

test("Fernsehturm lays out 3 walkable levels at real elevations with a 40 s lift and guest spots in the Sphere cafe", () => {
  const project = validateSociety(berlinSociety());
  const scene = cityMapScene(project, false, false);
  const b = scene.buildings.get("fernsehturm");
  assert.ok(b?.frame, "fernsehturm is laid out on its real map footprint");
  assert.equal(b.use, "cafe");
  assert.equal(b.plan.floors.length, 3);
  assert.ok(Math.abs((b.frame.levels[0] ?? 0) - .34) < .01);
  assert.ok(Math.abs((b.frame.levels[1] ?? 0) - FERNSEHTURM_DECK_Y) < .01);
  assert.ok(Math.abs((b.frame.levels[2] ?? 0) - FERNSEHTURM_CAFE_Y) < .01);
  assert.equal(b.frame.lifts?.length, 1);
  assert.equal(b.frame.lifts?.[0]?.rideSeconds, FERNSEHTURM_LIFT_SECONDS);
  assert.equal(b.frame.lifts?.[0]?.capacity, FERNSEHTURM_LIFT_CAPACITY);
  assert.equal(b.frame.guestFloor, 2);

  // Base pavilion ceiling stops at 10 m so opening floor 0 lifts the shaft away.
  const f0 = floorInPlan(b, 0), f1 = floorInPlan(b, 1), f2 = floorInPlan(b, 2);
  assert.ok(f0.ceiling * CITY_UNIT < 11, "base pavilion ceiling under 11 m");
  assert.ok(Math.abs(f1.base * CITY_UNIT - 203) < 1, "observation deck at 203 m");
  assert.ok(Math.abs(f2.base * CITY_UNIT - 207) < 1, "Sphere cafe at 207 m");

  // Staff are seated across both sphere levels, and guests land indoors on Floor 2 (207 m Sphere cafe).
  const { resolve } = streetNavigation(scene, project);
  const locate = streetLocator(scene, project, resolve);
  const cafeHost = locate("fernsehturm", "marek-kowalski");
  assert.ok(!cafeHost.offstage);
  assert.equal(cafeHost.inside?.id, "fernsehturm");
  assert.equal(cafeHost.inside?.floor, 2);
  const deckHost = locate("fernsehturm", "julia-klein");
  assert.ok(!deckHost.offstage);
  assert.equal(deckHost.inside?.id, "fernsehturm");
  assert.equal(deckHost.inside?.floor, 1);
  // A resident visiting for coffee gets an indoor spot on Floor 2 (207 m), not outside on the street.
  const guest = locate("fernsehturm", "lukas-hoffmann");
  assert.ok(!guest.offstage && !guest.outside);
  assert.equal(guest.inside?.id, "fernsehturm");
  assert.equal(guest.inside?.floor, 2);
  assert.ok(Math.abs((guest.at?.[1] ?? 0) * CITY_UNIT - 207) < 1.5, "guest stands at 207 m Sphere cafe");
});

test("a trip to the Fernsehturm cafe rides the vertical lift service and takes its ~40 s ride time in the live session", () => {
  const project = validateSociety(berlinSociety());
  project.population = undefined;
  // The lift is checked tick by tick at the 5 s street tick; Berlin's preset runs its rush at a coarser one.
  project.liveSession = { ...project.liveSession, simSecondsPerTick: 5, publicTransport: undefined };
  const guest = project.people.find((p) => p.teamIds[0] !== "fernsehturm" && p.trips?.some((t) => t.to === "fernsehturm"))!;
  assert.ok(guest, "a resident has a trip to fernsehturm");
  const coffeeTrip = guest.trips!.find((t) => t.to === "fernsehturm")!;
  for (const person of project.people) {
    if (person.id !== guest.id) person.trips = [];
    else person.trips = [{ ...coffeeTrip, from: person.teamIds[0]!, departure: "09:00", mode: "Walk", party: undefined }];
  }
  const files = compileProject(project, liveSessionFiles);
  const input = sessionInput(files);
  const world = parseWorldSource(input.world, input.worldFiles) as unknown as NavWorld & {
    clock: { sim_per_tick?: string };
    services?: Record<string, { mode: string; capacity?: number; stops: { id: string; travel_ticks: number }[] }>;
    routes: Record<string, { to: string; travel_ticks: number; ride?: { line: string; board: string; alight: string; access_ticks: number; exit_ticks: number } }>;
  };
  const liftService = world.services?.["lift/fernsehturm/main-lift"];
  assert.ok(liftService, "Fernsehturm lift is compiled as a Simfile scheduled service");
  assert.equal(liftService.mode, "lift");
  assert.equal(liftService.capacity, FERNSEHTURM_LIFT_CAPACITY);
  assert.ok(!world.navigation.single_file?.some((s) => s.startsWith("walk/lift/")), "lift uses service capacity, not single_file");
  const stepSec = tickMinutes(world.clock) * 60;
  assert.equal(liftService.stops[0]!.travel_ticks * stepSec, FERNSEHTURM_LIFT_SECONDS);

  const route = Object.values(world.routes).find((r) => r.to === "fernsehturm");
  assert.equal(route?.ride?.line, "lift/fernsehturm/main-lift");
  assert.equal(route?.ride?.board, "floor-0");
  assert.equal(route?.ride?.alight, "floor-1");

  const session = createSession(input);
  const shaftTicks: { tick: number; yM: number }[] = [];
  let boardedTick = -1, alightedTick = -1, arrivedTick = -1;
  for (let i = 0; i < (route?.travel_ticks ?? 150) + 60; i++) {
    const step = session.step();
    const agent = step.frame.agents.find((a) => a.id === guest.id);
    if (agent?.stage === "riding" && typeof agent.vehicleId === "string") {
      const cab = step.frame.vehicles?.find((v) => v.id === agent.vehicleId);
      const yM = (cab?.at?.[1] ?? 0) * CITY_UNIT;
      if (yM > 5 && yM < 201) shaftTicks.push({ tick: step.frame.tick, yM });
    }
    if (step.events.some((e) => e.kind === "service.boarded" && e.actor === guest.id)) boardedTick = step.frame.tick;
    if (step.events.some((e) => e.kind === "service.alighted" && e.actor === guest.id)) alightedTick = step.frame.tick;
    if (step.events.some((e) => e.kind === "presence.arrived" && e.actor === guest.id && e.payload.place === "fernsehturm")) {
      arrivedTick = step.frame.tick;
      break;
    }
  }
  assert.ok(boardedTick > 0, "resident boarded the lift service");
  assert.ok(alightedTick > boardedTick, "resident alighted at 203 m");
  assert.ok(arrivedTick >= alightedTick, "resident arrived at fernsehturm Sphere cafe");
  assert.ok(shaftTicks.length >= 6, "lift cab rises across multiple ticks (" + shaftTicks.length + ")");
  for (let i = 1; i < shaftTicks.length; i++) {
    assert.ok(shaftTicks[i]!.yM > shaftTicks[i - 1]!.yM, "cab height strictly increases during ascent");
  }
  const rideSeconds = (alightedTick - boardedTick) * stepSec;
  assert.ok(rideSeconds >= 35 && rideSeconds <= 55, "lift ride time " + rideSeconds + " s matches ~40 s");
});

test("lift capacity holds at 12 riders per ride so a 13th rider waits in the lobby for the next ride", () => {
  const project = validateSociety(berlinSociety());
  project.population = undefined;
  // Departures are timed in 5 s ticks (12 a minute) around the lift's 20-tick cycle.
  project.liveSession = { ...project.liveSession, startMinute: 540, simSecondsPerTick: 5, publicTransport: undefined };
  project.relations = [];
  const sample = project.people.find((p) => !p.teamIds.includes("fernsehturm") && p.trips?.some((t) => t.to === "fernsehturm"))!;
  const templateTrip = sample.trips!.find((t) => t.to === "fernsehturm")!;
  // Pick 13 distinct households (one visitor per home) so all 13 fit within the Sphere cafe guest spots.
  const seenHomes = new Set<string>(), visitors: typeof project.people = [];
  for (const person of project.people) {
    const home = person.teamIds[0]!;
    if (person.teamIds.includes("fernsehturm") || seenHomes.has(home)) continue;
    seenHomes.add(home);
    visitors.push(person);
    if (visitors.length === FERNSEHTURM_LIFT_CAPACITY + 1) break;
  }
  assert.equal(visitors.length, 13, "13 visitors from 13 households travel to Fernsehturm");
  const visitorIds = new Set(visitors.map((p) => p.id));
  for (const person of project.people) {
    person.trips = visitorIds.has(person.id)
      ? [{ ...templateTrip, id: "probe-" + person.id, from: person.teamIds[0]!, to: "fernsehturm", mode: "Walk", departure: "09:00", party: undefined }]
      : [];
  }
  const probeInput = sessionInput(compileProject(project, liveSessionFiles));
  const probeWorld = parseWorldSource(probeInput.world, probeInput.worldFiles) as unknown as {
    routes: Record<string, { from: string; to: string; ride?: { access_ticks: number } }>;
  };
  const accessByFrom = new Map<string, number>();
  for (const r of Object.values(probeWorld.routes)) {
    if (r.to === "fernsehturm" && r.ride) accessByFrom.set(r.from, r.ride.access_ticks);
  }
  assert.equal(accessByFrom.size, 13, "all 13 visitors compile a lift route to Fernsehturm");
  // Measure each real walk at 09:00. Crossings and indoor travel can delay a visitor past the route's nominal access time.
  const approach = createSession(probeInput), lobbyAfter = new Map<string, number>();
  const longestWalk = Math.max(...accessByFrom.values());
  for (let tick = 0; tick < longestWalk + 180 && lobbyAfter.size < visitors.length; tick++) {
    const { frame, events } = approach.step();
    for (const a of frame.agents) if (visitorIds.has(a.id) && a.service === "lift/fernsehturm/main-lift" && a.stage === "waiting" && !lobbyAfter.has(a.id))
      lobbyAfter.set(a.id, frame.tick);
    for (const e of events) if (e.kind === "service.boarded" && e.actor && visitorIds.has(e.actor) && !lobbyAfter.has(e.actor))
      lobbyAfter.set(e.actor, frame.tick);
  }
  assert.equal(lobbyAfter.size, visitors.length, "all 13 test walks reach the lift lobby");
  // Whole-minute departures round to the nearest 12 ticks. Aim for the middle of the cab's 20-tick cycle.
  const targetTick = Math.ceil((Math.max(...lobbyAfter.values()) + 12) / 20) * 20 + 10;
  const fmt = (m: number) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  for (const person of project.people) {
    if (!visitorIds.has(person.id)) {
      person.trips = [];
      continue;
    }
    const depMin = 540 + Math.round((targetTick - lobbyAfter.get(person.id)!) / 12);
    person.trips = [{ ...templateTrip, id: "coffee-" + person.id, from: person.teamIds[0]!, to: "fernsehturm", mode: "Walk", departure: fmt(depMin), party: undefined }];
  }
  const files = compileProject(project, liveSessionFiles);
  const input = sessionInput(files);
  const session = createSession(input);

  const boardedAt = new Map<string, number>();
  const arrivedAt = new Map<string, number>();
  let maxPassengers = 0, maxWaiters = 0, sawWaitingWhileFull = false;

  for (let i = 0; i < targetTick + 180; i++) {
    const step = session.step();
    const cab = step.frame.vehicles?.find((v) => v.service === "lift/fernsehturm/main-lift");
    const aboard = cab?.passengers?.length ?? 0;
    if (aboard > maxPassengers) maxPassengers = aboard;
    const waitingNow = step.frame.agents.filter((a) => visitorIds.has(a.id) && a.service === "lift/fernsehturm/main-lift" && a.stage === "waiting");
    if (waitingNow.length > maxWaiters) maxWaiters = waitingNow.length;
    if (aboard === FERNSEHTURM_LIFT_CAPACITY && waitingNow.length > 0) sawWaitingWhileFull = true;
    for (const e of step.events) {
      if (e.kind === "service.boarded" && e.actor && visitorIds.has(e.actor) && !boardedAt.has(e.actor)) boardedAt.set(e.actor, step.frame.tick);
      if (e.kind === "presence.arrived" && e.actor && visitorIds.has(e.actor) && e.payload.place === "fernsehturm") arrivedAt.set(e.actor, step.frame.tick);
    }
    if (arrivedAt.size === visitors.length) break;
  }

  assert.ok(maxWaiters >= 10, "visitors queue in the lobby before boarding (" + maxWaiters + ")");
  assert.equal(maxPassengers, FERNSEHTURM_LIFT_CAPACITY, "lift cab never exceeds capacity of 12 riders");
  assert.ok(sawWaitingWhileFull, "13th rider waits in the lobby while the 12-rider cab is full");
  assert.equal(boardedAt.size, visitors.length, "all 13 riders eventually board the lift");
  assert.equal(arrivedAt.size, visitors.length, "all 13 riders reach the Fernsehturm cafe");
  const sortedBoardTicks = [...boardedAt.values()].sort((a, b) => a - b);
  const twelfthBoard = sortedBoardTicks[FERNSEHTURM_LIFT_CAPACITY - 1]!;
  const thirteenthBoard = sortedBoardTicks[FERNSEHTURM_LIFT_CAPACITY]!;
  assert.ok(
    thirteenthBoard - twelfthBoard >= 16,
    "13th rider boards the next ride (" + thirteenthBoard + " vs " + twelfthBoard + ")",
  );
});
