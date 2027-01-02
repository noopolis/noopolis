import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const words = "I will meet you on the way home.";
const line = (tick: number, place: string, agent = "ada", text = words) => ({ tick, kind: "say", agent, text, place, room: "kitchen" });
const record = () => buildBehaviorTrace({ durationSec: 185, simSecondsPerTick: 1, worldEvents: [
  { ...line(0, "home", "ada", "private thought"), kind: "wake" },
  line(1, "home"), line(59, "shop", "bob"),
  line(60, "home", "ben", "Huh?"), line(60, "home"), { ...line(115, "home"), room: "hall" },
  { ...line(122, "home"), kind: "post" }, { ...line(129, "home"), kind: "phone" },
  line(180, "shop"), line(184, "shop", "bob", "You said you would stay here today?"),
] });

it("attributes repeats to the place and minute of the later spoken line, even across rooms and visits", () => {
  const trace = record(), audit = auditBehavior(trace), timeline = observerTimeline(trace, audit);
  const r = audit.conversation.repeatedPhrases;
  expect(r.locations.summary).toEqual({ placed: 7, unknown: 0, outside: 0, places: 2, peak: 4,
    minutes: 2, single: 1, singleLines: 3, singleOpportunities: 2, singleHits: 2 });
  expect(r.locations.places).toEqual([
    { place: "home", lines: 4, speakers: 2, hits: 2, opportunities: 2 },
    { place: "shop", lines: 3, speakers: 2, hits: 1, opportunities: 2 },
  ]);
  expect(timeline.summary.continuity.locations).toEqual(r.locations.summary);
  expect(timeline.minutes.map(m => m.speechPlaces)).toMatchObject([
    [{ place: "home", lines: 1 }, { place: "shop", lines: 1 }],
    [{ place: "home", lines: 3, speakers: 2, hits: 2, opportunities: 2 }],
    [], [{ place: "shop", lines: 2, speakers: 2, hits: 1, opportunities: 2 }],
  ]);
  expect(JSON.stringify(r.locations)).not.toContain("private thought");
  expect(JSON.stringify(r.locations)).not.toContain(words);
});

it("does not make a single-place claim on a missing place or count a partial minute", () => {
  const trace = record();
  const row = trace.speech.find(s => s.t === 115);
  if (!row) throw Error("missing line");
  row.place = "";
  const r = auditBehavior(trace).conversation.repeatedPhrases.locations;
  expect(r.summary).toMatchObject({ placed: 6, unknown: 1, minutes: 1, single: 0, peak: 3 });
  expect(r.minutes[1]).toContainEqual({ place: null, lines: 1, speakers: 1, hits: 1, opportunities: 1 });
  expect(r.places).toHaveLength(3);
});

it("reports no opportunity when the only full minute has one spoken line", () => {
  const trace = buildBehaviorTrace({ durationSec: 60, simSecondsPerTick: 1, worldEvents: [line(0, "home")] });
  const r = auditBehavior(trace).conversation.repeatedPhrases.locations;
  expect(r.summary).toMatchObject({ places: 1, peak: 1, single: 0, minutes: 0, outside: 0 });
  trace.startSec = 1;
  expect(auditBehavior(trace).conversation.repeatedPhrases.locations.summary).toMatchObject({ outside: 1, peak: 0, placed: 0 });
});
