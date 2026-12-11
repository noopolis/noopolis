// The city tour finds its moments in what the live session reports, never in made-up positions. The fixture is one
// frame of a real Amsterdam session (tick 1400, 08:20: the morning rush; trails trimmed), recorded from
// `createSession(prepareSession(amsterdamSociety()))`. Each moment must name a body that frame carries, doing what
// the caption says.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { findMoments, frameVehicles, type Moment, type MomentKind } from "./city-moments.ts";
import { amsterdamMoments } from "./city-moments-test-support.ts";

interface FixtureAgent { id: string; place?: string; from?: string; to?: string; mode?: string; stage?: string; board?: string }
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

test("a boarding is a vehicle on its way to the stop after its next, so the camera lands before it gets there", () => {
  const board = first("board"), vehicle = frameVehicles(frame).find(v => v.id === board.vehicle);
  assert.ok(vehicle && !vehicle.stop && vehicle.nextStop, "the vehicle is between stops");
  const target = world.stopsAhead(vehicle.service, vehicle.nextStop, 2)[1];
  assert.equal(board.key, "board/" + vehicle.id + "/" + target);
  assert.equal(board.caption, "Yara waits for tram 2 at Nieuwezijds Kolk", "someone the frame shows waiting there comes first");
  assert.equal(board.subject.type, "spot", "the shot opens on her at the stop, where the tram comes in");
  assert.equal(board.subject.name, "Nieuwezijds Kolk");
  const yara = agentOf("yara-bakker");
  assert.equal(yara.stage, "waiting");
  assert.equal(yara.board, target);
  for (const m of moments.filter(item => item.kind === "board")) assert.doesNotMatch(m.caption, /\d+ (people|person)/, "never a crowd count");
});

test("a boarding names whoever the frame shows waiting at the stop the vehicle comes into", () => {
  const tram = frameVehicles(frame).find(v => v.id === "line-tram-17/1");
  assert.ok(tram?.nextStop && !tram.stop);
  const target = world.stopsAhead(tram.service, tram.nextStop, 2)[1];
  const waiting = { ...agentOf("haruto-nakamura"), moving: true, stage: "waiting", service: tram.service, board: target };
  const plain = moments.find(m => m.kind === "board" && m.vehicle === tram.id);
  const named = findMoments({ ...frame, agents: [...frame.agents.filter(a => a.id !== waiting.id), waiting] }, world)
    .find(m => m.kind === "board" && m.vehicle === tram.id);
  assert.equal(plain?.caption, "Tram 17 is coming into Prinsengracht");
  assert.equal(plain.subject.id, tram.id, "with nobody named there the shot rides with the tram");
  assert.equal(named?.caption, "Haruto waits for tram 17 at Prinsengracht");
  assert.ok(named.score > plain.score + 100, "a named person waiting comes before any crowd");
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

test("a vehicle the view does not draw (a live train behind the timetable trains) is never a moment's subject", () => {
  // The IC Direct on its way in to Amsterdam Centraal, as the journey tests move it.
  const inbound = { ...frame, vehicles: frame.vehicles.map(v => v && typeof v === "object" && (v as { id?: unknown }).id === "line-ic-direct/1" ? { ...v, stop: undefined, nextStop: "centraal-station" } : v) };
  const trains = new Set(frameVehicles(inbound).filter(v => v.mode === "train").map(v => v.id));
  assert.ok(findMoments(inbound, world).some(m => m.subject.type === "vehicle" && trains.has(m.subject.id)), "the frame has train moments to drop");
  const unseen = findMoments(inbound, { ...world, drawn: id => !trains.has(id) });
  assert.ok(unseen.length > 0);
  assert.ok(unseen.every(m => !(m.subject.type === "vehicle" && trains.has(m.subject.id))));
});
