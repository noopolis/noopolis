import { expect, test } from "vitest";
import { personalMemory } from "./personal-facts.ts";
import { flat } from "./personal-flat-fixture.ts";
import { FAMILIES, family, parse, render, type Asks } from "./personal-talk-lines.ts";
import { hashedNear } from "./personal-talk-near.ts";
import { agrees, plainAct, spokenHour, spokenPlace } from "./personal-talk-spoken.ts";
import { TALK_DEFAULT, talkMemory, type TalkFact, type TalkOther, type TalkSelf } from "./personal-talk.ts";

const me = (more: Partial<TalkSelf> = {}): TalkSelf => ({ now: 100, manner: "casual", playful: false, sociability: .6, openness: .6, company: .6, hunger: .2, tiredness: .2, thirst: .2,
  busy: false, facts: [], clauses: [], ...more });
const rosa: TalkOther = { id: "r", name: "Rosa", relation: "friend", warmth: .8 }, bea: TalkOther = { id: "b", name: "Bea", relation: "partner", warmth: .8 };

test("a place, an hour, a piece of work and a dish are said as at home", () => {
  expect(spokenPlace({ id: "dia", name: "Día supermarket", kind: "shop" }, "h")).toEqual({ place: "the shop" });
  expect(spokenPlace({ id: "f4", name: "Rosa’s flat", kind: "home" }, "h")).toEqual({ place: "Rosa's", whose: "Rosa" });
  expect(spokenPlace({ id: "v", name: "Vega family", kind: "home" }, "h")).toEqual({ place: "the Vegas" });
  expect(spokenPlace({ id: "s", name: "Colegio Mariano Moreno", kind: "work" }, "h")).toEqual({ place: "school" });
  expect(spokenPlace({ id: "w", name: "Taller Sosa", kind: "work" }, "h")).toEqual({ place: "work" });
  expect(spokenPlace({ id: "h", name: "Nico’s flat", kind: "home" }, "h")).toBeUndefined();
  expect([569, 575, 635, 655, 900, 765].map(spokenHour)).toEqual(["half past nine", "half past nine", "half past ten", "eleven", "three", "quarter to one"]);
  expect(["write to her", "soak my swollen feet", "play something if nobody has booked it", "bring my broken mixer back to life"].map(plainAct)).toEqual([true, true, false, false]);
  expect(["Try this {item}.", "There's {item}. Want some?", "The {item} is ready.", "Have some {item}!"].map(f => agrees(f, "vegetables"))).toEqual([false, true, false, true]);
  expect(["Try this {item}.", "These {item} are good.", "The {item} is ready."].map(f => agrees(f, "mate"))).toEqual([true, false, true]);
});

test("a child has own wordings under the rule, and the old ones without it", () => {
  expect(render("ack.care", {}, { manner: "young", spoken: true })).toEqual(["Okay, bye!", "Bye! See you later!", "See you!"]);
  expect(render("ack.care", {}, { manner: "young" })).toEqual(family("ack.care").forms);
  expect(render("need.hungry", {}, { manner: "young", spoken: true })).toEqual(["I'm hungry!", "I'm getting hungry."]);
  expect(render("offer.food", { item: "vegetables" }, { own: { "offer.food": { known: ["Try this {item}.", "Some {item}?"] } }, spoken: true })).toEqual(["Some vegetables?"]);
  expect(render("offer.food", { item: "vegetables" }, { own: { "offer.food": { known: ["Try this {item}."] } } })).toEqual(["Try this vegetables."]);
});

/** What also answers a kind of question, besides the lines that are made as its answer. */
const ALSO: Partial<Record<Asks, readonly string[]>> = { day: ["plan", "goal"], doing: ["goal.now"], progress: ["done", "goal.now"] };

test("every kind of question has an answer of its kind, and an answer is read as that kind", () => {
  const asked = new Set(FAMILIES.flatMap(f => f.asks ?? [])), answered = new Set(FAMILIES.flatMap(f => f.answers ?? []));
  expect([...asked].sort()).toEqual([...answered].sort());
  // What I can answer from my own facts, for every kind of question of the table.
  const facts: TalkFact[] = [{ id: "doing/paint", kind: "doing", source: "done", at: 0, proof: "", action: "paint", progress: .5 }, { id: "plan/x", kind: "plan", source: "planned", at: 0, proof: "", place: "the shop", time: "nine", dueSec: 3000 },
    { id: "ate/1", kind: "ate", source: "done", at: 0, proof: "" }];
  const misfits: string[] = [];
  for (const fam of FAMILIES.filter(f => f.asks && f.asks !== "worry")) {
    const memory = talkMemory(TALK_DEFAULT, hashedNear()), text = render(fam.id, { item: "mate", place: "the shop" })[0]!;
    const replies = memory.propose(me({ facts, spoken: true, habit: "mate" }), [bea], { line: "q", text, from: "b", at: 100 }).filter(c => !c.nod);
    expect(replies.length, text).toBeGreaterThan(0);
    for (const c of replies) if (!(family(c.family).answers === fam.asks || ALSO[fam.asks!]?.includes(c.family))) misfits.push(text + " -> " + c.family + ": " + c.lines[0]);
  }
  expect(misfits).toEqual([]);
});

test("no progress question right after an intention, and the owner of a home hears your place", () => {
  const goal = { line: "g", text: "I still have to fix the hinge.", from: "b", at: 100 };
  const asks = (spoken: boolean) => talkMemory(TALK_DEFAULT, hashedNear()).propose(me({ spoken }), [bea], goal).some(c => c.family === "ask.goal");
  expect([asks(false), asks(true)]).toEqual([true, false]);
  const plan: TalkFact = { id: "plan/f4", kind: "plan", source: "planned", at: 0, proof: "", place: "Rosa's", whose: "Rosa", time: "three", dueSec: 200 };
  const soon = (o: TalkOther) => talkMemory(TALK_DEFAULT, hashedNear()).propose(me({ facts: [plan], spoken: true }), [o]).find(c => c.family === "plan.soon")!.lines[0]!;
  expect(parse(soon(rosa))?.slots.place).toBe("your place");
  expect(parse(soon(bea))?.slots.place).toBe("Rosa's");
});

test("an answer in a talk is no call for help", () => {
  const call = (rules?: 39 | 46) => {
    const m = flat({ ties: [{ other: "ben", strength: 5, type: "friend" }] }, {}, true, rules), w = m.world, now = w.seconds();
    m.tasks.start({ agent: "ana", place: "flat", room: "kitchen", taskId: "a", prop: "book", action: "read", startedSec: now - 30, durationSec: 300 });
    w.of("ana").heard.push({ line: "l", band: "clear", called: true, read: false, place: "flat", spot: "kitchen", who: "Ben", speaker: "Ben", minute: 540, text: "Nothing on right now.", untilSec: now });
    return personalMemory(m.agents[0]!, "small", true).observe(w, m.view, undefined).call?.urgency;
  };
  expect([call(46), call(39), call()]).toEqual(["urgent", undefined, undefined]);
});
