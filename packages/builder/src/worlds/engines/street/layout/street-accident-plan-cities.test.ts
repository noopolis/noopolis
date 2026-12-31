import assert from "node:assert/strict";
import { it } from "vitest";
import { reidProject, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { engineModule, moduleAsScript, prepareSession, type LiveSession, type SessionInput } from "../../../../simulation/live/index.ts";
import { ACCIDENT_HOURS, accidentsPerDay, cityAccidentRates } from "./city-accidents.ts";
import { planAccidents, streetsKm2 } from "./street-accident-plan.ts";
import { buildSessionRoadTraffic } from "./street-traffic-placement.ts";

// The streets of real cities find a real pair for nearly every accident the table asks for.
for (const id of ["berlin", "paris", "tokyo"]) it(`${id}: a hundred days have as many accidents as the table, at the same hours`, () => {
  const { settings } = prepareSession(validateSociety(registryDocument(`society/${id}`))).input!, rates = cityAccidentRates(id)!;
  const view = buildSessionRoadTraffic({ driveSide: settings.trafficDriveSide, signals: settings.trafficSignals, places: settings.trafficPlaces, road: settings.trafficRoad })!;
  const busy = (tick: number): number => Math.min(1, .15 + ACCIDENT_HOURS[Math.floor(tick / 3600) % 24]! / 900);
  const streets = { view, rates, seed: id, scale: .7, tickSeconds: 1, out: (tick: number) => ({ car: 60 * busy(tick), van: 14 * busy(tick), taxi: 24 * busy(tick) }),
    parked: () => Object.fromEntries(view.places.map(({ id: place, spots }) => [place, { car: Math.ceil(spots.length * .7) }])) };
  const found = Array.from({ length: 100 }, (_, day) => planAccidents(streets, day)).flat(), want = accidentsPerDay(rates, streetsKm2(view)) * 100, all = ACCIDENT_HOURS.reduce((a, b) => a + b);
  assert.ok(Math.abs(found.length / want - 1) < .2, `${found.length} accidents for ${want.toFixed(0)}`);
  for (const part of [6, 12, 18]) {
    const got = found.filter(({ tick }) => { const hour = tick / 3600 % 24; return hour >= part && hour < part + 6; }).length / found.length, share = ACCIDENT_HOURS.slice(part, part + 6).reduce((a, b) => a + b) / all;
    assert.ok(Math.abs(got - share) < .2 * share + 1.5 * Math.sqrt(share / found.length), `from ${part} o'clock: ${got.toFixed(2)} for ${share.toFixed(2)}`);
  }
}, 120_000);

it("the Berlin worker takes two live cars, reports the crash on a jump and reopens the road", () => {
  const town = reidProject(registryDocument("society/berlin"), "berlin-000000be");
  town.liveSession = { ...town.liveSession, startMinute: 630 };
  const input = prepareSession(validateSociety(town)).input!;
  assert.ok(input.settings.accidents && input.settings.vehiclesByHour);
  const { createSession } = moduleAsScript(engineModule()) as { createSession(input: SessionInput): LiveSession };
  const session = createSession(input), run = Array.from({ length: 22 }, () => session.step());
  const step = run.find(s => s.events.some(e => e.kind === "road.accident"))!;
  const at = step.frame.tick, accident = step.frame.flows!.through!.road!.accidents.find(a => Math.ceil(a.contact) === at)!;
  assert.equal(new Set(accident.cars.map(c => c.id)).size, 2);
  assert.ok(accident.cars.every(c => c.id.startsWith("flow/")));
  assert.ok(step.events.some(e => e.kind === "navigation.closed"));
  assert.ok(run[accident.clear]!.events.some(e => e.kind === "navigation.opened"));
  const jumped = createSession(input).seekCoarse!(at + 1);
  assert.deepEqual(jumped.frame.flows!.through!.road, step.frame.flows!.through!.road);
  assert.ok(jumped.events.some(e => e.kind === "road.accident" && e.payload.content?.includes(accident.street)));
  delete town.liveSession.accidents;
  const old = prepareSession(validateSociety(town)).input!;
  assert.equal(old.settings.accidents, undefined);
  const visit = createSession(old).step();
  assert.ok(visit.frame.flows!.through);
  assert.equal(visit.frame.flows!.through!.road, undefined);
}, 120_000);
