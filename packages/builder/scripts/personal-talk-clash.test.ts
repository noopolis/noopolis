import { expect, test } from "vitest";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { hashedNear } from "./personal-talk-near.ts";
import { talkWorld } from "./personal-talk-world.ts";
import { TALK_DEFAULT, talkMemory, type TalkOther, type TalkSelf } from "./personal-talk.ts";
import { speechDelivery, spokenSoFar } from "./society-speech-delivery.ts";
import type { AgentState, HeardLine } from "./society-world-types.ts";
import type { World } from "./society-world.ts";

const me = (more: Partial<TalkSelf> = {}): TalkSelf => ({ now: 100, manner: "casual", playful: false, sociability: .6, openness: .6, company: .6, hunger: .2, tiredness: .2, thirst: .2,
  busy: false, facts: [], clauses: [], ...more });
const bea: TalkOther = { id: "b", name: "Bea", relation: "partner", warmth: .8 };

test("a line that is broken off was never said: it can be said again", () => {
  const memory = talkMemory(TALK_DEFAULT, hashedNear()), self = me({ day: true, facts: [{ id: "doing/paint", kind: "doing", source: "done", at: 0, proof: "", action: "paint" }] });
  const told = () => memory.propose(self, [bea]).find(c => c.family === "doing")!.reasons.some(r => r.fact === "already told Bea");
  const first = memory.propose(self, [bea]).find(c => c.family === "doing")!;
  memory.said(first, first.lines[0]!, 100);
  expect([told(), memory.lastOwn()?.at, memory.recent().length]).toEqual([true, 100, 1]);
  memory.unsay();
  expect([told(), memory.lastOwn(), memory.recent().length]).toEqual([false, undefined, 0]);
  // Only the last line can be taken back, and only once.
  memory.said(first, first.lines[0]!, 100);
  memory.unsay();
  memory.unsay();
  expect(told()).toBe(false);
});

test("the one who breaks off has said the first words, and each listener gets only those", () => {
  expect(spokenSoFar("I was thinking about the old boat again", 10, 18, 14)).toBe("I was thinking about");
  const view = { minute: 0, tick: 10, simSecondsPerTick: 1, simTimeSec: 10 } as WorldView, log: Record<string, unknown>[] = [];
  const speech = speechDelivery(view, (kind, row) => log.push({ kind, ...row }), () => {}), listener = { heard: [] as HeardLine[] } as AgentState;
  const line = (id: string, text: string, startedSec: number, untilSec: number): HeardLine => ({ line: id, band: "clear", called: true, read: false, place: "flat", who: "Ana", speaker: "Ana", minute: 0, text, startedSec, untilSec });
  speech.receive({ id: "b", listener, line: line("l1", "I was thinking about the old boat again", 10, 18), voiceOnly: false, inRange: () => true });
  view.simTimeSec = 14;
  expect(speech.voices("b")).toEqual([{ speaker: "Ana", started: 10 }]);
  expect(speech.cut("l1", "I was thinking about the old boat again", 18)).toBe("I was thinking about ...");
  expect(listener.heard.map(h => [h.band, h.text])).toEqual([["partial", "I was thinking about ..."]]);
  // Somebody who decides in this same second still counts this voice as one that began with the own.
  expect(speech.voices("b")).toEqual([{ id: "b", speaker: "Ana", started: 10, at: 14 }]);
  expect(speech.inProgress("b")).toEqual([]);
  view.simTimeSec = 15;
  expect(speech.voices("b")).toEqual([]);
});

test("to break off is the person's own choice, from the own nature and the chance of the moment", () => {
  const spec = { id: "a", name: "Ana Paz", home: "flat", ties: [{ other: "b", strength: 5, type: "partner" }] } as unknown as AgentMindSpec;
  const decide = (sociability: number, draw: number, voices: { speaker: string; started: number }[], at = 100) => {
    const talk = talkWorld(spec, TALK_DEFAULT, () => draw), world = { nameOf: () => "Bea", speech: { voices: () => voices }, changes: { talk: ["talk"] } } as unknown as World;
    const c = talk.memory.propose(me({ sociability, facts: [{ id: "doing/paint", kind: "doing", source: "done", at: 0, proof: "", action: "paint" }] }), [bea]).find(x => x.family === "doing")!;
    talk.memory.said(c, c.lines[0]!, at);
    return talk.clash(world, 101, sociability);
  };
  const both = [{ speaker: "Bea", started: 100 }];
  expect(decide(.5, .5, [])).toBeUndefined();
  expect(decide(.5, .5, [{ speaker: "Bea", started: 90 }])).toBeUndefined();
  expect(decide(.2, .5, both)).toMatchObject({ to: "b", stop: true });
  expect(decide(.8, .5, both)).toMatchObject({ stop: false });
  expect(decide(.5, .9, both)?.stop).toBe(true);
  expect(decide(.5, .1, both)?.reasons.map(r => r.fact)).toEqual(["we began to speak in the same moment", "I let others speak first", "I like to have my say", "the mood of the moment"]);
});

test("under \"an answer answers\" a question that waits for my answer comes before what I proposed", () => {
  const spec = { id: "a", name: "Ana", goal: "", home: "flat" } as AgentMindSpec, rule = ["talk", "an answer answers"] as const;
  const legal = (rules: readonly ("talk" | "an answer answers")[], asked: boolean) => {
    const chat = talkWorld(spec), options = [{ verb: "use", params: { thing: "kettle", action: "make coffee" }, goal: "drink", drive: "comfort", finish: true },
      ...(asked ? [{ verb: "say", params: { to: "@bea" }, goal: "talk/answer", drive: "company", finish: true, talk: [{ fact: "asked a question", points: 9 }] }] : [])] as Parameters<typeof chat.follow>[0];
    chat.see(100, "flat", [], rules);
    chat.memory.said({ listener: "b", family: "together.drink", move: "together", subject: "drink", slots: { item: "coffee" }, lines: [], key: "k", sources: ["needed"], reasons: [], score: 0, invites: "drink" }, "Shall I make some coffee?", 100);
    chat.follow(options, 105, "kitchen", ["kitchen"], true);
    return options[0]!.because?.points;
  };
  expect([legal(rule, false), legal(rule, true), legal(["talk"], true)]).toEqual([5, undefined, 5]);
});
