import { afterEach, expect, it } from "vitest";
import type { HouseRoutineSpot } from "./house-routines.ts";
import { clearMindHomeSpots, noteMindControlled, noteMindHomeAction, noteMindHomeSpot, noteMindSleep } from "./mind-home-spots.ts";
import { postActOf, postSpot } from "./post-acts.ts";

const till: HouseRoutineSpot = { at: [0, 0, 0], heading: 0, scale: 1, floorY: 0, inside: { id: "shop", floor: 0 }, posture: "standing", room: "living", rest: { kind: "stand", top: .9, front: .36 } };
const does = (action: string, spot = till) => { noteMindHomeAction("nico", "shop", "", "checkout", action, 60); return postSpot(spot, "nico", "shop", [0, 0, 5]); };
afterEach(() => clearMindHomeSpots());

it("reads what a body shows from the words of an act at a post", () => {
  expect(["lean on the counter", "lean on the shelf", "look out at the street", "look towards the door", "watch the people in the shop", "drink from the thermos",
    "read a few pages", "write messages on the phone", "think something over", "sit and think", "count the change"].map(postActOf))
    .toEqual(["till", "shelf", "street", "street", "watch", "flask", "read", "scroll", undefined, undefined, undefined]);
});

it("keeps the counter under the hands, turns to the street, and changes nothing for another act", () => {
  expect(does("lean on the counter")).toEqual({ ...till, rest: { kind: "stand", top: .9, front: .36, act: "till" } });
  expect(does("look out at the street")?.heading).toBeCloseTo(Math.PI / 2);
  expect(does("count the change")).toBe(till);
});

it("turns only the eyes of somebody on a chair", () => {
  const seat: HouseRoutineSpot = { ...till, posture: "seated", rest: { kind: "desk", top: .2 } };
  const shown = does("look out at the street", seat);
  expect(shown?.heading).toBe(0);
  // The door is to the right of the chair.
  expect(shown?.rest).toMatchObject({ kind: "desk", act: "street" });
  expect(shown?.rest?.look).toBeCloseTo(-Math.PI / 2);
});

it("only sits at a desk while the act is a thought or nothing, and works there otherwise", () => {
  const desk: HouseRoutineSpot = { ...till, posture: "seated", rest: { kind: "desk", top: .2 } };
  expect(does("think something over", desk)).toBe(desk);
  noteMindControlled(["nico"]);
  expect(does("think something over", desk)?.rest?.act).toBe("sit");
  expect(does("write up a call record", desk)).toBe(desk);
});

it("shows the act of somebody who was awake at their post when the run opened", () => {
  noteMindHomeSpot("nico", "shop", "checkout");
  noteMindSleep("nico", false, "shop");
  expect(does("lean on the counter")?.rest?.act).toBe("till");
});
