// A journey chapter follows riders the frames list, not a script: the train its moment names, the stop where some of
// them get off, then whichever of those the next frames show aboard a tram, until they leave it. Built on the real
// Amsterdam frame of city-moments.fixture.json, moved on by hand one stop at a time.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { findMoments } from "./city-moments.ts";
import { amsterdamMoments } from "./city-moments-test-support.ts";
import { storyChapter } from "./city-story-chapter.ts";

type Vehicle = { id: string; stop?: string | undefined; nextStop?: string | undefined; passengers?: unknown; alighting?: number; boarding?: number; at?: number[] };
const fixture: { agents: unknown[]; vehicles: Vehicle[] } =
  JSON.parse(readFileSync(new URL("./city-moments.fixture.json", import.meta.url), "utf8"));
const { world } = await amsterdamMoments();
const train = fixture.vehicles.find(v => v.id === "line-ic-direct/1"), tram = fixture.vehicles.find(v => v.id === "line-tram-2/3");
assert.ok(train && tram && Array.isArray(train.passengers));
// Where Amsterdam Centraal's IC platform and its tram 2 stop are on the ground plan, as a live frame places them.
const platform = [235, 0.5, -282], tramStop = [181, 0.3, -242];
const riders = train.passengers.filter((id): id is string => typeof id === "string");
const frame = (trainState: Partial<Vehicle>, tramState: Partial<Vehicle>) => ({ ...fixture, vehicles: fixture.vehicles.map(v =>
  v.id === train.id ? { ...v, alighting: 0, boarding: 0, ...trainState } : v.id === tram.id ? { ...v, ...tramState } : v) });

test("a journey follows a train into town, holds where riders get off, and follows one of them onto a tram", () => {
  const moment = findMoments(frame({ stop: undefined, nextStop: "centraal-station" }, {}), world).find(m => m.kind === "journey" && m.subject.id === train.id);
  assert.ok(moment, "a train full of riders heading to a stop with trams is a journey");
  assert.equal(moment.caption, riders.length + " people ride the IC Direct train toward Amsterdam Centraal");
  const chapter = storyChapter(moment, world, 0);
  let view = chapter.step(frame({ stop: undefined, nextStop: "centraal-station" }, {}), 100);
  assert.equal(view.subject?.id, train.id);
  view = chapter.step(frame({ stop: "centraal-station", at: platform, passengers: riders.slice(50) }, {}), 2000);
  assert.equal(view.caption, "50 people get off at Amsterdam Centraal");
  view = chapter.step(frame({ stop: undefined, nextStop: "ic-direct-edge-east", passengers: riders.slice(50) }, {}), 3000);
  assert.equal(view.subject, null, "the camera stays at the stop the train left");
  const changer = riders[7]!;
  view = chapter.step(frame({ stop: undefined, passengers: [] }, { stop: "centraal-station", at: tramStop, passengers: [changer] }), 5000);
  assert.equal(view.subject?.id, tram.id);
  assert.equal(view.caption, "One of them changes to tram 2 at Centraal Station");
  view = chapter.step(frame({ passengers: [] }, { stop: undefined, nextStop: "dam", passengers: [changer] }), 10000);
  assert.equal(view.caption, "They ride tram 2 toward Dam");
  view = chapter.step(frame({ passengers: [] }, { stop: "dam", passengers: [] }), 14000);
  assert.equal(view.caption, "They get off at Dam");
  assert.equal(view.done, false, "the moment lingers");
  assert.equal(chapter.step(frame({ passengers: [] }, { stop: "dam", passengers: [] }), 18000).done, true);
});

test("a rider id that turns up on a vehicle across town is someone else, not a change", () => {
  const moment = findMoments(frame({ stop: undefined, nextStop: "centraal-station" }, {}), world).find(m => m.kind === "journey" && m.subject.id === train.id);
  assert.ok(moment);
  const chapter = storyChapter(moment, world, 0);
  chapter.step(frame({ stop: undefined, nextStop: "centraal-station" }, {}), 100);
  chapter.step(frame({ stop: "centraal-station", at: platform, passengers: riders.slice(50) }, {}), 2000);
  const view = chapter.step(frame({ stop: undefined, passengers: [] }, { stop: "leidseplein", at: [-334, 0.3, 458], passengers: [riders[7]!] }), 5000);
  assert.equal(view.caption, "50 people get off at Amsterdam Centraal");
  assert.notEqual(view.subject?.id, tram.id);
});
