import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const bread = { kind: "leave-item", agent: "l", place: "flat", spot: "doorway", tick: 5, item: "fresh bread", transferId: "b" };
const say = { kind: "say", agent: "t", tick: 20, place: "other", text: "She's fine, L got her milk and I dropped bread by her door." };
const make = (...events: Record<string, unknown>[]) => buildBehaviorTrace({
  simSecondsPerTick: 1, durationSec: 40, worldEvents: [{ kind: "arrive", agent: "t", tick: 0, place: "flat" }, ...events] });
const links = (...events: Record<string, unknown>[]) => auditBehavior(make(...events)).review.doorstepAccounts;

it("links each reported product to a prior carrier without guessing which neighbor was meant", () => {
  const pickup = { ...bread, agent: "r", kind: "take", tick: 24 };
  expect(links(bread, say, pickup)).toMatchObject([{ explicit: true, product: "bread", status: "other-carrier",
    drops: [{ agent: "l", place: "flat", receivedBy: "r", receiptAfterSec: 19 }] }]);
  expect(observerTimeline(make(bread, say, pickup)).pairs.some(x => x.label.includes("l placed") && x.label.includes("pickup by r"))).toBe(true);
  const own = { ...bread, agent: "t", tick: 20, transferId: "c" };
  expect(links(own, say)[0]?.status).toBe("same-carrier");
  expect(links(bread, own, say)[0]?.status).toBe("multiple-carriers");
  expect(links(say, own)[0]?.status).toBe("unobserved");
  expect(links({ ...bread, kind: "hand", to: "r" }, say)[0]?.status).toBe("unobserved");
  expect(links({ ...bread, spot: "table" }, say)[0]?.status).toBe("unobserved");
});

it("saves alternatives, does not count a delivery as pickup and treats implicit wording separately", () => {
  expect(links(bread, { ...say, text: "Rosa, left your milk and bread inside the door." }))
    .toMatchObject([{ product: "milk", status: "unobserved", explicit: false },
      { product: "bread", status: "other-carrier", explicit: false, drops: [{ receivedBy: null }] }]);
  expect(links(bread, { ...say, text: "I’ve left the bread by the mat." })[0]?.explicit).toBe(true);
  for (const text of ["He left milk by the door.", "She came and left milk by the door.", "Did I leave bread by the door?",
    "I left no bread by the door.", "I dropped bread by the door yesterday.", "I'll leave bread by her door.",
    "I put the bread on the table.", "Put the bread by her door.", "I didn't leave any bread by the door."])
    expect(links(bread, { ...say, text })).toHaveLength(0);
});
