// The city tour finds its moments in what the live session reports, never in made-up positions. The fixture is one
// frame of a real Amsterdam session (tick 1400, 08:20: the morning rush; trails trimmed), recorded from
// `createSession(prepareSession(amsterdamSociety()))`. Each moment must name a body that frame carries, doing what
// the caption says.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { findMoments, frameVehicles, type Moment, type MomentKind } from "./city-moments.ts";
import { amsterdamMoments } from "./city-moments-test-support.ts";

interface FixtureAgent { id: string; place?: string; from?: string; to?: string; mode?: string; stage?: string }
const frame: { tick: number; agents: FixtureAgent[]; vehicles: unknown[] } =
  JSON.parse(readFileSync(new URL("./city-moments.fixture.json", import.meta.url), "utf8"));
const { project, world } = await amsterdamMoments();
const moments = findMoments(frame, world);
const first = (kind: MomentKind): Moment => {
  const moment = moments.find(m => m.kind === kind);
  assert.ok(moment, "a " + kind + " moment in " + JSON.stringify(moments.map(m => m.kind)));
  return moment;
};
const agentOf = (id: string): FixtureAgent => {
  const agent = frame.agents.find(a => a.id === id);
  assert.ok(agent, "the frame carries " + id);
  return agent;
};

test("a boarding is a vehicle the frame has stopped at a stop, with the riders it counts getting off and on", () => {
  const board = first("board"), vehicle = frameVehicles(frame).find(v => v.id === board.subject.id);
  assert.ok(vehicle?.stop, "the vehicle stands at a stop");
  assert.equal(board.subject.type, "vehicle");
  assert.equal(vehicle.mode, "train", "a train stop beats a tram stop");
  assert.ok(vehicle.alighting >= 50);
  assert.equal(board.caption, "A crowd gets off the IC Schiphol train at Amsterdam Centraal", "a crowd is said in words, never counted");
  // Every boarding names a stopped vehicle with at least two riders moving.
  for (const m of moments.filter(item => item.kind === "board")) {
    const v = frameVehicles(frame).find(item => item.id === m.subject.id);
    assert.ok(v?.stop && v.boarding + v.alighting >= 2, m.key);
  }
});

test("a boarding names someone the frame shows waiting for that vehicle at its stop", () => {
  const train = frameVehicles(frame).find(v => v.id === "line-ic-schiphol/1");
  assert.ok(train?.stop);
  const waiting = { ...agentOf("haruto-nakamura"), moving: true, stage: "waiting", service: train.service, board: train.stop };
  const named = findMoments({ ...frame, agents: [...frame.agents.filter(a => a.id !== waiting.id), waiting] }, world)
    .find(m => m.kind === "board" && m.subject.id === train.id);
  assert.equal(named?.caption, "Haruto gets on the IC Schiphol train at Amsterdam Centraal");
  assert.equal(findMoments(frame, world).filter(m => m.kind === "board")[0]?.subject.id, train.id);
});

test("a chat is two named people staying at the same cafe", () => {
  const chat = first("chat"), agent = agentOf(chat.subject.id);
  const cafe = project.teams.find(team => team.id === agent.place);
  assert.equal(cafe?.buildingUse, "cafe");
  const there = frame.agents.filter(a => a.place === cafe.id && project.people.some(p => p.id === a.id));
  assert.ok(there.length >= 2, "two people are at " + cafe.name);
  assert.equal(chat.caption, "Ana and Emre are together at Reestraat Bakery & Café");
});

test("talk heard from people at the cafe turns being together into talking", () => {
  const ana = project.people.find(p => p.name.startsWith("Ana "));
  assert.ok(ana);
  const chat = findMoments(frame, world, new Set([ana.id])).find(m => m.kind === "chat");
  assert.ok(chat?.caption.startsWith("Ana and Emre talk at"), chat?.caption);
});

test("a commute is a named person on their way to the place they work", () => {
  const commute = first("commute"), agent = agentOf(commute.subject.id);
  const person = project.people.find(p => p.id === agent.id), workplace = project.teams.find(t => t.id === agent.to);
  assert.ok(person && workplace && person.teamIds.includes(workplace.id) && workplace.groupType !== "Household", "heading to a group they work in");
  assert.notEqual(agent.from, agent.to);
  assert.equal(commute.caption, "Haruto heads to work at Herengracht Guild Bank");
});

test("a ride is a named person waiting for or riding a tram, named by its line and stops", () => {
  const ride = first("ride"), agent = agentOf(ride.subject.id);
  assert.ok(agent.mode === "tram" && (agent.stage === "waiting" || agent.stage === "riding"), JSON.stringify(agent));
  assert.match(ride.caption, /^\w+ (waits for|rides) tram \d+ (at|to) [A-Z]/);
});

test("a frame where nothing moves and nobody shares a cafe shows no moment", () => {
  const still = { ...frame, agents: frame.agents.map(a => ({ id: a.id, place: a.place ?? a.from ?? "home" })).filter(a => a.place !== "reestraat-bakery"),
    vehicles: frame.vehicles.map(v => ({ ...(v as object), boarding: 0, alighting: 0, passengers: [] })) };
  assert.deepEqual(findMoments(still, world), []);
});
