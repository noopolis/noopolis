import { expect, test } from "vitest";
import { hashedNear } from "./personal-talk-near.ts";
import { TALK_DEFAULT, talkMemory, type Candidate, type TalkFact, type TalkOther, type TalkSelf } from "./personal-talk.ts";

const me = (more: Partial<TalkSelf> = {}): TalkSelf => ({ now: 100, manner: "casual", playful: false, sociability: .6, openness: .6, company: .6, hunger: .2, tiredness: .2, thirst: .2,
  busy: false, facts: [], clauses: [], ...more });
const bea = (action?: string, taskId = "t1"): TalkOther => ({ id: "b", name: "Bea", relation: "partner", warmth: .8, ...(action && { seen: { action, taskId } }) });
const doing = (action: string, progress = .5): TalkFact => ({ id: "doing/" + action, kind: "doing", source: "done", at: 0, proof: "my current task", action, progress });
const told = (c?: Candidate) => c?.reasons.some(r => r.fact === "already told Bea");
const pick = (list: Candidate[], family: string) => list.find(c => c.family === family && !c.nod);

test("with the memory of the day a told thing does not come back after four hours, and more of the same is worth less", () => {
  for (const day of [false, true]) {
    const memory = talkMemory(TALK_DEFAULT, hashedNear()), first = pick(memory.propose(me({ day, facts: [doing("paint")] }), [bea()]), "doing")!;
    memory.said(first, first.lines[0]!, 100);
    expect(told(pick(memory.propose(me({ day, now: 18000, facts: [doing("paint")] }), [bea()]), "doing"))).toBe(day);
    const other = pick(memory.propose(me({ day, now: 18000, facts: [doing("knit")] }), [bea()]), "doing")!;
    expect(told(other)).toBe(false);
    expect(other.reasons.find(r => r.fact === "said the like to Bea today")?.points).toBe(day ? -1.1 : undefined);
  }
});

test("a worn line gives way to silence, and to everybody's words only when a question waits", () => {
  const own = { "ask.work": { close: ["How far?"] }, "ans.mid": { close: ["In the middle!"] } };
  for (const day of [false, true]) {
    const memory = talkMemory(TALK_DEFAULT, hashedNear()), ask = pick(memory.propose(me({ day, own }), [bea("paint")]), "ask.work")!;
    expect(ask.lines).toEqual(["How far?"]);
    memory.said(ask, "How far?", 100);
    // Another piece of work is a new reason to ask. The only own question is worn out for this listener today.
    expect(pick(memory.propose(me({ day, own, now: 9000 }), [bea("knit")]), "ask.work")?.lines).toEqual(day ? undefined : ["How far?"]);
    const answer = (line: string, now: number) => pick(memory.propose(me({ day, own, now, facts: [doing("paint")] }), [bea()], { line, text: "How's the work?", from: "b", at: now }), "ans.mid")!;
    const one = answer("l1", 9100);
    expect(one.lines).toEqual(["In the middle!"]);
    memory.said(one, "In the middle!", 9100);
    // Without the memory of the day the one own answer can not come twice in a row, and the question stays open.
    const two = answer("l2", 9200) as Candidate | undefined;
    expect(two?.lines.includes("In the middle!")).toBe(day ? false : undefined);
    expect(two?.lines.length ?? 0).toBe(day ? 4 : 0);
  }
});

test("a short reaction may come again, and worn comfort gives way to it", () => {
  const memory = talkMemory(TALK_DEFAULT, hashedNear()), own = { ack: { close: ["Mm."] }, "ack.nice": { close: ["Oh, lovely!"] } };
  const praise = (line: string, now: number) => memory.propose(me({ day: true, own, now, voice: "ana" }), [bea()], { line, text: "I cooked lentils.", from: "b", at: now }).filter(c => c.move === "ack" && !c.nod);
  const nice = praise("n1", 50);
  expect(nice.map(c => [c.family, c.lines])).toEqual([["ack.nice", ["Oh, lovely!"]]]);
  memory.said(nice[0]!, "Oh, lovely!", 50);
  expect(praise("n2", 8000).map(c => c.family)).toEqual(["ack"]);
  const react = (line: string, now: number) => pick(memory.propose(me({ day: true, own, now, voice: "ana" }), [bea()], { line, text: "I'm drawing.", from: "b", at: now }), "ack")!;
  const one = react("l1", 100);
  memory.said(one, "Mm.", 100);
  memory.said(one, one.lines.find(l => l !== "Mm.")!, 200);
  expect(react("l2", 9000).lines).toContain("Mm.");
});

test("somebody who said no to my joining in is not asked again that day", () => {
  for (const day of [false, true]) {
    const memory = talkMemory(TALK_DEFAULT, hashedNear()), join = pick(memory.propose(me({ day }), [bea("watch")]), "together.watch")!;
    memory.said(join, join.lines[0]!, 100);
    memory.hear({ line: "l1", text: "You go ahead.", from: "b", at: 110 }, 110);
    expect(!!pick(memory.propose(me({ day, now: 9000 }), [bea("watch", "t2")]), "together.watch")).toBe(!day);
  }
});
