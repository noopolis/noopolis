import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { familyAddress, parentalTitle } from "./family-address.ts";

const say = (tick: number, agent: string, to: string, text: string) => ({ tick, agent, to, kind: "say", text, place: "flat" });
const trace = (...events: ReturnType<typeof say>[]) => buildBehaviorTrace({
  worldEvents: events, durationSec: 600, simSecondsPerTick: 1,
});

it("distinguishes clauses, greetings and requests from quotes, names and third-person remarks", () => {
  for (const s of ["Dad, look.", "Great idea Dad!", "Done. Papá, ¿puedes?", "Hi Daddy!", "Hey padre!"])
    expect(parentalTitle(s)).toBe("father");
  for (const s of ["Yes Mom!", "Mummy, hi!", "Sure thing, Mom!", "Mamá mirá", "Mum is it time?", "Mom look, here.", "Right away Mom."])
    expect(parentalTitle(s)).toBe("mother");
  for (const s of ["Ask your dad first", "My mum, I think", "Mom looks fine", "I'll ask Mom.", "He said “Dad, look!”",
    "I heard «Mom!»", "Mum’s home", "Mom and Dad left", "@dad!", "mama-bear, hi", "Mom said hello."])
    expect(parentalTitle(s)).toBeUndefined();
  expect(parentalTitle("Hey Mom and Dad!")).toBe("both");
  expect(parentalTitle("Mamá, papá, escuchen.")).toBe("both");
  expect(parentalTitle("Mum and Mum!")).toBe("uncertain");
});

it("keeps tentative identifications out of the history of parental calls", () => {
  const t = trace(say(0, "kid", "adult", "Morning, Dad."), say(6, "kid", "adult", "Who's there?"),
    say(8, "adult", "kid", "Not sure. Mum, maybe."), say(109, "kid", "adult", "Dad, what's cooking?"));
  expect(familyAddress(t)).toEqual({ single: 2, joint: 0, uncertain: 1, directed: 2, sameTitle: 1, samePair: 1, rows: [] });
});

it("tracks changes between explicit addressees, including a return to the first one", () => {
  const t = trace(say(0, "c", "a", "Mom!"), say(3, "c", "b", "Thanks Mum!"), say(6, "c", "b", "Yes, Mom."),
    say(7, "c", "a", "Mamá!"), say(9, "c", "a", "Dad!"), say(10, "a", "c", "Okay, Mom!"));
  const report = auditBehavior(t);
  const f = report.review.familyAddress;
  expect(f).toMatchObject({ single: 6, directed: 6, sameTitle: 3, samePair: 4 });
  expect(f.rows.map(r => [r.earlier, r.t, r.change])).toEqual([
    [0, 3, "listener"], [6, 7, "listener"], [7, 9, "title"], [9, 10, "reciprocal"],
  ]);
  expect(observerTimeline(t, report).pairs.filter(p => p.label.includes("Family title"))).toHaveLength(4);
});

it("keeps absent and self targets visible without treating them as a change", () => {
  const t = trace(say(0, "a", "b", "Mom!"), say(1, "a", "", "Dad!"), say(5, "a", "a", "Mom!"),
    { ...say(6, "a", "b", "Dad!"), kind: "phone" }, { ...say(7, "a", "c", "Mom!"), kind: "post" },
    say(12, "a", "c", "Mom and Dad!"), say(300, "a", "c", "Mom!"), say(301, "b", "a", "Dad!"));
  expect(familyAddress(t)).toMatchObject({ single: 5, directed: 3, joint: 1, sameTitle: 1, samePair: 0,
    rows: [{ earlier: 0, t: 300, change: "listener" }] });
  expect(familyAddress(trace(say(0, "a", "b", "Mom!"), say(301, "a", "c", "Mom!"))).rows).toHaveLength(0);
});
