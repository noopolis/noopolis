// A journey chapter follows riders the frames list, not a script: the train its moment names, the stop where some of
// them get off, then whichever of those the next frames show aboard a tram, until they leave it. Built on the real
// Amsterdam frame of city-moments.fixture.json, moved on by hand one stop at a time.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { findMoments } from "./city-moments.ts";
import { amsterdamMoments } from "./city-moments-test-support.ts";
import { storyChapter } from "./city-story-chapter.ts";

type Vehicle = { id: string; stop?: string | undefined; nextStop?: string | undefined; progress?: number; passengers?: unknown; alighting?: number; boarding?: number; at?: number[] };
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
  assert.equal(moment.caption, "A crowd rides the IC Direct train toward Amsterdam Centraal");
  const chapter = storyChapter(moment, world, 0);
  let view = chapter.step(frame({ stop: undefined, nextStop: "centraal-station" }, {}), 100);
  assert.equal(view.subject?.id, train.id);
  view = chapter.step(frame({ stop: "centraal-station", at: platform, passengers: riders.slice(50) }, {}), 2000);
  assert.equal(view.caption, "A crowd gets off at Amsterdam Centraal");
  view = chapter.step(frame({ stop: undefined, nextStop: "ic-direct-edge-east", passengers: riders.slice(50) }, { stop: "centraal-station", at: tramStop }), 3000);
  assert.equal(view.subject?.id, tram.id, "a train bound off the map hands the camera to the tram standing by the platform");
  assert.equal(view.caption, "Tram 2 waits at Centraal Station", "the caption tells what the frame shows");
  const changer = riders[7]!;
  const gone = storyChapter(moment, world, 0);
  gone.step(frame({ stop: undefined, nextStop: "centraal-station" }, {}), 100);
  gone.step(frame({ stop: "centraal-station", at: platform, passengers: riders.slice(50) }, {}), 2000);
  gone.step(frame({ stop: undefined, nextStop: "ic-direct-edge-east", passengers: riders.slice(50) }, { stop: "centraal-station", at: tramStop }), 3000);
  view = gone.step(frame({ stop: undefined, passengers: [] }, { stop: undefined, nextStop: "nieuwezijds-kolk", at: tramStop }), 4000);
  assert.equal(view.caption, "Tram 2 pulls away from Centraal Station");
  assert.equal(gone.step(frame({ passengers: [] }, { stop: undefined, nextStop: "nieuwezijds-kolk" }), 5600).done, true, "a tram that leaves without them is not chased");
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

test("a train that leaves town with its riders still aboard is seen off from the platform, not followed onto empty track", () => {
  const moment = findMoments(frame({ stop: undefined, nextStop: "centraal-station" }, {}), world).find(m => m.kind === "journey" && m.subject.id === train.id);
  assert.ok(moment);
  const chapter = storyChapter(moment, world, 0);
  chapter.step(frame({ stop: undefined, nextStop: "centraal-station" }, {}), 100);
  chapter.step(frame({ stop: "centraal-station", at: platform }, {}), 2000);
  let view = chapter.step(frame({ stop: undefined, nextStop: "ic-direct-edge-east" }, {}), 3000);
  assert.equal(view.caption, "The IC Direct train takes them out of town");
  assert.equal(view.subject?.id, "stop/line-ic-direct/centraal-station", "seen off from the platform it stood at");
  assert.equal(view.done, false, "seen off for a moment");
  view = chapter.step(frame({ stop: undefined, nextStop: "ic-direct-edge-east" }, {}), 4600);
  assert.equal(view.done, true, "over at once, well before the shortest moment would be");
});

test("riders set down where no tram stands near end the moment as their train leaves, not on an empty platform", () => {
  const moment = findMoments(frame({ stop: undefined, nextStop: "centraal-station" }, {}), world).find(m => m.kind === "journey" && m.subject.id === train.id);
  assert.ok(moment);
  const far = (state: Partial<Vehicle>) => ({ ...fixture, vehicles: frame(state, {}).vehicles.map(v => v.id === train.id ? v : { ...v, at: [5000, 0.3, 5000] }) });
  const chapter = storyChapter(moment, world, 0);
  chapter.step(far({ stop: undefined, nextStop: "centraal-station" }), 100);
  assert.equal(chapter.step(far({ stop: "centraal-station", at: platform, passengers: riders.slice(50) }), 2000).done, false);
  assert.equal(chapter.step(far({ stop: undefined, nextStop: "ic-direct-edge-east", passengers: riders.slice(50) }), 3000).done, true);
});

test("a vehicle the view stops drawing ends its moment at once instead of leaving the camera on an empty platform", () => {
  const moment = findMoments(frame({ stop: undefined, nextStop: "centraal-station" }, {}), world).find(m => m.kind === "journey" && m.subject.id === train.id);
  assert.ok(moment);
  const chapter = storyChapter(moment, { ...world, drawn: id => id !== train.id }, 0);
  assert.equal(chapter.step(frame({ stop: "centraal-station", at: platform }, {}), 2000).done, true);
});

test("a rider id that turns up on a vehicle across town is someone else, not a change", () => {
  const moment = findMoments(frame({ stop: undefined, nextStop: "centraal-station" }, {}), world).find(m => m.kind === "journey" && m.subject.id === train.id);
  assert.ok(moment);
  const chapter = storyChapter(moment, world, 0);
  chapter.step(frame({ stop: undefined, nextStop: "centraal-station" }, {}), 100);
  chapter.step(frame({ stop: "centraal-station", at: platform, passengers: riders.slice(50) }, {}), 2000);
  const view = chapter.step(frame({ stop: undefined, passengers: [] }, { stop: "leidseplein", at: [-334, 0.3, 458], passengers: [riders[7]!] }), 5000);
  assert.doesNotMatch(view.caption, /changes/);
  assert.equal(view.subject?.id, "stop/line-ic-direct/centraal-station", "the camera stays on the platform they got off at");
});

test("a boarding follows its tram past a stop to the one it names, holds on that stop while it swaps riders, then rides off with whoever got on", () => {
  const moment = findMoments(fixture, world).find(m => m.kind === "board" && m.caption.startsWith("Yara"));
  assert.ok(moment, "Yara waits for tram 2");
  const ride = fixture.vehicles.find(v => v.id === moment.vehicle);
  assert.ok(ride && Array.isArray(ride.passengers) && ride.nextStop);
  const aboard = ride.passengers.filter((id): id is string => typeof id === "string");
  const at = (state: Partial<Vehicle>) => ({ ...fixture, vehicles: fixture.vehicles.map(v => v.id === ride.id ? { ...v, ...state } : v) });
  const chapter = storyChapter(moment, world, 0);
  chapter.step(at({}), 100);
  let view = chapter.step(at({ stop: ride.nextStop, passengers: [...aboard, "first-stop-rider"] }), 1000);
  assert.equal(view.caption, "Yara waits for tram 2 at Nieuwezijds Kolk", "the stop before passes without a word");
  chapter.step(at({ stop: undefined, nextStop: "nieuwezijds-kolk", passengers: [...aboard, "first-stop-rider"] }), 1500);
  chapter.step(at({ stop: "nieuwezijds-kolk", passengers: [...aboard, "first-stop-rider"] }), 2000);
  view = chapter.step(at({ stop: "nieuwezijds-kolk", passengers: [...aboard, "first-stop-rider", "yara-bakker"] }), 2500);
  assert.equal(view.caption, "Yara gets on tram 2 at Nieuwezijds Kolk", "the person the frame names, not a count");
  assert.equal(view.subject?.type, "spot", "at its stop the camera holds on the stop");
  assert.equal(view.subject?.name, "Nieuwezijds Kolk");
  assert.ok(view.subject.at && view.subject.at.every(Number.isFinite), "the stop has a place on the ground");
  view = chapter.step(at({ stop: undefined, nextStop: "dam", passengers: [...aboard, "first-stop-rider", "yara-bakker"] }), 3000);
  assert.equal(view.caption, "Yara gets on tram 2 at Nieuwezijds Kolk", "the named moment stays on as it leaves");
  assert.equal(view.subject?.id, ride?.id, "she rides off in it, and the camera goes along");
  assert.equal(chapter.step(at({ stop: undefined, nextStop: "dam" }), 11000).done, true);
});

test("a boarding whose swap the frames only show as the tram leaves tells the swap, and with none says it pulls away", () => {
  const moment = findMoments(fixture, world).find(m => m.kind === "board" && m.subject.id === "line-tram-17/1");
  assert.ok(moment);
  const ride = fixture.vehicles.find(v => v.id === moment.subject.id);
  assert.ok(ride && Array.isArray(ride.passengers));
  const aboard = ride.passengers.filter((id): id is string => typeof id === "string");
  const at = (state: Partial<Vehicle>) => ({ ...fixture, vehicles: fixture.vehicles.map(v => v.id === ride.id ? { ...v, ...state } : v) });
  const swap = storyChapter(moment, world, 0), quiet = storyChapter(moment, world, 0);
  for (const chapter of [swap, quiet]) {
    chapter.step(at({ stop: undefined, nextStop: "prinsengracht" }), 100);
    chapter.step(at({ stop: "prinsengracht" }), 500);
  }
  const fresh = Array.from({ length: 20 }, (_, i) => "boarded-" + i);
  assert.equal(swap.step(at({ stop: undefined, nextStop: "leidseplein", passengers: [...aboard, ...fresh] }), 900).caption,
    "Dozens of people get on tram 17 at Prinsengracht");
  const leaving = quiet.step(at({ stop: undefined, nextStop: "leidseplein" }), 900);
  assert.equal(leaving.caption, "Tram 17 pulls away from Prinsengracht");
  assert.equal(leaving.subject?.id, ride.id, "with nobody to show at the stop, the camera rides off with the tram the caption names");
  assert.equal(swap.step(at({ stop: "prinsengracht", passengers: [] }), 4000).caption, "Dozens of people get on tram 17 at Prinsengracht",
    "coming back to the stop later is another moment");
});

test("a train boarding starts early on its run into Centraal and sees the train off briefly from the platform", () => {
  const early = frame({ stop: undefined, nextStop: "centraal-station", progress: 0.1 }, {});
  const late = frame({ stop: undefined, nextStop: "centraal-station", progress: 0.8 }, {});
  const outbound = frame({ stop: undefined, nextStop: "ic-direct-edge-east", progress: 0.1 }, {});
  const board = (f: unknown) => findMoments(f, world).find(m => m.kind === "board" && m.subject.id === train.id);
  const moment = board(early);
  assert.equal(moment?.caption, "The IC Direct train is coming into Amsterdam Centraal");
  assert.equal(board(late), undefined, "too late for the camera to land first");
  assert.equal(board(outbound), undefined, "never toward the edge of the map");
  const chapter = storyChapter(moment, world, 0);
  chapter.step(early, 100);
  chapter.step(frame({ stop: "centraal-station", at: platform, passengers: riders }, {}), 1000);
  let view = chapter.step(frame({ stop: "centraal-station", at: platform, passengers: riders.slice(60) }, {}), 2000);
  assert.equal(view.caption, "A crowd gets off the IC Direct train at Amsterdam Centraal");
  view = chapter.step(frame({ stop: undefined, nextStop: "ic-direct-edge-east", passengers: riders.slice(60) }, {}), 3000);
  assert.equal(view.subject?.id, "stop/line-ic-direct/centraal-station", "the camera sees the train off from the platform");
  assert.equal(chapter.step(frame({ stop: undefined, nextStop: "ic-direct-edge-east" }, {}), 10000).done, true);
  assert.equal(storyChapter(moment, world, 0).step(early, 4600).done, false);
});

test("a boarding whose tram goes by its stop without a frame standing there ends at once, with no stop to show", () => {
  const moment = findMoments(fixture, world).find(m => m.kind === "board" && m.subject.id === "line-tram-17/1");
  assert.ok(moment);
  const at = (state: Partial<Vehicle>) => ({ ...fixture, vehicles: fixture.vehicles.map(v => v.id === moment.subject.id ? { ...v, ...state } : v) });
  const chapter = storyChapter(moment, world, 0);
  assert.equal(chapter.step(at({ stop: undefined, nextStop: "prinsengracht" }), 100).done, false);
  const view = chapter.step(at({ stop: undefined, nextStop: "leidseplein" }), 600);
  assert.equal(view.done, true, "the stop it was bound for is behind it");
  assert.equal(view.subject?.type, "vehicle", "the camera never held on a stop the tram did not stand at");
});

test("riders gone from their tram between frames are shown getting off at the stop it last stood at, not on the moving tram", () => {
  const moment = findMoments(frame({ stop: undefined, nextStop: "centraal-station" }, {}), world).find(m => m.kind === "journey" && m.subject.id === train.id);
  assert.ok(moment);
  const changer = riders[7]!, chapter = storyChapter(moment, world, 0);
  chapter.step(frame({ stop: undefined, nextStop: "centraal-station" }, {}), 100);
  chapter.step(frame({ stop: "centraal-station", at: platform, passengers: riders.slice(50) }, {}), 2000);
  chapter.step(frame({ stop: undefined, passengers: [] }, { stop: "centraal-station", at: tramStop, passengers: [changer] }), 5000);
  chapter.step(frame({ passengers: [] }, { stop: "dam", at: [120, 0.3, -150], passengers: [changer] }), 9000);
  const view = chapter.step(frame({ passengers: [] }, { stop: undefined, nextStop: "rokin", at: [100, 0.3, -100], passengers: [] }), 12000);
  assert.equal(view.caption, "They get off at Dam");
  assert.equal(view.subject?.id, "stop/line-tram-2/dam");
  const dam = world.stopAt?.("line-tram-2", "dam");
  assert.ok(dam);
  assert.deepEqual(view.subject.at, [(dam[0] + 120) / 2, (dam[1] - 150) / 2], "held between the Dam stop and where the tram stood there");
});

test("the camera leaves a vehicle for the stop it pulls in to before it stops, so the shot has landed when it gets there", () => {
  const moment = findMoments(fixture, world).find(m => m.kind === "board" && m.vehicle === "line-tram-17/1");
  assert.ok(moment);
  const at = (state: Partial<Vehicle>) => ({ ...fixture, vehicles: fixture.vehicles.map(v => v.id === moment.vehicle ? { ...v, ...state } : v) });
  const board = storyChapter(moment, world, 0);
  assert.equal(board.step(at({ stop: undefined, nextStop: "prinsengracht", progress: 0.3 }), 100).subject?.type, "vehicle", "early on its run it rides along");
  const pulling = board.step(at({ stop: undefined, nextStop: "prinsengracht", progress: 0.7 }), 600).subject;
  assert.equal(pulling?.id, "stop/line-tram-17/prinsengracht");
  assert.deepEqual(pulling.at, world.stopAt?.("line-tram-17", "prinsengracht"), "on the stop itself, before the tram stands there");
  const train = fixture.vehicles.find(v => v.id === "line-ic-direct/1");
  const journey = findMoments(frame({ stop: undefined, nextStop: "centraal-station" }, {}), world).find(m => m.kind === "journey" && m.subject.id === train?.id);
  assert.equal(journey?.stop, "centraal-station", "a journey knows the stop where its riders can change");
  const ride = storyChapter(journey, world, 0);
  assert.equal(ride.step(frame({ stop: undefined, nextStop: "centraal-station", progress: 0.8 }, {}), 100).subject?.id, "stop/line-ic-direct/centraal-station");
  const through = storyChapter(journey, world, 0);
  through.step(frame({ stop: "centraal-station", at: platform }, {}), 100);
  assert.equal(through.step(frame({ stop: undefined, nextStop: "ic-direct-edge-east" }, {}), 2000).caption, "The IC Direct train takes them out of town");
});
