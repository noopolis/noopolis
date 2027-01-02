import { afterEach, expect, it } from "vitest";
import { dishesAt, thingsAt, mindGesture, mindHomeTransition, isMindControlled, mindHomeAction, mindHomeRoom, mindSleepOverride } from "../../worlds/contract/index.ts";
import { indoorClock, noteIndoors, openIndoors, showIndoors } from "./indoor-tape.ts";
import { notePast, noteQuiet } from "./mind-notes.ts";
import { setReplayTick } from "./replay-tick.ts";

const spot = (room: string) => ({ kind: "spot", agent: "ana", place: "flat", room });
const does = (action: string, prop: string, room: string, durationSec: number, taskId = action) => ({ kind: "home-action", agent: "ana", place: "flat", room, prop, action, durationSec, taskId });
const pose = () => [mindHomeRoom("ana", "flat"), mindHomeAction("ana", "flat")?.action];
const live = (tick: number, ...events: object[]) => { indoorClock("home", { tick, sec: 1000 + tick, tickSec: 1 }); showIndoors("home"); for (const event of events) noteIndoors("home", event); };
function day() {
  openIndoors("home", ["ana"]);
  live(0, { kind: "sleep", agent: "ana", asleep: true });
  live(10, { kind: "sleep", agent: "ana", asleep: false, place: "flat" });
  live(20, spot("kitchen"), does("boil water", "kettle", "kitchen", 30));
  live(60, does("read", "sofa", "living room", 100));
}
const past = (tick?: number) => { setReplayTick("home", tick); showIndoors("home", tick); };
afterEach(() => setReplayTick("home", undefined));

it("shows a past moment with the poses of that moment, and the present one after it", () => {
  day();
  expect(pose()).toEqual(["living", "read"]);
  past(25);
  expect(pose()).toEqual(["kitchen", "boil water"]);
  past(55); // played on: the kettle is done, and Ana still stands in the kitchen
  expect(pose()).toEqual(["kitchen", undefined]);
  past(5);
  expect([...pose(), mindSleepOverride("ana"), isMindControlled("ana")]).toEqual([undefined, undefined, true, true]);
  past(70);
  expect(pose()).toEqual(["living", "read"]);
  past();
  expect(pose()).toEqual(["living", "read"]);
});

it("keeps what the minds still say while the past is shown, and shows it on the way back", () => {
  day();
  past(25);
  noteIndoors("home", does("look outside", "window", "living room", 100));
  expect(pose()).toEqual(["kitchen", "boil water"]);
  past();
  expect(pose()).toEqual(["living", "look outside"]);
});

it("ignores a late stop of what the person did before", () => {
  day();
  noteIndoors("home", does("boil water", "kettle", "kitchen", 0));
  expect(pose()).toEqual(["living", "read"]);
  noteIndoors("home", does("read", "sofa", "living room", 0));
  expect(pose()).toEqual(["living", undefined]);
});

it("puts a reopened run's people where they stood at the saved step", () => {
  openIndoors("home", ["ana"]);
  indoorClock("home", { tick: 65, sec: 1065, tickSec: 1 });
  notePast("home", { steps: [{ tick: 20, simTimeSec: 1020, events: [spot("kitchen")] }] });
  expect(pose()).toEqual([undefined, undefined]);
  notePast("home", { steps: [{ tick: 60, simTimeSec: 1060, events: [does("read", "sofa", "living room", 100)] }], last: true });
  expect(pose()).toEqual(["living", "read"]);
  past(30);
  expect(pose()).toEqual(["kitchen", undefined]);
});

it("forgets what an earlier run said on its way out when the minds begin", () => {
  openIndoors("home", ["ana"]);
  live(0, spot("kitchen"), does("boil water", "kettle", "kitchen", 30));
  noteQuiet("home", { kind: "fresh" });
  expect([...pose(), isMindControlled("ana")]).toEqual([undefined, undefined, true]);
  noteIndoors("home", does("read", "sofa", "living room", 100));
  indoorClock("home", { tick: 50, sec: 1050, tickSec: 1 });
  past(20);
  expect(pose()).toEqual(["living", "read"]);
});

it("shows who is in the middle of an act at the start there at once, and later changes as a walk", () => {
  openIndoors("home", ["ana"]);
  live(0, { kind: "sleep", agent: "ana", asleep: false, place: "flat" }, spot("living room"), does("read", "book", "living room", 100));
  expect([...pose(), mindHomeTransition("ana", "flat")]).toEqual(["living", "read", undefined]);
  live(10, spot("kitchen"));
  expect(mindHomeTransition("ana", "flat")?.prevRoom).toBe("living");
});

it("shows the sip of a past moment again, and not in another one", () => {
  day();
  live(80, { kind: "gesture", agent: "ana", act: "drink" });
  live(200, { kind: "gesture", agent: "ana", act: "nod", other: "ben" });
  past(81);
  expect(mindGesture("ana", 81)).toEqual({ act: "drink", t: 1 });
  past(70);
  expect(mindGesture("ana", 70)).toBeUndefined();
  past();
  expect(mindGesture("ana", 200.5)).toMatchObject({ act: "nod", other: "ben" });
});

it("shows the used dishes of the moment on the timeline", () => {
  day();
  const dish = (did: string, room: string, item?: string) => ({ kind: "dish", did, place: "flat", room, of: ["ana"], item }), rooms = () => dishesAt("flat").map((d) => d.room);
  live(80, dish("left", "living room", "cup"));
  live(90, dish("moved", "living room"));
  live(95, dish("clean", "kitchen"));
  expect(rooms()).toEqual([]);
  past(85);
  expect(rooms()).toEqual(["living room"]);
  past(92);
  expect(rooms()).toEqual(["kitchen"]);
  past(70);
  expect(rooms()).toEqual([]);
});

it("keeps what somebody does at work until they stop or walk on", () => {
  openIndoors("home", ["ana"]);
  const at = (room: string) => ({ ...spot(room), place: "shop" }), waits = (durationSec: number) => ({ ...does("think something over", "checkout", "", durationSec), place: "shop" });
  const now = () => mindHomeAction("ana", "shop")?.action;
  live(0, at("checkout"), waits(60));
  expect(now()).toBe("think something over");
  live(20, waits(0));
  expect(now()).toBeUndefined();
  live(30, waits(60), at("checkout"));
  expect(now()).toBe("think something over");
  live(40, at("aisle 1"));
  expect(now()).toBeUndefined();
});

it("opens in the middle of an act: in its own place, for the time that is left, without a walk to it", () => {
  openIndoors("home", ["ana"]);
  live(0, spot("living room"), { ...does("sketch", "pencils", "open room", 30, "before/1"), zone: "kitchen", elapsedSec: 90 });
  expect(pose()).toEqual(["kitchen", "sketch"]);
  expect(mindHomeTransition("ana", "flat")).toBeUndefined();
  live(29);
  expect(pose()).toEqual(["kitchen", "sketch"]);
  live(30);
  expect(pose()).toEqual(["kitchen", undefined]);
});

it("opens in the middle of a sip", () => {
  openIndoors("home", ["ana"]);
  live(0, { ...does("drink", "cup of mate", "kitchen", 3, "before/1"), elapsedSec: 2 });
  expect(mindGesture("ana", 0)).toMatchObject({ act: "drink", t: 2 });
  openIndoors("home", ["ana"]);
  live(0, { ...does("drink water", "tap", "kitchen", 20, "before/1"), elapsedSec: 2 });
  expect(mindGesture("ana", 9)).toBeUndefined();
  expect(mindGesture("ana", 11)).toMatchObject({ act: "drink", t: 1 });
});

it("shows the loose things of the moment on the timeline", () => {
  openIndoors("p", ["ana"]);
  const lie = (...items: string[]) => ({ kind: "things", place: "flat", things: items.map((item) => ({ item, spot: "table" })) }), names = () => thingsAt("flat").map((thing) => thing.item);
  indoorClock("p", { tick: 1 }); noteIndoors("p", lie("book", "laptop"));
  indoorClock("p", { tick: 5 }); noteIndoors("p", lie("laptop"));
  expect(names()).toEqual(["laptop"]);
  showIndoors("p", 2);
  expect(names()).toEqual(["book", "laptop"]);
  showIndoors("p");
  expect(names()).toEqual(["laptop"]);
});
