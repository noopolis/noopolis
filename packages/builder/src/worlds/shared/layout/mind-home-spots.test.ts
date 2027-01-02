import { afterEach, expect, test, vi } from "vitest";
import { houseRoutineSpot, liveHomeActivity } from "./house-routines.ts";
import type { LocatedSite, PlacedBedSite } from "./live-anchor-types.ts";
import type { WalkFloor } from "./indoor-walk.ts";
import {
  clearMindHomeSpots, isMindControlled, mindEntrance, mindHomeAction, mindHomeRoom, mindHomeTransition, noteMindSimTime, mindSleepOverride,
  noteMindControlled, noteMindTyping, isMindTyping, onMindTyping, noteMindHomeAction, noteMindHomeSpot, noteMindSleep,
} from "./mind-home-spots.ts";

afterEach(() => { clearMindHomeSpots(); vi.useRealTimers(); });

test("ownership replaces the roster and keeps awake minds in their room overnight", () => {
  const site = { kind: "house" as const, id: "flat", members: [] };
  noteMindControlled(["a"]);
  noteMindSleep("a", false);
  expect(liveHomeActivity(site, "a", 720)).toBe("bedroom");
  noteMindHomeSpot("a", "flat", "living room");
  expect(liveHomeActivity(site, "a", 1)).toBe("living");
  expect(liveHomeActivity(site, "b", 1)).toBe("sleep");
  noteMindControlled(["b"]);
  expect(isMindControlled("a")).toBe(false);
  clearMindHomeSpots();
  expect(isMindControlled("b")).toBe(false);
  expect(mindSleepOverride("a")).toBeUndefined();
});

test("actions expire independently of rooms and clear on movement, sleep and departure", () => {
  vi.useFakeTimers();
  const wash = () => noteMindHomeAction("a", "flat", "bathroom", "sink", "wash hands", 30);
  wash();
  vi.advanceTimersByTime(29999);
  expect(mindHomeAction("a", "flat")).toMatchObject({ room: "bath", prop: "sink" });
  vi.advanceTimersByTime(1);
  expect(mindHomeAction("a", "flat")).toBeUndefined();
  expect(mindHomeRoom("a", "flat")).toBe("bath");
  wash();
  noteMindHomeSpot("a", "flat", "kitchen");
  expect(mindHomeAction("a", "flat")).toBeUndefined();
  wash();
  noteMindSleep("a", true);
  expect(mindHomeAction("a", "flat")).toBeUndefined();
  noteMindSleep("a", false, "flat");
  expect(mindHomeRoom("a", "flat")).toBe("bedroom");
  wash();
  clearMindHomeSpots("a");
  expect(mindHomeAction("a", "flat")).toBeUndefined();
});

test("physical tasks select the stove, a reading seat or the living room window", () => {
  const site = { kind: "house", id: "flat", members: [{ id: "a" }],
    building: { id: "flat", unitSites: [], plan: { floors: [[{ type: "kitchen" }, { type: "living" }]] } },
  } as unknown as LocatedSite;
  const seat = { at: [1, 0, 0], heading: 0, posture: "seated" };
  const floor = { base: 0, sy: 1, passages: [
    { room: 0, homePlaces: [seat, { ...seat, use: "stove", at: [2, 0, 0], posture: "standing" }] },
    { room: 1, homePlaces: [seat, { ...seat, at: [3, 0, 0], posture: "standing", window: true }] },
  ] } as unknown as WalkFloor;
  const spot = () => houseRoutineSpot(site, "a", 1, () => floor, () => undefined);
  noteMindControlled(["a"]);
  noteMindHomeAction("a", "flat", "kitchen", "kettle", "make mate");
  expect(spot()?.at).toEqual([2, 0, 0]);
  noteMindHomeAction("a", "flat", "living room", "sofa", "rest");
  expect(spot()?.rest?.act).toBe("lie");
  const sofa = spot();
  noteMindTyping("a", true);
  expect(spot()?.rest?.act).toBe("scroll");
  noteMindTyping("a", false);
  expect(spot()).toEqual(sofa);
  for (const [action, act] of [["sit back", "rest"], ["scroll on the phone", "scroll"], ["sit with Ben", undefined]] as const) {
    noteMindHomeAction("a", "flat", "living room", "sofa", action);
    expect(spot()?.rest?.act, action).toBe(act);
  }
  noteMindHomeAction("a", "flat", "living room", "sofa", "read");
  expect(spot()).toMatchObject({ room: "living", rest: { act: "read" } });
  noteMindHomeAction("a", "flat", "living room", "window", "look outside");
  expect(spot()).toMatchObject({ at: [3, 0, 0], room: "living", rest: { act: "window" } });
  noteMindHomeAction("a", "flat", "living room", "window", "applaud");
  expect(spot()).toMatchObject({ at: [3, 0, 0], room: "living", rest: { act: "applaud" } });
  noteMindHomeAction("a", "flat", "living room", "window", "applaud", 0);
  expect(spot()?.rest?.act).not.toBe("applaud");
});

test("a same-room action preserves the original change time and origin", () => {
  noteMindControlled(["a"]);
  noteMindSleep("a", false, "flat");
  noteMindSimTime(451 * 60 + 3);
  noteMindHomeSpot("a", "flat", "kitchen");
  noteMindSimTime(451 * 60 + 5);
  noteMindHomeAction("a", "flat", "kitchen", "sink", "wash hands");
  expect(mindHomeTransition("a", "flat")).toEqual({ place: "flat", prevRoom: "bedroom", room: "kitchen", changedAtMin: 451.05 });
  expect(mindHomeTransition("a", "other")).toBeUndefined();
  noteMindTyping("a", true);
  noteMindSleep("a", true);
  expect(isMindTyping("a")).toBe(false);
  expect(mindHomeTransition("a", "flat")).toBeUndefined();
});

test("an exit uses the actual building door without corrupting the seat needed after reentry", () => {
  const indoor = { siteId: "house", at: [12, 3, 4] as [number, number, number], door: [8, 0, 1] as [number, number, number],
    inside: { id: "house", floor: 1 }, household: "flat", seated: true };
  noteMindHomeSpot("a", "flat", "outside");
  expect(mindEntrance("a", "flat", indoor)).toEqual({ siteId: "house", at: [8, 0, 1], outside: true });
  expect(mindEntrance("b", "flat", indoor)).toBe(indoor);
  expect(mindEntrance("a", "office", indoor)).toBe(indoor);
  noteMindHomeSpot("a", "flat", "living room");
  expect(mindEntrance("a", "flat", indoor)).toBe(indoor);
});

test("a change of typing updates the phone between city frames and ends when the run stops", () => {
  const seen: boolean[] = [];
  noteMindControlled(["a"]);
  const off = onMindTyping(() => seen.push(isMindTyping("a")));
  try {
    noteMindTyping("other", true);
    noteMindTyping("a", true);
    noteMindTyping("a", true);
    clearMindHomeSpots();
    expect(seen).toEqual([true, false]);
  } finally { off(); }
  noteMindControlled(["a"]);
  noteMindTyping("a", true);
  expect(seen).toEqual([true, false]);
});

test("walking into a bedroom, reclining awake, sitting up, and standing use distinct anchors", () => {
  const member = { id: "a" };
  const site = { kind: "house", id: "flat", members: [member],
    building: { id: "flat", unitSites: [], plan: { floors: [[{ type: "bedroom", sleepers: [member] }]] } },
  } as unknown as LocatedSite;
  const edge = { resident: "a", at: [1, 4.5, 2], heading: Math.PI / 2, posture: "seated" };
  const floor = { base: 4, sy: 1, passages: [{ room: 0, homePlaces: [edge] }] } as unknown as WalkFloor;
  const berth: PlacedBedSite = { id: "a", at: [1, 4.5, 1], inside: { id: "flat", floor: 0 }, scale: 1, heading: -Math.PI / 2,
    cover: { id: "a", edge: 1, width: 1.3, offset: 0, length: 1.8, height: .4 } };
  const spot = () => houseRoutineSpot(site, "a", 1, () => floor, () => berth);
  noteMindControlled(["a"]);
  noteMindSimTime(60);
  noteMindHomeSpot("a", "flat", "bedroom");
  expect(spot()?.posture).toBe("standing");
  expect(spot()?.at[1]).toBe(4);
  expect(spot()?.at[2]).toBeGreaterThan(2.18);
  noteMindHomeAction("a", "flat", "bedroom", "bed", "lie down", 120);
  expect(spot()).toMatchObject({ at: berth.at, rest: { kind: "bed", awake: true } });
  expect(liveHomeActivity(site, "a", 1)).toBe("bedroom");
  noteMindSimTime(180);
  expect(spot()?.posture).toBe("seated");
  noteMindHomeAction("a", "flat", "bedroom", "bed", "get up", 15);
  expect(spot()?.posture).toBe("standing");
  noteMindSleep("a", true, "flat");
  expect(spot()?.rest?.awake).toBeUndefined();
  noteMindHomeSpot("a", "flat", "bedroom", true);
  noteMindSleep("a", false, "flat");
  expect(spot()?.posture).toBe("seated");
  noteMindHomeSpot("a", "flat", "kitchen");
  expect(mindHomeTransition("a", "flat")?.prevOnBed).toBe(true);
  noteMindHomeSpot("a", "flat", "bedroom");
  expect(spot()?.posture).toBe("standing");
});

test("the instant before a change of room shows the old room and its place, and the change shows both new", () => {
  const person = { id: "a", displayName: "a" } as never, site = { kind: "house", id: "flat", members: [person],
    building: { id: "flat", unitSites: [], plan: { floors: [[{ type: "bath" }, { type: "living" }]] } } } as unknown as LocatedSite;
  const stand = (x: number) => ({ at: [x, 4, 1], heading: 0, posture: "standing" });
  const floor = { base: 4, sy: 1, passages: [0, 1].map(room => ({ room, homePlaces: [stand(room)] })) } as unknown as WalkFloor;
  const shown = (second: number) => [liveHomeActivity(site, "a", second / 60), houseRoutineSpot(site, "a", second / 60, () => floor, () => undefined)?.at[0]];
  noteMindControlled(["a"]);
  noteMindSimTime(29373);
  noteMindHomeSpot("a", "flat", "bathroom");
  noteMindSimTime(29415);
  noteMindHomeSpot("a", "flat", "living room");
  // A frame drawn a little behind the news: kept with the new room's name, the old place would hold the body for good.
  expect(shown(29414.4)).toEqual(["bath", 0]);
  expect(shown(29415)).toEqual(["living", 1]);
  expect(shown(29416)).toEqual(["living", 1]);
});
