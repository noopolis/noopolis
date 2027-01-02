import { expect, test } from "vitest";
import { buildBehaviorTrace } from "@noopolis/model";
import { blindFiles, individualFiles, clusteredTranscript, layeredReview, followPeople, handoffProbe, spokenTranscript, withoutSpeakers } from "./blind-review.ts";

test("only the words spoken aloud and comparable metadata survive a dialogue review", () => {
  const trace = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 60, worldEvents: [
    { tick: 0, minute: 440, kind: "arrive", agent: "a", place: "home" },
    { tick: 2, kind: "say", line: "identifier", agent: "a", place: "home", to: "b", text: "Tea?\nWith milk?", estimatedSpeechSec: 7 },
    { tick: 2, kind: "heard", agent: "b", line: "identifier", text: "hidden", band: "clear" },
    { tick: 4, kind: "phone", agent: "a", to: "b", text: "secret message" },
    { tick: 5, kind: "post", agent: "a", text: "private network" },
    { tick: 8, kind: "wake", agent: "b", text: "secret prompt" },
    { tick: 10, kind: "say", agent: "b", place: "home", text: "Yes." },
  ] });
  const display = spokenTranscript(trace);
  expect(display).toContain("a to b  “Tea? With milk?”");
  expect(display).toContain("b  “Yes.”");
  expect(display.split("\n")).toHaveLength(4);
  expect(display).not.toMatch(/identifier|secret|hidden|private|clear|arrive/u);
  const quiet = spokenTranscript({ ...trace, speech: trace.speech.filter(s => s.kind !== "say") });
  expect(quiet).toContain("No speech starts recorded in this window.");
  expect(quiet).not.toMatch(/secret|private/u);
});

test("the second review sees exactly the first pair with names reversed", () => {
  const a = { source: "/baseline", text: "One" }, b = { source: "/trial", text: "Two" };
  for (const [first, second] of [[a, b], [b, a]] as const) {
    const ordered = [first, second];
    expect(blindFiles(ordered, true)).toEqual([
      { ...first, name: "first/A.txt" }, { ...second, name: "first/B.txt" },
      { ...second, name: "second/A.txt" }, { ...first, name: "second/B.txt" },
    ]);
    expect(blindFiles(ordered, false)).toEqual([{ ...first, name: "A.txt" }, { ...second, name: "B.txt" }]);
    expect(ordered[0]).toBe(first);
  }
  expect(() => blindFiles([a, b, a], true)).toThrow("exactly two");
});

test("a timing probe keeps endpoints, counts, order, content and the clock grid, including across midnight", () => {
  const trace = buildBehaviorTrace({ simSecondsPerTick: 2, durationSec: 120, worldEvents: [
    { tick: 0, kind: "arrive", minute: 1439, agent: "a", place: "h" },
    ...[1, 7, 9, 9, 30, 34, 39].map((tick, i) => ({
      tick, kind: "say", agent: i % 2 ? "a" : "b", text: "Line " + i, place: "h", room: "living room",
    })),
    { tick: 47, kind: "phone", agent: "a", to: "b", text: "private" },
  ] });
  const before = spokenTranscript(trace);
  const after = clusteredTranscript(trace);
  expect(spokenTranscript(trace)).toBe(before);
  const omitSeconds = (s: string) => s.replace(/^([0-9:]{6})\d\d /gmu, "$1 ");
  expect(omitSeconds(after)).toBe(omitSeconds(before));
  expect(after.match(/^\d\d:\d\d:\d\d/gmu)).toEqual([
    "23:59:02", "23:59:06", "23:59:18", "23:59:18", "00:00:00", "00:00:02", "00:00:18",
  ]);
  expect(after).not.toContain("private");
  expect(() => clusteredTranscript({ ...trace, speech: trace.speech.slice(0, 2) })).toThrow("No interior");
});

test("exclude whole exchanges including an earlier turn, with independent clocks at each place", () => {
  const say = (tick: number, place: string, agent: string, text: string, to?: string) =>
    ({ tick, place, agent, kind: "say", text, ...(to && { to }) });
  const trace = buildBehaviorTrace({ durationSec: 120, simSecondsPerTick: 1, worldEvents: [
    say(0, "market", "a", "Before."), say(2, "other", "b", "Parallel."), say(30, "market", "c", "Excluded."),
    say(60, "market", "a", "Replied."), say(91, "market", "a", "Later."),
    say(95, "school", "d", "Addressed.", "c"), say(96, "school", "e", "Also excluded."),
  ] });
  const result = withoutSpeakers(trace, ["c"]);
  expect(result).toMatchObject({ kept: 2, total: 7 });
  expect(result.text).toContain("Parallel.");
  expect(result.text).toContain("00:01:31");
  expect(result.text).not.toMatch(/Before|Excluded|Replied|Addressed|Also excluded/);
  expect(spokenTranscript(trace)).toContain("Excluded.");
  expect(() => withoutSpeakers(trace, ["ghost"])).toThrow("participants");
  expect(() => withoutSpeakers(trace, ["a", "b", "c"])).toThrow("remains");
});

test("follow a household across locations, keeping nearby dialogue and both sides of exchanges", () => {
  const trace = buildBehaviorTrace({ durationSec: 120, simSecondsPerTick: 1, worldEvents: [
    { tick: 0, kind: "arrive", agent: "a", place: "home" },
    { tick: 0, kind: "arrive", agent: "z", place: "other" },
    { tick: 2, kind: "say", agent: "b", place: "home", text: "Lost the keys." },
    { tick: 3, kind: "say", agent: "d", place: "next", text: "Unrelated." },
    { tick: 4, kind: "phone", agent: "d", to: "a", text: "Change of plan." },
    { tick: 5, kind: "phone", agent: "a", to: "d", text: "Understood." },
    { tick: 6, kind: "phone", agent: "b", to: "d", text: "Private mail." },
    { tick: 7, kind: "wake", agent: "a", text: "Private reminder." },
    { tick: 32, kind: "say", agent: "a", place: "home", to: "b", text: "On the table." },
    { tick: 33, kind: "say", agent: "b", place: "home", text: "Found them." },
    { tick: 64, kind: "say", agent: "b", place: "home", text: "Unrelated again." },
    { tick: 90, kind: "say", agent: "c", place: "shop", text: "No speech starts recorded in this window.", to: "a" },
  ] });
  for (const speechOnly of [true, false]) {
    const s = followPeople(trace, ["a", "z"], speechOnly);
    expect(s).toMatch(/Lost the keys\.[\s\S]*On the table\.[\s\S]*Found them\.[\s\S]*No speech starts recorded/);
    expect(s).not.toMatch(/Unrelated|Private/);
    if (speechOnly) expect(s).not.toMatch(/Change of plan|Understood|is here/);
    else expect(s).toMatch(/Change of plan[\s\S]*Understood/);
  }
  expect(followPeople(trace, ["z"], true)).toContain("No matching spoken exchange");
  expect(() => followPeople(trace, ["ghost"], false)).toThrow("participants");
  expect(() => followPeople(trace, [], true)).toThrow("participants");
});

test("hearing by a bystander is context only in the view with listener evidence", () => {
  const trace = buildBehaviorTrace({ durationSec: 60, simSecondsPerTick: 1, worldEvents: [
    { tick: 0, kind: "arrive", agent: "c", place: "home" },
    { tick: 5, kind: "say", agent: "a", place: "home", line: "s1", text: "Leaving for work.", to: "b" },
    { tick: 6, kind: "heard", agent: "c", line: "s1", text: "Leaving for work.", band: "clear" },
  ] });
  expect(followPeople(trace, ["c"], false)).toContain("Leaving for work.");
  expect(followPeople(trace, ["c"], true)).not.toContain("Leaving for work.");
});

test("the handoff control changes two comparable receipts only, preserving observer privacy and the source", () => {
  const give = (at: number, place: string, item: string) => {
    const agent = "x" + place, to = "y" + place, transferId = "key-" + place;
    return [{ tick: at, kind: "hand", agent, to, item, place, transferId },
      { tick: at + 1, kind: "take", from: agent, agent: to, item, place, transferId }];
  };
  const fixture = (other: string) => buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 100, worldEvents: [
    { tick: 0, kind: "wake", agent: "xa", text: "private notes" },
    ...give(5, "a", "cup of coffee"), ...give(16, "b", other),
  ] });
  const original = fixture("cup of tea");
  const saved = structuredClone(original);
  const change = handoffProbe(original);
  expect(original).toEqual(saved);
  expect(change.text).toContain("xa offers cup of coffee to ya");
  expect(change.text).toContain("ya takes cup of tea from xa");
  expect(change.text).toContain("yb takes cup of coffee from xb");
  expect(change.text).not.toMatch(/key-|private|changed receipt/);
  expect(() => handoffProbe(fixture("cup of coffee"))).toThrow(/two direct/);
  expect(() => handoffProbe(fixture("drawing book"))).toThrow(/two direct/);
  const first = original.transfers?.[0];
  if (!first) throw Error("Missing offer");
  first.item = "bread";
  expect(() => handoffProbe(original)).toThrow(/inconsistent/);
});

test("individual readers see one neutral file each and the source map keeps the replication counts", () => {
  const entries = [{ source: "/old", text: "One" }, { source: "/new", text: "Two" }];
  const rows = individualFiles(entries, n => n - 1);
  expect(rows.map(x => x.source)).toEqual(["/new", "/new", "/old", "/old"]);
  expect(rows.map(x => x.text)).toEqual(["Two", "Two", "One", "One"]);
  expect(rows.map(x => x.name)).toEqual([1, 2, 3, 4].map(i => "reader-" + i + "/record.txt"));
  expect(individualFiles(entries.slice(0, 1), () => 0)).toHaveLength(2);
  expect(() => individualFiles(entries, n => n)).toThrow("Invalid draw");
});

test("fixed speech stays byte identical through the added physical, listener and hearing views", () => {
  const trace = buildBehaviorTrace({ durationSec: 90, simSecondsPerTick: 1, worldEvents: [
    { tick: 0, kind: "spot", agent: "a", spot: "kitchen", place: "home" },
    { tick: 2, kind: "say", agent: "a", line: "one", to: "b", text: "Here.\nCareful." },
    { tick: 3, kind: "heard", agent: "b", line: "one", band: "clear" },
    { tick: 4, kind: "hand", agent: "a", to: "b", item: "tea", place: "home" },
    { tick: 5, kind: "phone", agent: "a", to: "b", text: "secret message" },
    { tick: 6, kind: "verb", agent: "a", verb: "read", ok: false, result: "secret failure" },
    { tick: 7, kind: "post", agent: "b", text: "secret post" },
    { tick: 8, kind: "wake", agent: "b", text: "secret prompt" },
    { tick: 36, kind: "say", agent: "c", place: "home", line: "two", text: "That door." },
    { tick: 37, kind: "heard", agent: "a", line: "two", band: "gist", text: "secret metadata" },
    { tick: 80, kind: "say", agent: "d", place: "shop", text: "Not nearby." },
  ] });
  const show = (layer: string) => layeredReview(trace, ["a", "b"], layer);
  const speech = show("speech"), actions = show("actions"), listeners = show("listeners"), heard = show("hearing");
  const talk = (s: string) => s.split("\n").filter(x => x.includes("  “"));
  expect(speech.spoken).toBe(1);
  expect(actions.spoken).toBe(1);
  expect(talk(actions.text)).toEqual(talk(speech.text));
  expect(speech.text).not.toContain("offers tea");
  expect(actions.text).toContain("offers tea");
  expect(listeners.additional).toBe(1);
  expect(listeners.text).toContain("That door.");
  expect(heard.text.split("\n").filter(s => !s.includes("Hearing ·")).join("\n")).toBe(listeners.text);
  expect(heard.text).toContain("Hearing · a gist");
  expect(heard.text).not.toMatch(/secret|Not nearby/u);
  expect(show("speech")).toEqual(speech);
  expect(() => show("other")).toThrow("Unknown");
});
