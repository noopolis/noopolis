import { expect, test } from "vitest";
import { openWants, postponed, wantScore } from "./personal-wants.ts";
import { rulesOf } from "./society-rules.ts";
import type { Option, PersonalFacts, Persona, Speech } from "./personal-types.ts";
import type { World } from "./society-world.ts";

const p: Persona = { sociability: .5, diligence: .5, openness: .5, habit: "drink", tastes: {} };
const ask: Option = { verb: "say", params: {}, goal: "ask", drive: "company", finish: true, speech: { act: "ask", topic: "request", listener: "vale", fact: "scissors", expression: { reason: "cut" } as Speech["expression"] } as Speech };
const soon: Option = { ...ask, speech: { act: "tell", topic: "work", listener: "vale", expression: { talk: { line: "plan.soon", sources: [] } } } as unknown as Speech };
const use = (goal: string, requiresSec = 90): Option => ({ verb: "use", params: {}, goal, drive: "duty", finish: true, requiresSec });
const inEarshot: PersonalFacts["inEarshot"] = [{ id: "bruno", warmth: .9, greeted: true, familiar: true }];
function person(things: Record<string, string[]> = {}) {
  const wants = openWants("martin", p, () => .5), world = { of: (id: string) => ({ items: (things[id] ?? []).map(label => ({ id: label, kind: "tool", label, count: 1 })) }), offers: [], who: (name: string) => name.toLowerCase() } as unknown as World;
  const open = (now: number, room: string, missing?: string) => {
    const legal: Option[] = [];
    wants.options({ now, room, home: true, exits: ["kitchen", "living room", "bedroom"].filter(r => r !== room), missing, near: false, busy: false, departing: false, legal, add: o => legal.push(o), world, inEarshot, handle: w => "@" + w, canGive: () => true });
    return legal.map(o => o.goal + "/" + (o.params.to ?? ""));
  };
  return { wants, open };
}
const points = (want: PersonalFacts["want"], o: Option, legal: Option[] = []) => {
  let sum = 0;
  wantScore({ want, legal } as unknown as PersonalFacts, o, (_, n) => { sum += n; });
  return sum;
};
const heard = (text: string, at: number, line = "l") => [{ line, text, who: "Vale", speaker: "Vale", called: true, band: "clear", untilSec: at }] as unknown as ReturnType<World["of"]>["heard"];

test("a want stays open until its act, and the thing in the hand makes that act worth more", () => {
  const { wants } = person();
  wants.remember(ask, 100);
  wants.remember(use("eat", 800), 130);
  const want = wants.facts(1000, undefined);
  expect(want).toMatchObject({ thing: "scissors", goal: "cut", held: true });
  expect(points(want, use("cut"))).toBeGreaterThan(8);
  expect(points(want, use("eat"))).toBe(0);
  const thanks = { ...ask, speech: { ...ask.speech!, act: "answer", topic: "thanks" } } as Option;
  expect(points(want, use("cut"), [thanks])).toBe(0);
  wants.remember(use("cut"), 1010);
  expect(wants.facts(1011, undefined)).toBeUndefined();
});
test("after a no the person looks elsewhere, first where somebody said, and asks each person once", () => {
  const { wants, open } = person();
  expect(open(99, "living room", "scissors")).toEqual([]);
  wants.remember(ask, 100);
  expect(open(105, "living room", "scissors")).toEqual(["tools/kitchen", "tools/bedroom"]);
  expect(open(140, "kitchen", "scissors")).toEqual(["tools/bedroom"]);
  wants.update(141, undefined, heard("I think they are in the kitchen.", 120));
  expect(open(150, "bedroom", "scissors")).toEqual(["tools/kitchen"]);
  expect(wants.facts(150, "scissors")).toMatchObject({ named: "kitchen", held: false });
  expect([wants.mayAsk("scissors", "bruno", 110), wants.mayAsk("scissors", "bruno", 130), wants.mayAsk("scissors", "vale", 1000)]).toEqual([false, true, false]);
});
test("who used a thing where it lies goes there next time and does not ask", () => {
  const { wants, open } = person();
  wants.remember(ask, 100);
  open(110, "kitchen", undefined);
  wants.remember(use("cut"), 112);
  expect(wants.mayAsk("scissors", "bruno", 20000)).toBe(false);
  expect(open(20000, "bedroom", "scissors")).toEqual(["tools/kitchen"]);
  expect(open(20010, "kitchen", "scissors")).toEqual([]);
  expect(wants.mayAsk("scissors", "bruno", 20010)).toBe(true);
});
test("a thing that is held out is accepted, not picked up", () => {
  const { wants } = person(), take = (goal: string): Option => ({ ...use(goal), verb: "take" });
  wants.remember(ask, 100);
  const want = wants.facts(110, "scissors");
  expect(points(want, take("tools"))).toBeGreaterThan(0);
  expect(points(want, take("tools"), [take("accept")])).toBe(0);
});
test("not now is no to the act: the want waits, comes back, and the same person may be asked again", () => {
  const { wants, open } = person();
  open(99, "bedroom", "scissors");
  wants.remember(ask, 100);
  wants.update(110, undefined, heard("Not right now, sorry.", 105));
  const waiting = wants.facts(110, undefined);
  expect(waiting).toMatchObject({ waits: true });
  expect([points(waiting, use("cut")), open(110, "bedroom", "scissors"), wants.mayAsk("scissors", "bruno", 200)]).toEqual([-8, [], false]);
  wants.update(1400, undefined, heard("Not right now, sorry.", 105));
  expect(points(wants.facts(1400, undefined), use("cut"))).toBeGreaterThan(8);
  expect(wants.mayAsk("scissors", "vale", 1400)).toBe(true);
});
test("a no about the thing sends the person on, a no about the time does not", () => {
  expect(["Not on me.", "I don't have them.", "I'm using them!", "No, not on me.", "Hands full."].map(postponed)).toEqual([false, false, false, false, false]);
  expect(["Not right now, sorry.", "Sorry, I can't.", "Not just yet.", "No.", "Later, Bruno."].map(postponed)).toEqual([true, true, true, true, true]);
  const { wants, open } = person();
  open(99, "bedroom", "scissors");
  wants.remember(ask, 100);
  wants.update(110, undefined, heard("I'll look when they're done.", 105), text => text.includes("when they're done"));
  expect(open(110, "bedroom", "scissors")).toEqual([]);
});
test("a request and a promise to leave live through the saved morning", () => {
  const before = person(), after = person(), due = { goal: "visit/shop", seconds: 340 };
  before.wants.update(100, due, []);
  before.wants.remember(ask, 100);
  before.open(110, "living room", "scissors");
  before.wants.remember(soon, 120);
  after.wants.clock.load(before.wants.clock.save());
  after.wants.update(200, due, []);
  expect(after.wants.facts(200, "scissors")).toEqual(before.wants.facts(200, "scissors"));
  expect(after.wants.facts(200, "scissors")).toMatchObject({ goal: "cut", leaving: 80 });
  expect([after.wants.ready(215), after.wants.mayAsk("scissors", "vale", 200)]).toEqual([true, false]);
  expect(after.open(210, "kitchen", "scissors")).toEqual(["tools/bedroom"]);
});
test("a want that led to nothing ends, and the person does without", () => {
  const { wants } = person();
  wants.remember(ask, 100);
  wants.update(3800, undefined, []);
  expect(wants.facts(3800, "scissors")).toBeUndefined();
  expect(wants.mayAsk("scissors", "bruno", 4000)).toBe(false);
  expect(wants.mayAsk("scissors", "bruno", 15000)).toBe(true);
});
test("who said that they leave soon goes after a moment of their own and starts nothing long", () => {
  const { wants } = person(), due = { goal: "visit/shop", seconds: 340 };
  wants.update(100, due, []);
  wants.remember(soon, 100);
  expect([wants.ready(110), wants.ready(200)]).toEqual([false, true]);
  const want = wants.facts(150, undefined);
  expect([points(want, use("free/rest", 600)), points(want, use("sip", 7)), points(want, use("toilet", 120))]).toEqual([-6, 0, 0]);
  wants.remember({ ...use("visit/shop"), verb: "go" }, 200);
  expect(wants.facts(201, undefined)).toBeUndefined();
});
test("who overhears a request and holds the thing may hand it over, unless somebody did", () => {
  const holds = person({ martin: ["pencils"] }), served = person({ martin: ["pencils"], bruno: ["pencils"] });
  for (const { wants } of [holds, served]) wants.overhears("pencils", "bruno", 100);
  expect(holds.open(105, "kitchen")).toEqual([]);
  expect(holds.open(115, "kitchen")).toEqual(["give/@bruno"]);
  expect(served.open(115, "kitchen")).toEqual([]);
});
test("older recordings keep no wants", () => {
  expect([rulesOf(51).wants, rulesOf(47).wants, rulesOf(53).wants]).toEqual([false, false, true]);
});
