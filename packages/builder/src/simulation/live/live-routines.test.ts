import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety, physicalTravelTicks, teamFields, tickMinutes, type Person, type Society } from "@noopolis/model";
import { addRoutines, type LiveWorld, type RoutineStreets } from "./live-routines.ts";

const commuter = (trips: Person["trips"]): Society => {
  const s = emptySociety("Canal town");
  s.projectType = "society";
  s.teams.push({ ...teamFields("home", "Home"), groupType: "Household" }, { ...teamFields("desk", "Desk"), groupType: "Organization" });
  s.people.push({ id: "ada", name: "Ada", role: "Clerk", story: "", goal: "", instructions: "", teamIds: ["home", "desk"], tools: [], trips });
  return s;
};
const trip = { id: "t1", from: "home", to: "desk", departure: "08:00", minutes: 7380, mode: "car", channels: [] };
// Streets that place both ends on stage: a car finds no path between them; a walker does.
const streets = (): RoutineStreets => ({
  city: { residentScale: 1 },
  locate: (place) => ({ siteId: place }),
  router: (_from: string, _to: string, mode: string) => (mode === "walk" ? { length: 300 } : null),
});

test("an unreachable street trip is reported and left out, never compiled into timetable ticks", () => {
  const world: LiveWorld = { clock: { tick: "1s", sim_per_tick: "5m" } };
  const warnings: string[] = [];
  const timing = addRoutines(commuter([trip]), world, [], warnings, {}, streets);
  assert.deepEqual(world.routes, {});
  assert.equal(timing.ticks, 30, "no 7,380-minute timetable stretches the session");
  assert.match(warnings.join("\n"), /Ada: no car route joins Home and Desk; this trip is left out\./);
});

test("a reachable trip runs on its street length; a trip off the streets keeps its authored minutes", () => {
  const walked: LiveWorld = { clock: { tick: "1s", sim_per_tick: "5m" } };
  const warnings: string[] = [];
  addRoutines(commuter([{ ...trip, mode: "walk" }]), walked, [], warnings, {}, streets);
  assert.deepEqual(warnings, []);
  assert.equal(Object.values(walked.routes ?? {}).length, 1);
  const offstage: LiveWorld = { clock: { tick: "1s", sim_per_tick: "5m" } };
  addRoutines(commuter([{ ...trip, minutes: 30 }]), offstage, [], warnings);
  assert.equal(Object.values(offstage.routes ?? {})[0]?.travel_ticks, Math.ceil(30 / tickMinutes(offstage.clock)));
});

test("a same-building walk uses its indoor path length instead of failing as unreachable", () => {
  const sharedBuilding: RoutineStreets = {
    city: { residentScale: 1 },
    locate: (place) => ({
      at: [0, 0, 0],
      siteId: "block-1",
      inside: { id: "block-1", floor: place === "home" ? 0 : 1 },
      indoor: () => Object.assign(
        () => ({ at: [0, 0, 0] as [number, number, number], mode: "walk" as const, heading: 0, stride: 0, scale: 1, inside: { id: "block-1", floor: 0 } }),
        { legs: [{ span: 20 }], observed: () => undefined },
      ),
    }),
    router: () => null,
  };
  const world: LiveWorld = { clock: { tick: "1s", sim_per_tick: "5s" } };
  const warnings: string[] = [];
  addRoutines(commuter([{ ...trip, mode: "walk", minutes: 15 }]), world, [], warnings, {}, () => sharedBuilding);
  assert.deepEqual(warnings, []);
  const routes = Object.values(world.routes ?? {});
  assert.equal(routes.length, 1);
  assert.equal(routes[0]?.travel_ticks, physicalTravelTicks(20, "walk", 5, 1));
});
