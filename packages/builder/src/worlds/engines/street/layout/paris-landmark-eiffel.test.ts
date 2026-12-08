import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, parseWorldSource, tickMinutes, validateSociety } from "@noopolis/model";
import { parisSociety } from "../../../../simulation/catalog/index.ts";
import { engineModule, liveSessionFiles, sessionInput } from "../../../../simulation/live/index.ts";
import type { LiveFrame, SessionInput } from "../../../../simulation/live/index.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { floorInPlan } from "../../../shared/layout/city-floors.ts";
import { streetLocator } from "../../../shared/layout/live-anchors.ts";
import { streetNavigation } from "../../../shared/layout/street-site-navigation.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { cityMapScene } from "./city-map-scene.ts";
import type { NavWorld, Session } from "./navigation-test-support.ts";
import {
  EIFFEL_FLOOR1_Y, EIFFEL_FLOOR2_Y, EIFFEL_LIFT_CAPACITY, EIFFEL_LIFT_SECONDS, EIFFEL_SUMMIT_Y,
  EIFFEL_TOP, EIFFEL_TOWER, eiffelNightEffect,
} from "./paris-landmark-eiffel.ts";

const { createSession }: { createSession(input: SessionInput): Session<LiveFrame> } = await import(
  "data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64")
);

const map = cityMap("paris");
const towerBuilding = map.buildings.find((b) => b.name === "Tour Eiffel" && !b.hidden && b.partOf === undefined)!;

test("Tour Eiffel exterior builds 330 m brown-bronze lattice tower with golden night glow and hourly sparkle", () => {
  const m = citySolids();
  const top = EIFFEL_TOWER.draw(m, map, towerBuilding);
  assert.ok(Math.abs(top * CITY_UNIT - 330) < 1, "top matches 330 m");
  assert.ok(Math.abs(EIFFEL_TOP * CITY_UNIT - 330) < 1);
  let maxY = 0, nightLitBronze = 0, redBeacons = 0;
  for (const face of m.faces) {
    let fMaxY = 0;
    for (const p of face.points) {
      maxY = Math.max(maxY, p[1] ?? 0);
      fMaxY = Math.max(fMaxY, p[1] ?? 0);
    }
    if (face.paint.emissive && !face.paint.selfLit) nightLitBronze++;
    if (face.paint.selfLit && fMaxY > 310 / CITY_UNIT && face.paint.rgb[0] > 0.5 && face.paint.rgb[1] < 0.3) redBeacons++;
  }
  assert.ok(Math.abs(maxY * CITY_UNIT - 330) < 2, "drawn height near 330 m (" + (maxY * CITY_UNIT).toFixed(1) + " m)");
  assert.ok(nightLitBronze >= 200, "golden night illumination on brown-bronze ironwork (" + nightLitBronze + ")");
  assert.ok(redBeacons >= 10, "aviation beacons on antenna mast (" + redBeacons + ")");

  const fx = eiffelNightEffect(map, towerBuilding);
  assert.equal(fx.sparklePhases?.length, 3);
  assert.equal(fx.sparkleMinutes, 5);
  assert.ok((fx.sparklePhases?.[0]?.faces.length ?? 0) >= 60, "each sparkle phase has strobe quads");
  assert.ok((fx.beacon?.solids.faces.length ?? 0) >= 4, "rotating summit searchlight beacon mesh present");
});

test("Tour Eiffel lays out 4 visitable levels (0, 57.6, 115.7, 276.1 m) with multi-stop lifts and staff/guests on platforms", () => {
  const project = validateSociety(parisSociety());
  const scene = cityMapScene(project, false, false);
  const b = scene.buildings.get("tour-eiffel");
  assert.ok(b?.frame, "tour-eiffel is laid out on its real map footprint");
  assert.equal(b.plan.floors.length, 4);
  assert.ok(Math.abs((b.frame.levels[1] ?? 0) - EIFFEL_FLOOR1_Y) < 0.01);
  assert.ok(Math.abs((b.frame.levels[2] ?? 0) - EIFFEL_FLOOR2_Y) < 0.01);
  assert.ok(Math.abs((b.frame.levels[3] ?? 0) - EIFFEL_SUMMIT_Y) < 0.01);
  assert.equal(b.frame.lifts?.length, 1);
  assert.deepEqual(b.frame.lifts?.[0]?.floors, [0, 1, 2, 3]);
  assert.equal(b.frame.lifts?.[0]?.rideSeconds, EIFFEL_LIFT_SECONDS);
  assert.equal(b.frame.lifts?.[0]?.capacity, EIFFEL_LIFT_CAPACITY);
  assert.equal(b.frame.guestFloor, 3);

  assert.ok(Math.abs(floorInPlan(b, 1).base * CITY_UNIT - 57.6) < 1);
  assert.ok(Math.abs(floorInPlan(b, 2).base * CITY_UNIT - 115.7) < 1);
  assert.ok(Math.abs(floorInPlan(b, 3).base * CITY_UNIT - 276.1) < 1);

  const { resolve } = streetNavigation(scene, project);
  const locate = streetLocator(scene, project, resolve);
  const guide = locate("tour-eiffel", "valentin-duval");
  assert.ok(!guide.offstage);
  assert.equal(guide.inside?.id, "tour-eiffel");
  assert.equal(guide.inside?.floor, 1);
  const host = locate("tour-eiffel", "amelie-duval");
  assert.ok(!host.offstage);
  assert.equal(host.inside?.id, "tour-eiffel");
  assert.equal(host.inside?.floor, 3);
  const guest = locate("tour-eiffel", "romain-fabre");
  assert.ok(!guest.offstage && !guest.outside);
  assert.equal(guest.inside?.id, "tour-eiffel");
  assert.equal(guest.inside?.floor, 3);
  assert.ok(Math.abs((guest.at?.[1] ?? 0) * CITY_UNIT - 276.1) < 1.5, "guest stands on 276 m summit deck");
});

test("a trip to the Tour Eiffel rides the multi-stop Simfile lift service up to the 276 m summit", () => {
  const project = validateSociety(parisSociety());
  const guest = project.people.find((p) => p.id === "romain-fabre")!;
  const home = guest.teamIds[0]!;
  for (const person of project.people) {
    person.trips = person.id === guest.id
      ? [{ id: "eiffel-visit", from: home, to: "tour-eiffel", departure: "09:00", mode: "Walk", minutes: 20, channels: ["Neighborhood noticeboard"] }]
      : [];
  }
  const files = compileProject(project, liveSessionFiles);
  const input = sessionInput(files);
  const world = parseWorldSource(input.world, input.worldFiles) as unknown as NavWorld & {
    clock: { sim_per_tick?: string };
    services?: Record<string, { mode: string; capacity?: number; stops: { id: string; travel_ticks: number; path: number[][] }[] }>;
    routes: Record<string, { to: string; travel_ticks: number; ride?: { line: string; board: string; alight: string } }>;
  };
  const liftService = world.services?.["lift/tour-eiffel/tower-lift"];
  assert.ok(liftService, "Tour Eiffel lift is compiled as a Simfile scheduled service");
  assert.equal(liftService.mode, "lift");
  assert.equal(liftService.capacity, EIFFEL_LIFT_CAPACITY);
  assert.deepEqual(liftService.stops.map((s) => s.id), ["floor-0", "floor-1", "floor-2", "floor-3"]);
  // Every multi-stop lift pose must be transformed into world coordinates at Tour Eiffel (not frame-local [0, y, 0]).
  for (const stop of liftService.stops) {
    const [, sx, , sz] = stop.path[0]!;
    assert.ok(Math.hypot((sx ?? 0) - towerBuilding.rings[0]![0]![0]!, (sz ?? 0) - towerBuilding.rings[0]![0]![1]!) < 80,
      "lift stop " + stop.id + " is in world space at Tour Eiffel (" + sx + ", " + sz + ")");
  }

  const route = Object.values(world.routes).find((r) => r.to === "tour-eiffel");
  assert.equal(route?.ride?.line, "lift/tour-eiffel/tower-lift");
  assert.equal(route?.ride?.board, "floor-0");
  assert.equal(route?.ride?.alight, "floor-3");

  const session = createSession(input);
  let boarded = -1, alighted = -1, arrived = -1, maxCabY = 0, cabId: string | undefined;
  for (let i = 0; i < (route?.travel_ticks ?? 220) + 120; i++) {
    const step = session.step();
    const agent = step.frame.agents.find((a) => a.id === guest.id);
    if (agent?.stage === "riding" && typeof agent.vehicleId === "string") cabId = agent.vehicleId;
    // A coarse tick may sample the last leg only halfway up; the cab stands at the summit the tick the visitor alights.
    if (cabId && alighted < 0) {
      const cab = step.frame.vehicles?.find((v) => v.id === cabId);
      maxCabY = Math.max(maxCabY, (cab?.at?.[1] ?? 0) * CITY_UNIT);
    }
    if (step.events.some((e) => e.kind === "service.boarded" && e.actor === guest.id)) boarded = step.frame.tick;
    if (step.events.some((e) => e.kind === "service.alighted" && e.actor === guest.id)) alighted = step.frame.tick;
    if (step.events.some((e) => e.kind === "presence.arrived" && e.actor === guest.id && e.payload.place === "tour-eiffel")) {
      arrived = step.frame.tick;
      break;
    }
  }
  const stepSec = tickMinutes(world.clock) * 60;
  assert.ok(boarded > 0, "visitor boarded Tour Eiffel lift");
  assert.ok(alighted > boarded, "visitor alighted at summit");
  assert.ok(arrived >= alighted, "visitor arrived on summit deck");
  assert.ok(maxCabY > 200, "lift cab climbed above 200 m (" + maxCabY.toFixed(1) + " m)");
  assert.ok((alighted - boarded) * stepSec >= 75, "multi-stop summit lift ride takes realistic duration");
});

function visitEiffel(keepCrowd: boolean): { maxPassengers: number; sawWaitingWhileFull: boolean; arrived: number } {
  const project = validateSociety(parisSociety());
  if (!keepCrowd) delete project.population;
  const candidates = project.people.filter((p) => p.teamIds[0] !== "tour-eiffel" && !p.teamIds.includes("tour-eiffel"));
  for (const person of project.people) {
    person.trips = candidates.includes(person)
      ? [{ id: "probe-" + person.id, from: person.teamIds[0]!, to: "tour-eiffel", departure: "09:00", mode: "Walk", minutes: 25, channels: ["Neighborhood noticeboard"] }]
      : [];
  }
  const probeInput = sessionInput(compileProject(project, liveSessionFiles));
  const probeWorld = parseWorldSource(probeInput.world, probeInput.worldFiles) as unknown as {
    clock: { sim_per_tick?: string };
    services?: Record<string, { stops: { dwell_ticks: number; travel_ticks: number }[] }>;
    routes: Record<string, { from: string; to: string; ride?: { access_ticks: number } }>;
  };
  const accessByFrom = new Map<string, number>();
  for (const r of Object.values(probeWorld.routes)) {
    if (r.to === "tour-eiffel" && r.ride) accessByFrom.set(r.from, r.ride.access_ticks);
  }
  const perHome = new Map<string, number>(), visitors: typeof candidates = [];
  for (const person of candidates.filter((p) => accessByFrom.has(p.teamIds[0]!)).sort((a, b) => accessByFrom.get(a.teamIds[0]!)! - accessByFrom.get(b.teamIds[0]!)!)) {
    const home = person.teamIds[0]!;
    if ((perHome.get(home) ?? 0) >= 2) continue;
    perHome.set(home, (perHome.get(home) ?? 0) + 1);
    visitors.push(person);
    if (visitors.length === EIFFEL_LIFT_CAPACITY + 1) break;
  }
  assert.equal(visitors.length, EIFFEL_LIFT_CAPACITY + 1, "13 visitors travel to Tour Eiffel");
  const visitorIds = new Set(visitors.map((p) => p.id));
  const maxAccess = Math.max(...visitors.map((p) => accessByFrom.get(p.teamIds[0]!)!));
  const liftStops = probeWorld.services?.["lift/tour-eiffel/tower-lift"]?.stops ?? [];
  const cycleTicks = liftStops.reduce((sum, stop) => sum + stop.dwell_ticks + stop.travel_ticks, 0);
  const ticksPerMinute = 60 / (tickMinutes(probeWorld.clock) * 60);
  // Shift each household so its compiled walk ends in the same away half of one lap.
  const targetTick = Math.ceil((maxAccess + 20) / cycleTicks) * cycleTicks + Math.floor(cycleTicks / 2);
  const fmt = (m: number) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  project.liveSession = { ...project.liveSession, startMinute: 540 };
  for (const person of project.people) {
    if (!visitorIds.has(person.id)) {
      person.trips = [];
      continue;
    }
    const depMin = 540 + Math.floor((targetTick - accessByFrom.get(person.teamIds[0]!)!) / ticksPerMinute);
    person.trips = [{ id: "visit-" + person.id, from: person.teamIds[0]!, to: "tour-eiffel", departure: fmt(depMin), mode: "Walk", minutes: 25, channels: ["Neighborhood noticeboard"] }];
  }
  const session = createSession(sessionInput(compileProject(project, liveSessionFiles)));
  const boardedAt = new Map<string, number>();
  const arrivedAt = new Map<string, number>();
  let maxPassengers = 0, sawWaitingWhileFull = false;

  for (let i = 0; i < targetTick + 260; i++) {
    const step = session.step();
    const cab = step.frame.vehicles?.find((v) => v.service === "lift/tour-eiffel/tower-lift");
    const aboard = cab?.passengers?.length ?? 0;
    if (aboard > maxPassengers) maxPassengers = aboard;
    const waitingNow = step.frame.agents.filter((a) => visitorIds.has(a.id) && a.service === "lift/tour-eiffel/tower-lift" && a.stage === "waiting");
    if (aboard === EIFFEL_LIFT_CAPACITY && waitingNow.length > 0) sawWaitingWhileFull = true;
    for (const e of step.events) {
      if (e.kind === "service.boarded" && e.actor && visitorIds.has(e.actor) && !boardedAt.has(e.actor)) boardedAt.set(e.actor, step.frame.tick);
      if (e.kind === "presence.arrived" && e.actor && visitorIds.has(e.actor) && e.payload.place === "tour-eiffel") arrivedAt.set(e.actor, step.frame.tick);
    }
    if (arrivedAt.size === visitors.length) break;
  }
  return { maxPassengers, sawWaitingWhileFull, arrived: arrivedAt.size };
}

test("Tour Eiffel lift capacity holds at 12 riders per ride so a 13th rider waits for the next ride", () => {
  const ride = visitEiffel(false);
  assert.equal(ride.maxPassengers, EIFFEL_LIFT_CAPACITY, "lift cab never exceeds capacity of 12 riders");
  assert.ok(ride.sawWaitingWhileFull, "13th rider waits in the lobby while the 12-rider cab is full");
  assert.equal(ride.arrived, EIFFEL_LIFT_CAPACITY + 1, "all 13 riders reach the Tour Eiffel summit");
});

test("Tour Eiffel visitors all board when the city crowd is out", () => {
  const ride = visitEiffel(true);
  assert.equal(ride.arrived, EIFFEL_LIFT_CAPACITY + 1, "all 13 riders reach the Tour Eiffel summit");
});
