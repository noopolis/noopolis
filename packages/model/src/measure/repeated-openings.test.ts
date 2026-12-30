import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { openingReuse } from "./repeated-openings.ts";

const ask = { speaker: "m", room: "home", listener: "j", start: 0, text: "We left the parcel. How’s Inés?" };
const repeat = { ...ask, room: "stairs", start: 760, text: "Yes, thanks. How is Inés doing today?" };

it("follows short questions across changes of place and topic without equating one shared noun or changing participants", () => {
  expect(openingReuse([ask, { ...ask, start: 100, text: "Did the bus come?" }, repeat])).toMatchObject({
    questions: 3, greetings: 0, rows: [{ kind: "question", first: ask, next: repeat }] });
  for (const change of [{ start: 3601 }, { start: 0 }, { speaker: "x" }, { listener: "x" },
    { text: "Where is Inés?" }, { text: "How is Inés doing at school?" }, { text: "How’s Inés." }, { text: "How’s Juan?" }]) {
    expect(openingReuse([ask, { ...repeat, ...change }]).rows).toEqual([]);
  }
  expect(openingReuse([{ ...ask, text: "Milk?" }, { ...repeat, text: "Milk?" }]).questions).toBe(0);
});

it("preserves distinct greetings and questions, including with no addressee in a reference recording", () => {
  const a = { speaker: "s", text: "Good morning! Where is he? Where is he?", start: 3, room: "one" };
  const b = { ...a, text: "Morning. Where is he?", start: 3603 };
  const c = { ...b, text: "Morning. Where is he?", start: 3604 };
  const observed = openingReuse([a, b, c]);
  expect(observed.rows.map(r => [r.kind, r.first.start])).toEqual([["greeting", 3], ["question", 3], ["greeting", 3603], ["question", 3603]]);
  expect(openingReuse([{ ...a, text: "This morning." }, b]).rows).toEqual([]);
  expect(openingReuse([{ ...a, text: "¡Hola! ¿Cómo estás?" }, { ...b, text: "Hola. ¿Cómo estás?" }]).rows).toHaveLength(2);
});

const response = "She is still making tea.";
const fragment = "She ... making tea.";
const askEvent = { kind: "say", tick: 0, agent: "m", to: "j", line: "q", text: ask.text, place: "house", room: "one", estimatedSpeechSec: 2 };
const question = [
  askEvent,
  { kind: "heard", tick: 2, line: "q", agent: "j", as: "M", band: "clear" },
  { kind: "wake", tick: 3, agent: "j", place: "house", room: "one", heardLines: ["q"], text: "M said: “" + ask.text + "”" },
];
const answer = { ...askEvent, tick: 4, line: "a", agent: "j", to: "m", text: response };
const delivery = { kind: "heard", tick: 6, line: "a", agent: "m", as: "J", band: "partial", text: fragment };
const seen = { kind: "wake", tick: 7, agent: "m", heardLines: ["a"], text: "PRIVATE\nJ (partly heard) said: “" + fragment + "”" };
const again = { ...askEvent, place: "street", tick: 760, line: "q2", text: repeat.text };
const trace = (...rows: Record<string, unknown>[]) =>
  buildBehaviorTrace({ worldEvents: rows, durationSec: 800, simSecondsPerTick: 1 });
const review = (...rows: Record<string, unknown>[]) => auditBehavior(trace(...rows)).conversation.repeatedOpenings.rows[0];

it("separates verified fragments from the full line, absence of a later receipt and a failure to verify", () => {
  const t = trace(...question, answer, delivery, seen, again);
  expect(auditBehavior(t).conversation.repeatedOpenings.rows).toMatchObject([{ first: "q", next: "q2", firstAt: "00:00:00",
    opening: { band: "clear", shown: "00:00:03" }, repeat: { shown: null },
    reply: { line: "a", at: "00:00:04", band: "partial", shown: "00:00:07", shownWords: 3, spokenWords: 5 } }]);
  const pairs = observerTimeline(t).pairs.filter(p => p.label.includes("repeated a question"));
  expect(pairs).toMatchObject([{ label: expect.stringContaining("shown 3/5 words") }]);
  expect(JSON.stringify(pairs)).not.toMatch(/PRIVATE|making tea/);
  for (const rest of [[delivery, again], [delivery, { ...seen, text: "invented" }, again], [delivery, again, { ...seen, tick: 760 }],
    [{ ...delivery, text: "a different reply" }, seen, again]]) {
    expect(review(...question, answer, ...rest)?.reply).toMatchObject({ shown: null, shownWords: null });
  }
});

it("does not assign a response without the right speaker, address and verified input available in time", () => {
  for (const change of [{ agent: "k" }, { to: "other" }, { tick: 31 }]) {
    expect(review(...question, { ...answer, ...change }, again)?.reply).toBeNull();
  }
  expect(review(askEvent, answer, delivery, seen, again)?.reply).toBeNull();
  expect(review(...question, answer, delivery, seen, again, { ...answer, tick: 780 })?.reply).toBeNull();
});

it("distinguishes an intact repeated question from a fragment with the same word count and no identified speaker", () => {
  const check = (text: string) => review(...question, answer, { ...delivery, as: "someone" },
    { ...seen, text: "someone (partly heard) said: “" + fragment + "”" }, again,
    { ...delivery, tick: 762, line: "q2", agent: "j", as: "someone", text },
    { ...seen, tick: 763, agent: "j", heardLines: ["q2"], text: "someone (partly heard) said: “" + text + "”" });
  const intact = check("... thanks. How is Inés doing today?");
  const missing = check("Yes, thanks. How is ... doing today?");
  expect(intact?.opening).toMatchObject({ formShown: true, as: "M" });
  expect(intact?.repeat).toMatchObject({ formShown: true, as: "someone", shownWords: 6 });
  expect(missing?.repeat).toMatchObject({ formShown: false, as: "someone", shownWords: 6 });
  expect(missing?.reply?.as).toBe("someone");
  expect(review(...question, again)?.repeat.formShown).toBeNull();
});

it("does not substitute an unrelated question that remained in the same utterance", () => {
  const text = "How is ... Can you hear me?";
  const row = review(...question, { ...again, text: "How is Inés? Can you hear me?" },
    { ...delivery, tick: 762, line: "q2", agent: "j", as: "M", text },
    { ...seen, tick: 763, agent: "j", heardLines: ["q2"], text: "M (partly heard) said: “" + text + "”" });
  expect(row?.repeat.formShown).toBe(false);
});
