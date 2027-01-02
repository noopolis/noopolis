import { expect, it } from "vitest";
import type { BodySpan } from "./behavior-types.ts";
import { buildBehaviorTrace, observerTimeline } from "./index.ts";

const at = (agent: string, begin: number, end: number, room = "checkout"): BodySpan =>
  ({ agent, begin, end, room, place: "market", activity: "", sleeping: false, taskId: "" });
const say = (tick: number, text: string) => ({ tick, text, kind: "say", place: "market", room: "checkout", agent: "clerk" });

it("retains every person's observed position without giving the speaker knowledge of other rooms", () => {
  const input = buildBehaviorTrace({ durationSec: 6, simSecondsPerTick: 1,
    worldEvents: [say(0, "First"), say(2, "Rose is here."), say(2, "Second"), say(4, "Later")] });
  input.body = { frames: 6, spans: [
    { ...at("rose", 2, 4, "living room"), place: "flat", taskId: "hidden-id", activity: "read" },
    { ...at("rose", 0, 2, "kitchen"), place: "flat" }, at("clerk", 0, 6),
  ] };
  const view = observerTimeline(input);
  const event = (word: string) => view.minutes[0]?.events.find(e => e.text.includes(word));
  expect(view.cast).toEqual(["clerk", "rose"]);
  expect(event("First")?.frame?.previous).toBeNull();
  const line = event("Rose is here.");
  expect(line?.frame).toEqual(event("Second")?.frame);
  expect(line?.participants).toEqual(["clerk"]);
  expect(line?.received).toBeUndefined();
  expect(view.frames[line?.frame?.previous ?? -1]).toEqual({ clock: "00:00:01", positions: ["market / checkout", "flat / kitchen"] });
  expect(view.frames[line?.frame?.current ?? -1]).toEqual({ clock: "00:00:02", positions: ["market / checkout", "flat / living room · read"] });
  expect(view.frames[event("Later")?.frame?.current ?? -1]?.positions[1]).toBeNull();
  expect(JSON.stringify(view.frames)).not.toContain("hidden-id");
});

it("uses the previous tick at midnight, reports overlapping owners as missing and keeps one-tick holes", () => {
  const t = buildBehaviorTrace({ durationSec: 75, simSecondsPerTick: 5,
    worldEvents: [{ ...say(0, "Start"), minute: 1439 }, say(12, "Later")] });
  t.body = { frames: 15, spans: [at("a", 0, 15), at("a", 12, 13), at("b", 0, 11), at("b", 12, 15),
    { ...at("c", 12, 15), sleeping: true }, { ...at("d", 11, 15, ""), place: "", activity: "walking", stationary: true }] };
  const view = observerTimeline(t);
  const frame = view.minutes[1]?.events.find(e => e.text.includes("Later"))?.frame;
  expect(view.cast).toEqual(["a", "b", "c", "clerk", "d"]);
  expect(view.frames[frame?.previous ?? -1]).toEqual({ clock: "23:59:55",
    positions: ["market / checkout", null, null, null, "stopped en route"] });
  expect(view.frames[frame?.current ?? -1]).toEqual({ clock: "00:00:00",
    positions: [null, "market / checkout", "market / checkout · asleep", null, "stopped en route"] });
});

it("distinguishes the indoor timer from a visit and never substitutes a location from the transcript", () => {
  const t = buildBehaviorTrace({ durationSec: 15, simSecondsPerTick: 1, worldEvents: [
    { kind: "spot", agent: "clerk", place: "market", room: "checkout", spot: "checkout", tick: 2, durationSec: 10 },
    say(3, "During"), say(12, "At deadline"),
  ] });
  const absent = observerTimeline(t);
  expect(absent.frames).toHaveLength(0);
  expect(absent.minutes[0]?.events.every(e => e.frame === undefined)).toBe(true);
  t.body = { frames: 15, spans: [at("clerk", 0, 2, "aisle"), at("clerk", 2, 15)] };
  const known = observerTimeline(t);
  const atTime = (clock: string) => known.frames.find(f => f.clock === clock)?.positions[0];
  expect(atTime("00:00:03")).toBe("Towards market / checkout (timer)");
  expect(atTime("00:00:11")).toBe("Towards market / checkout (timer)");
  expect(atTime("00:00:12")).toBe("market / checkout");
});
