import { afterEach, expect, test } from "vitest";
import {
  clearMindHomeSpots, houseRoutineSpot, noteMindControlled, noteMindHomeAction, noteMindHomeSpot, noteMindSimTime, type WalkFloor,
} from "../../../shared/layout/index.ts";
import { homeRequest } from "./street-home-request.ts";

afterEach(() => clearMindHomeSpots());

test("a live walk starts at the prior stove and preserves the fractional tick across midnight", () => {
  const site = { kind: "house", id: "flat", members: [{ id: "a" }],
    building: { id: "flat", unitSites: [], plan: { floors: [[{ type: "kitchen" }, { type: "living" }]] } },
  } as unknown as Parameters<typeof houseRoutineSpot>[0];
  const seat = { at: [1, 0, 0], heading: 0, posture: "seated" };
  const floor = { base: 0, sy: 1, passages: [
    { room: 0, homePlaces: [seat, { ...seat, use: "stove", at: [2, 0, 0], posture: "standing" }] },
    { room: 1, homePlaces: [seat] },
  ] } as unknown as WalkFloor;
  const schedule = {
    housePhase: () => "living" as const,
    houseSpot: (_home: string, id: string, minute: number) => houseRoutineSpot(site, id, minute, () => floor, () => undefined),
  };
  noteMindControlled(["a"]);
  noteMindSimTime(86390);
  noteMindHomeAction("a", "flat", "kitchen", "kettle", "boil water", 30);
  noteMindSimTime(86398.5);
  noteMindHomeSpot("a", "flat", "living room");
  noteMindSimTime(86401);
  const request = homeRequest(schedule, "flat", "a", "flat", 1 / 60, 20, 1, 1);
  expect(request?.tick).toBeCloseTo(17.5);
  expect(request?.from?.spot?.at).toEqual([2, 0, 0]);
  expect(schedule.houseSpot("flat", "a", 1 / 60)?.room).toBe("living");
  noteMindSimTime(86450);
  expect(homeRequest(schedule, "flat", "a", "flat", 50 / 60, 69, 1, 1)).toBeUndefined();
});
