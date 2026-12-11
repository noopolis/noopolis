// The thread of a city tour over a small made-up morning: a cafe chat, then one person's trip to work told step by step
// (home, the walk, the wait, the ride, the last stretch, work), never the same kind of chapter twice in a row, and a
// person who stays in past their trip let go for someone else.
import assert from "node:assert/strict";
import { test } from "vitest";
import { castStep, pickCast, stepOf } from "./city-tour-cast.ts";
import { tourPlot } from "./city-tour-plot.ts";
import type { MomentPerson, MomentWorld } from "./city-moments.ts";

const PEOPLE: Record<string, MomentPerson> = {
  ana: { name: "Ana Silva", work: "bakery", home: "home-a", role: "baker" },
  emre: { name: "Emre Kaya", work: "office", home: "home-e" },
  ingrid: { name: "Ingrid Visser", work: "library", home: "home-i", role: "archivist",
    trips: [{ departure: "08:00", from: "home-i", to: "library", mode: "tram", minutes: 25 }] },
  bas: { name: "Bas de Vries", work: "library", home: "home-b",
    trips: [{ departure: "08:10", from: "home-b", to: "library", mode: "walk", minutes: 10 }] },
};
const PLACES: Record<string, { name: string; use: string }> = {
  bakery: { name: "Bakkerij", use: "bakery" }, library: { name: "Plantage Library", use: "library" },
  "hub-dam": { name: "Dam", use: "transit" }, "home-i": { name: "Visser household", use: "home" },
  "home-b": { name: "De Vries household", use: "home" },
};
const world: MomentWorld = {
  person: id => PEOPLE[id], place: id => PLACES[id], line: () => ({ label: "tram 14", mode: "tram" }), stop: (_s, stop) => stop === "dam" ? "Dam" : stop,
  edge: () => false, stopsAhead: () => [], transferAhead: () => undefined, stopAt: () => [4, 2], hubAt: () => [3, 3],
  tie: (a, b) => a === "ana" && b === "emre" ? "partner" : undefined,
};
type Agent = Record<string, unknown>;
const at = (id: string, place: string): Agent => ({ id, place });
const going = (id: string, from: string, to: string, extra: Agent = {}): Agent => ({ id, from, to, progress: .5, at: [0, 0, 0, 0], ...extra });
const frame = (clock: string, ...agents: Agent[]): unknown => {
  const [h = 0, m = 0] = clock.split(":").map(Number);
  return { localMinute: h * 60 + m, agents };
};
const cafe = [at("ana", "bakery"), at("emre", "bakery")];
const ride = { stage: "riding", service: "tram-14", board: "dam", alight: "plantage", vehicleId: "tram-14/3" };
const MORNING = [
  frame("07:57", ...cafe, at("ingrid", "home-i"), at("bas", "home-b")),
  frame("07:58", ...cafe, at("ingrid", "home-i"), at("bas", "home-b")),
  frame("08:02", ...cafe, going("ingrid", "home-i", "hub-dam"), at("bas", "home-b")),
  frame("08:06", ...cafe, going("ingrid", "hub-dam", "library", { stage: "waiting", service: "tram-14", board: "dam", alight: "plantage" }), at("bas", "home-b")),
  frame("08:10", ...cafe, going("ingrid", "hub-dam", "library", ride), at("bas", "home-b")),
  frame("08:20", ...cafe, going("ingrid", "hub-dam", "library", { ...ride, stage: "egress" }), at("bas", "home-b")),
  frame("08:26", ...cafe, at("ingrid", "library"), at("bas", "home-b")),
];

test("the cast starts with someone talking in a cafe, then those with a trip ahead", () => {
  const cast = pickCast(Object.keys(PEOPLE), MORNING[0], world);
  assert.equal(cast[0], "ana", "the cafe with company comes first");
  assert.ok(cast.includes("ingrid"), "a long trip across town by tram counts");
});

test("a step of the day is read from the frame: at home before a trip, waiting, riding, the last stretch, at work", () => {
  const step = (f: unknown, seen = {}) => castStep("ingrid", f, world, seen)?.kind;
  assert.equal(step(MORNING[1]), "home");
  assert.equal(step(MORNING[2]), "walk");
  assert.equal(step(MORNING[3]), "wait");
  assert.equal(castStep("ingrid", MORNING[3], world)?.subject.id, "stop/tram-14/dam", "the wait is shown at the stop of the line");
  assert.equal(castStep("ingrid", MORNING[4], world)?.subject.type, "vehicle", "the ride is shown on the tram");
  assert.equal(step(MORNING[5]), "arrive");
  assert.equal(step(MORNING[6]), undefined, "at work is a step only once seen on the way there");
  assert.equal(step(MORNING[6], { arrived: true }), "work");
  assert.equal(stepOf({ id: "ingrid", moving: false, place: "hub-dam" }, PEOPLE["ingrid"]!, [], world, 490, { rode: true }), "arrive",
    "standing at a stop after a ride is the start of the last stretch");
  PLACES["hub-kolk"] = { name: "Kolk", use: "transit" };
  assert.equal(stepOf({ id: "ingrid", moving: true, from: "hub-dam", to: "hub-kolk" }, PEOPLE["ingrid"]!, [], world, 490), "walk",
    "a walk from one stop to another is a change on foot, not the last stretch");
});

test("the plot follows one person's trip to work in linked chapters, never one kind twice in a row", () => {
  const plot = tourPlot(Object.keys(PEOPLE), world), told: { kind: string; who: string | undefined }[] = [];
  for (const f of MORNING) {
    for (let i = 0; i < 2; i++) {
      const moment = plot.next(f);
      if (!moment) break;
      plot.take(moment);
      told.push({ kind: moment.kind, who: moment.who });
    }
  }
  const kinds = told.map(t => t.kind);
  assert.equal(kinds[0], "chat", "it opens in the cafe");
  const trip = told.filter(t => t.who === "ingrid").map(t => t.kind);
  assert.deepEqual(trip, ["home", "walk", "wait", "ride", "arrive", "work"]);
  for (let i = 1; i < kinds.length; i++) assert.notEqual(kinds[i], kinds[i - 1], "no two chapters of one kind in a row: " + kinds.join(", "));
});

test("someone who stays in long past their trip leaves the cast for someone else", () => {
  const plot = tourPlot(["ingrid", "bas"], world);
  plot.next(frame("07:58", at("ingrid", "home-i"), at("bas", "home-b")));
  assert.ok(plot.cast.includes("ingrid"));
  plot.next(frame("08:20", at("ingrid", "home-i"), at("bas", "home-b")));
  assert.ok(!plot.cast.includes("ingrid"), "twenty minutes late and still at home");
});

test("the clock may run fast only while no one followed is on the way or about to leave", () => {
  const plot = tourPlot(["ingrid"], world);
  assert.equal(plot.idle(frame("07:30", at("ingrid", "home-i"))), true);
  assert.equal(plot.idle(frame("07:57", at("ingrid", "home-i"))), false, "the trip leaves in three minutes");
  assert.equal(plot.idle(MORNING[2]), false, "on the way");
});
