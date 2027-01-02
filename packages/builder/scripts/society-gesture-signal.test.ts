import { expect, it } from "vitest";
import { gestureSignal } from "./society-gesture-signal.ts";

it("shows a sip, a nod and what changes hands, each from its own record", () => {
  expect(gestureSignal("used", { agent: "ana", action: "drink", item: "cup of tea" })).toEqual({ kind: "gesture", agent: "ana", act: "drink" });
  expect(gestureSignal("used", { agent: "ana", action: "drink water" })?.after).toBeGreaterThan(0);
  expect(gestureSignal("hand", { agent: "ana", to: "ben" })).toEqual({ kind: "gesture", agent: "ana", act: "give", other: "ben" });
  expect(gestureSignal("take", { agent: "ben", from: "ana" })).toEqual({ kind: "gesture", agent: "ben", act: "take", other: "ana" });
  expect(gestureSignal("gesture", { agent: "ben", to: "ana", action: "nod" })).toEqual({ kind: "gesture", agent: "ben", act: "nod", other: "ana" });
});

it("shows a small act inside a longer one in the words of the record", () => {
  expect(gestureSignal("aside", { agent: "ana", action: "turn a page", taskId: "t1", time: "09:30" })).toEqual({ kind: "gesture", agent: "ana", act: "aside", says: "turn a page", time: "09:30" });
  expect(gestureSignal("aside", { agent: "ana", action: "glance at Ben", to: "ben" })?.other).toBe("ben");
});

it("shows nothing for what has no gesture: a thing picked up from a shelf, or another use", () => {
  expect(gestureSignal("take", { agent: "ben", spot: "shelf" })).toBeUndefined();
  expect(gestureSignal("used", { agent: "ben", action: "read" })).toBeUndefined();
  expect(gestureSignal("say", { agent: "ben", text: "drink" })).toBeUndefined();
});
