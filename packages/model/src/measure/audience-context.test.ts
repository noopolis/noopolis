import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, normalSpeechHearing } from "./index.ts";

const at = (tick: number, agent: string, kind: string, props: Record<string, unknown> = {}) =>
  ({ tick, agent, kind, place: "shop", spot: "aisle one", ...props });
const hello = at(1, "a", "say", { line: "1", to: "b", text: "Morning!" });
const heard = at(1, "b", "heard", { line: "1", as: "Anita", band: "clear" });
const move = at(1, "a", "spot", { spot: "aisle two" });
const wake = at(4, "b", "wake", { heardLines: ["1"], text: "Anita said: “Morning!”" });
const reply = at(4, "b", "say", { line: "2", to: "a", text: "Hi." });
const faint = at(4, "a", "heard", { line: "2", band: "gist" });
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 25 });
const inspect = (...events: Record<string, unknown>[]) => auditBehavior(trace(...events)).conversation;
const context = (...events: Record<string, unknown>[]) => inspect(...events).noWords.at(-1);

it("keeps a failed word check when the addressee has just moved after greeting this speaker", () => {
  const sample = trace(hello, heard, move, wake, reply, faint);
  const conversation = auditBehavior(sample).conversation;
  expect(conversation.normalHearing).toMatchObject({ voiceOnly: 1, clear: 1, unheard: 0 });
  expect(sample.speech[1]?.isSolo).toBe(true);
  expect(conversation.noWords).toMatchObject([{ line: "2", faint: 1, previous: { line: "1" }, heard: "gist",
    moves: [{ agent: "a", spot: "aisle two" }], during: [], earlier: 1 }]);
  expect(context(hello, heard, wake, reply, { ...move, tick: 4 }, faint)).toMatchObject({ moves: [], during: [{ agent: "a" }] });
});

it("never invents a reply link from chronological adjacency or a missing or wrong prompt", () => {
  for (const scenario of [
    [hello, heard, reply, faint], [hello, heard, { ...wake, text: "No speech." }, reply, faint],
    [hello, heard, wake, { ...reply, tick: 15 }, { ...faint, tick: 15 }],
    [{ ...hello, to: "someone" }, heard, wake, reply, faint], [hello, heard, wake, { ...reply, place: "road" }, faint],
  ]) expect(context(...scenario)?.previous).toBeNull();
});

it("separates a recent encounter with the addressed person from a bystander or unknown hearing", () => {
  const passing = at(2, "a", "encounter", { with: "b", where: "street" });
  expect(context(passing, reply)).toMatchObject({ band: "unheard", heard: null, encounter: { t: 2, where: "street" } });
  expect(context({ ...passing, with: "c" }, reply, faint)?.encounter).toBeNull();
  expect(context(passing, { ...reply, tick: 9 })?.encounter).toBeNull();
  const pending = { ...faint, kind: "listening" };
  const unknown = { ...faint, band: "partial" };
  expect(inspect(reply, unknown).noWords).toEqual([]);
  expect(inspect(reply, pending).noWords).toEqual([]);
  expect(trace(reply, unknown).speech.map(normalSpeechHearing)).toEqual(["unknown"]);
  expect(trace(reply, pending).speech.map(normalSpeechHearing)).toEqual(["unfinished"]);
  expect(trace(reply, faint, { ...heard, tick: 4, agent: "other", line: "2" }).speech.map(normalSpeechHearing)).toEqual(["clear"]);
});

it("separates the speaker's current warning from actual word access, including a reply during a wait", () => {
  const none = "Now at shop / desk. No one awake in sight within speaking range. Distant contacts need a message.";
  const near = "Now at shop / aisle. Awake and in sight within speaking range: Anita.";
  const event = { ...wake, text: none };
  const cases = [
    [event, reply],
    [event, reply, faint],
    [event, reply, { ...faint, band: "clear" }],
    [{ ...wake, text: near, sightIds: [] }, reply, faint],
    [{ ...wake, text: near + "\nEarlier you chose to wait until 07:30.", waitClock: "07:30" }, reply],
  ];
  expect(cases.map(row => context(...row)?.notice)).toEqual(["none", "none", undefined, "nearby", "nearby"]);
  expect(inspect(event, reply, { ...faint, band: "clear" }).speakerRange.none.clear).toBe(1);
  expect(inspect(event, reply, { ...faint, kind: "listening" }).speakerRange.none.unknown).toBe(0);
  expect(context(event, reply, faint)?.context).toContain("prompt showed nobody in range");
  for (const cue of [{ ...event, tick: 3 }, { ...event, agent: "c" }, { ...event, text: "Someone said “" + none + "”" },
    { ...event, text: none + "\nOther news" }, { ...event, text: "At home.", sightIds: [] }])
    expect(context(cue, reply)?.notice).toBe("unknown");
  expect(context(reply, event)?.notice).toBe("unknown");
});
