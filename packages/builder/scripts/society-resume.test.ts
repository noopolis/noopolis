import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";
import type { WorldEntry } from "./society-world.ts";

const event = (kind: string, fields: Partial<WorldEntry> = {}): WorldEntry =>
  ({ agent: "nico", time: "08:00", minute: 480, tick: 10, kind, ...fields });

function store() {
  const { world, view, autonomy, where } = setup();
  const advance = (s: number) => { view.simTimeSec = 28800 + s; view.tick = s; };
  const next = (s: number) => {
    advance(s);
    return autonomy.selectWakes(s, new Set()).some(a => a.id === "nico");
  };
  const cue = (s: number, reason: string) => { advance(s); autonomy.wake("nico", reason, s); };
  const choose = (s: number, events: WorldEntry[], goal?: string) => {
    advance(s);
    autonomy.recordTurn("nico", s, events, goal);
  };
  advance(0);
  world.of("nico").spot = "aisle 1";
  autonomy.noteOutcome("nico", 0, false, true);
  return { world, view, where, autonomy, next, cue, choose };
}

it("an intervening conversation cannot erase the next physical decision", () => {
  for (const interruption of ["called", "called?", "a message"]) {
    const { cue, next, choose } = store();
    cue(0, "browsing");
    cue(1, interruption);
    let reply = 1;
    while (reply <= 31 && !next(reply)) reply++;
    expect(reply, interruption).toBeLessThanOrEqual(interruption === "a message" ? 31 : 10);
    choose(reply, [event("say", { text: "All paid up. I'll wait outside." })]);
    expect(next(reply)).toBe(false);
    const later = Math.max(30, reply + 1);
    expect(next(later), interruption).toBe(true);
    choose(later, [event("wait")]);
    expect(next(60)).toBe(false);
  }
});

it("keeps a physical followup behind an urgent signal that was already pending", () => {
  const { cue, next, choose } = store();
  cue(0, "called");
  cue(1, "browsing");
  expect(next(10)).toBe(true);
  choose(10, [event("phone")]);
  expect(next(30)).toBe(true);
  expect(next(31)).toBe(false);
});

it("a choice to wait, a departure or departure from the original aisle cancels the old followup", () => {
  for (const action of ["wait", "go", "leave", "moved", "sleep"]) {
    const { cue, next, choose, world, where } = store();
    cue(0, "browsing");
    cue(1, "called");
    expect(next(10)).toBe(true);
    choose(10, [event("say"), event(action)]);
    if (action === "moved") world.of("nico").spot = "produce";
    if (action === "sleep") where["nico"] = { place: "shop", moving: false, sleeping: true };
    expect(next(32), action).toBe(false);
    where["nico"] = { place: "shop", moving: false };
    expect(next(35), action).toBe(false);
  }
});

it("a new aisle visit replaces the previous timer, then fires once", () => {
  const { cue, next, choose, world } = store();
  cue(0, "browsing");
  cue(1, "called");
  expect(next(10)).toBe(true);
  world.of("nico").spot = "produce";
  cue(10, "browsing");
  choose(10, [event("say"), event("spot")]);
  expect(next(23)).toBe(false);
  expect(next(40)).toBe(true);
  expect(next(41)).toBe(false);
});

it("keeps followups for checkout and room moves through speech but drops them when work begins", () => {
  for (const cause of ["finished checkout", "moved room"]) for (const occupied of [false, true]) {
    const { cue, next, choose, autonomy } = store();
    cue(0, cause);
    cue(1, "called");
    expect(next(9)).toBe(true);
    choose(9, [event("say")]);
    if (occupied) autonomy.startTask("nico", "read", 90, 9);
    expect(next(31)).toBe(!occupied);
  }
});

it("clears an interrupted physical check on an explicit goal or clock reset", () => {
  for (const reset of [true, false]) {
    const { cue, next, choose, autonomy } = store();
    cue(0, "browsing");
    cue(1, "called");
    expect(next(10)).toBe(true);
    choose(10, [event("say")], reset ? undefined : "09:30");
    if (reset) { next(0); autonomy.noteOutcome("nico", 0, false, false); } // Hold the independent organic timer fixed.
    expect(next(30), reset ? "clock reset" : "wait until").toBe(false);
  }
});
