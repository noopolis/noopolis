import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { compileProject, tickMinutes, validateSociety } from "@noopolis/model";
import { berlinSociety } from "../../../../simulation/catalog/berlin-society.ts";
import { engineModule, liveSessionFiles, sessionInput } from "../../../../simulation/live/index.ts";
import type { LiveFrame, SessionInput } from "../../../../simulation/live/index.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { floorInPlan } from "../../../shared/layout/city-floors.ts";
import { streetLocator } from "../../../shared/layout/live-anchors.ts";
import { streetNavigation } from "../../../shared/layout/street-site-navigation.ts";
import {
  FERNSEHTURM, FERNSEHTURM_CAFE_Y, FERNSEHTURM_DECK_Y, FERNSEHTURM_LIFT_CAPACITY, FERNSEHTURM_LIFT_SECONDS,
  FERNSEHTURM_TOP,
} from "./berlin-landmark-fernsehturm.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { cityMapScene } from "./city-map-scene.ts";
import type { NavWorld, Session } from "./navigation-test-support.ts";

const { createSession }: { createSession(input: SessionInput): Session<LiveFrame> } = await import(
  "data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64")
);

const map = cityMap("berlin");
const towerBuilding = map.buildings.find((b) => b.name === "Berliner Fernsehturm" && !b.hidden && b.partOf === undefined)!;

test("Fernsehturm exterior builds 368 m tower with folded roof, 32 m faceted sphere, and self-lit beacons", () => {
  const m = citySolids();
  const top = FERNSEHTURM.draw(m, map, towerBuilding);
  assert.ok(Math.abs(top * CITY_UNIT - 368) < 1, "top matches 368 m");
  assert.ok(Math.abs(FERNSEHTURM_TOP * CITY_UNIT - 368) < 1);
  let maxY = 0;
  let selfLitBeacons = 0;
  let sphereLights = 0;
  for (const face of m.faces) {
    let fMaxY = 0;
    for (const p of face.points) {
      maxY = Math.max(maxY, p[1] ?? 0);
      fMaxY = Math.max(fMaxY, p[1] ?? 0);
    }
    if (face.paint.selfLit && fMaxY > 255 / CITY_UNIT && face.paint.rgb[0] > .8 && face.paint.rgb[1] < .3) selfLitBeacons++;
    if (face.paint.selfLit && fMaxY > 200 / CITY_UNIT && fMaxY < 212 / CITY_UNIT) sphereLights++;
  }
  assert.ok(Math.abs(maxY * CITY_UNIT - 368) < 2, "drawn height near 368 m (" + (maxY * CITY_UNIT).toFixed(1) + " m)");
  assert.ok(selfLitBeacons >= 20, "self-lit red aviation beacons on antenna (" + selfLitBeacons + ")");
  assert.ok(sphereLights >= 40, "self-lit panoramic window facets on sphere (" + sphereLights + ")");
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

  // Staff are seated in the sphere, and guests land indoors on Floor 2 (207 m Sphere cafe).
  const { resolve } = streetNavigation(scene, project);
  const locate = streetLocator(scene, project, resolve);
  const host = locate("fernsehturm", "marek-kowalski");
  assert.ok(!host.offstage);
  assert.equal(host.inside?.id, "fernsehturm");
  assert.equal(host.inside?.floor, 2);
  const tech = locate("fernsehturm", "thomas-weber");
  assert.ok(!tech.offstage);
  assert.equal(tech.inside?.id, "fernsehturm");
  assert.equal(tech.inside?.floor, 1);
  // A resident visiting for coffee gets an indoor spot on Floor 2 (207 m), not outside on the street.
  const guest = locate("fernsehturm", "lukas-hoffmann");
  assert.ok(!guest.offstage && !guest.outside);
  assert.equal(guest.inside?.id, "fernsehturm");
  assert.equal(guest.inside?.floor, 2);
  assert.ok(Math.abs((guest.at?.[1] ?? 0) * CITY_UNIT - 207) < 1.5, "guest stands at 207 m Sphere cafe");
});

test("a trip to the Fernsehturm cafe rides the vertical lift and takes its ~40 s ride time in the live session", () => {
  const project = validateSociety(berlinSociety());
  // Keep one guest's coffee trip (lunch at fernsehturm) for a fast deterministic live-session proof.
  const guest = project.people.find((p) => p.id === "christian-fischer")!;
  const coffeeTrip = guest.trips!.find((t) => t.to === "fernsehturm")!;
  assert.ok(coffeeTrip, "resident has a coffee trip to fernsehturm");
  for (const person of project.people) {
    if (person.id !== guest.id) person.trips = [];
    else person.trips = [{ ...coffeeTrip, from: person.teamIds[0]!, departure: "09:00" }];
  }
  const files = compileProject(project, liveSessionFiles);
  const input = sessionInput(files);
  const world = parse(input.world) as NavWorld & { clock: { sim_per_tick?: string }; routes: Record<string, { to: string; travel_ticks: number; walk?: { via: [number, number][] } }> };
  const liftSection = "walk/lift/fernsehturm/main-lift";
  assert.ok(world.navigation.single_file?.includes(liftSection), "lift section is registered in navigation");
  const liftEdges = world.navigation.links.filter(([, , section]) => section === liftSection);
  assert.ok(liftEdges.length >= 2, "bidirectional vertical lift edges exist in navigation");
  const route = Object.values(world.routes).find((r) => r.to === "fernsehturm");
  assert.ok(route?.walk?.via, "route to fernsehturm has a compiled pedestrian via");
  const stepSec = tickMinutes(world.clock) * 60;
  const via = route.walk.via;
  let liftProgressSpan = 0;
  for (let i = 1; i < via.length; i++) {
    const [p0, n0] = via[i - 1]!, [p1, n1] = via[i]!;
    const y0 = world.navigation.nodes[n0]![1]!, y1 = world.navigation.nodes[n1]![1]!;
    if (y1 - y0 > 50) liftProgressSpan += p1 - p0;
  }
  assert.ok(liftProgressSpan > 0, "trip passes through the 203 m vertical lift segment");
  const compiledLiftSeconds = liftProgressSpan * route.travel_ticks * stepSec;
  assert.ok(
    Math.abs(compiledLiftSeconds - FERNSEHTURM_LIFT_SECONDS) <= 6,
    "compiled lift leg duration " + compiledLiftSeconds.toFixed(1) + " s is within 6 s of " + FERNSEHTURM_LIFT_SECONDS + " s",
  );

  // Run the actual Simfile session and observe the resident rising smoothly through the shaft!
  const session = createSession(input);
  const shaftTicks: { tick: number; yM: number }[] = [];
  let arrivedTick = -1;
  for (let i = 0; i < route.travel_ticks + 12; i++) {
    const step = session.step();
    const agent = step.frame.agents.find((a) => a.id === guest.id);
    if (agent?.at) {
      const yM = (agent.at[1] ?? 0) * CITY_UNIT;
      if (yM > 5 && yM < 201) shaftTicks.push({ tick: step.frame.tick, yM });
    }
    if (step.events.some((e) => e.kind === "presence.arrived" && e.actor === guest.id && e.payload.place === "fernsehturm")) {
      arrivedTick = step.frame.tick;
      break;
    }
  }
  assert.ok(arrivedTick > 0, "resident arrived at fernsehturm");
  assert.ok(shaftTicks.length >= 6, "resident is observed rising inside the shaft across multiple ticks (" + shaftTicks.length + ")");
  for (let i = 1; i < shaftTicks.length; i++) {
    assert.ok(shaftTicks[i]!.yM > shaftTicks[i - 1]!.yM, "height strictly increases during lift ascent");
  }
  const observedSpanSec = (shaftTicks.at(-1)!.tick - shaftTicks[0]!.tick + 1) * stepSec;
  assert.ok(observedSpanSec >= 30 && observedSpanSec <= 50, "observed shaft ride time " + observedSpanSec + " s is ~40 s");
});
