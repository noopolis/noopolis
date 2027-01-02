import { expect, test } from "vitest";
import { causesHold, talkRelation, writtenOf, type Moment } from "./personal-talk-fit.ts";
import { FAMILIES, FITTING, parse, parseFitting } from "./personal-talk-lines.ts";
import { hashedNear } from "./personal-talk-near.ts";
import { checkVoice, voiceReader, voiceSubjects, type VoiceSheet } from "./personal-talk-voice.ts";
import { TALK_DEFAULT, talkMemory, type TalkOther, type TalkSelf } from "./personal-talk.ts";

// Bruno opens, his mother answers. Each has an own sheet; the written chain is opening, reply, next line.
const brunoRaw = { form: "voice-1", person: "bruno", age: 9, subjects: [
  { part: "aims", quote: "Build the cardboard garage with Dad", knows: ["vale"], later: { close: ["Can we do the garage now? Can we?", "Is the lift going up yet?", "Where does the lift go?", "The garage needs a door."] } },
  { part: "worries", quote: "He got three out of ten in a mathematics test", not_to: ["vale"], first: { close: ["I got three on math."] } },
  { part: "mind", quote: "He ripped his page", first: { close: ["I ripped my page doing a face.", "Cars or faces, which is harder?"] } },
], moves: { comfort: { close: ["Does it hurt a lot?"] } },
  kinds: { "Can we do the garage now? Can we?": "request", "Is the lift going up yet?": "yes_no", "Where does the lift go?": "open", "The garage needs a door.": "statement", "I ripped my page doing a face.": "trouble",
    "Cars or faces, which is harder?": "choice", "Does it hurt a lot?": "yes_no", "No such line.": "news" },
  causes: { "Can we do the garage now? Can we?": ["any"], "Is the lift going up yet?": ["knows"], "Where does the lift go?": ["speaker:build"], "The garage needs a door.": ["follow"], "I ripped my page doing a face.": ["speaker:draw"] },
  next: [{ to: "vale", own: "Can we do the garage now? Can we?", reply: "Whose turn is it to cut?", line: "Mine! Dad did the last one." }, { to: "vale", own: "Can we do the garage now? Can we?", reply: "Soon.", line: null }, { to: "vale", own: "Can we do the garage now? Can we?", reply: "After I finish this, love.", line: "When is that?" },
    { to: "vale", own: "Is the lift going up yet?", reply: "Not yet.", line: "I hid the mathematics test." }] };
const valeRaw = { form: "voice-1", person: "vale", age: 40, subjects: [], moves: {},
  replies: [{ from: "bruno", heard: "Can we do the garage now? Can we?", willing: "Whose turn is it to cut?", short: "Soon.", not_now: "After I finish this, love." }, { from: "bruno", heard: "Is the lift going up yet?", short: "Not yet." }] };
const left: string[] = [], check = (raw: object) => { const c = checkVoice(raw); left.push(...c.left.map(l => l.where + ": " + l.why)); return c.sheet as VoiceSheet; };
const bruno = check(brunoRaw), vale = check(valeRaw), sheets = [bruno, vale], reader = voiceReader(sheets);

const mom: TalkOther = { id: "vale", name: "Valeria", relation: "parent", warmth: .9 }, son: TalkOther = { id: "bruno", name: "Bruno", relation: "child", warmth: .9 };
const moment: Moment = { knows: false, back: false, leaving: false, minute: 600 };
const me = (sheet: VoiceSheet, more: Partial<TalkSelf> = {}, m: Partial<Moment> = {}): TalkSelf => ({ now: 100, manner: "direct", playful: false, sociability: .5, openness: .5, company: .5, hunger: .2, tiredness: .2, thirst: .2, busy: false, facts: [],
  clauses: [], sheetOnly: true, day: true, spoken: true, subjects: voiceSubjects(sheet), fits: true, written: writtenOf(sheet, () => ({ ...moment, ...m })), ...more });
const memoryOf = (sheet: VoiceSheet, fits = true) => { const written = writtenOf(sheet, () => moment); return talkMemory(TALK_DEFAULT, hashedNear(), (text, asked) => reader.read(text, asked, fits), (from, own, reply) => fits ? written.next(from, own, reply)?.way : undefined); };
/** What this person could answer to a line of the other: the words, and "(nod)" for a nod. */
function answers(sheet: VoiceSheet, from: TalkOther, text: string, self: Partial<TalkSelf> = {}, fits = true) {
  const memory = memoryOf(sheet, fits), pending = { line: "l1", text, from: from.id, at: 99 };
  memory.hear(pending, 100);
  return memory.propose(me(sheet, { ...self, ...(!fits && { fits: false, written: undefined }) }), [from], pending).map(c => c.nod ? "(nod)" : c.family + ": " + c.lines.join(" / "));
}

test("the check keeps the parts of the rule, names what does not hold, and refuses a written line that gives away what is hidden from its hearer", () => {
  expect(left).toEqual(["kinds: no such line in this sheet", "next: gives away what is hidden from vale"]);
  expect(bruno.kinds?.["Where does the lift go?"]).toBe("open");
  // The line that names the hidden test is gone, and the chain ends there without a word.
  expect(bruno.next?.at(-1)).toEqual({ to: "vale", own: "Is the lift going up yet?", reply: "Not yet.", line: null });
  expect(JSON.stringify(checkVoice(bruno).sheet)).toBe(JSON.stringify(bruno));
  expect(checkVoice({ ...valeRaw, replies: [{ from: "bruno", heard: "x", willing: "Back at 9." }], causes: {} }).left.map(l => l.why)).toEqual(["not a line without a number"]);
});

test("a plain answer of the rule is no line of the older table, and each is read back as itself", () => {
  for (const fam of FITTING) for (const form of [...fam.forms, ...fam.child ?? []]) {
    expect([form, parse(form)?.family.id]).toEqual([form, undefined]);
    expect(parseFitting(form)?.family.id).toBe(fam.id);
  }
  expect(FAMILIES.some(f => FITTING.some(x => x.id === f.id))).toBe(false);
  // Without the rule these words mean nothing, and a sheet line has no kind.
  expect(reader.read("I don't know.")).toBeUndefined();
  expect(reader.read("I don't know.", undefined, true)?.family.id).toBe("ans.none");
  expect([reader.read("Where does the lift go?")?.kind, reader.read("Where does the lift go?", undefined, true)?.kind]).toEqual([undefined, "open"]);
  expect([reader.read("Whose turn is it to cut?")?.family.id, reader.read("Whose turn is it to cut?", undefined, true)?.family.id]).toEqual([undefined, "own.reply"]);
  // A written "not now" and the plain one put a request off, whatever their words. A willing or a short reply does not.
  expect(["After I finish this, love.", "Not right now.", "We'll see.", "Soon.", "Whose turn is it to cut?", "Not now, thanks."].map(reader.postpones)).toEqual([true, true, true, false, false, false]);
});

test("a heard line with an own written reply gets only that: willing, short or not now, by the listener's own state", () => {
  const free = answers(vale, son, "Can we do the garage now? Can we?");
  expect(free).toEqual(expect.arrayContaining(["own.willing: Whose turn is it to cut?", "own.short: Soon.", "own.later: After I finish this, love."]));
  expect(free).toHaveLength(3);
  const score = (self: Partial<TalkSelf>) => { const m = memoryOf(vale), pending = { line: "l1", text: "Can we do the garage now? Can we?", from: "bruno", at: 99 }; m.hear(pending, 100); return Object.fromEntries(m.propose(me(vale, self), [son], pending).map(c => [c.family, c.score])); };
  const idle = score({ company: .8 }), busy = score({ busy: true, tiredness: .8, company: .1 });
  expect(idle["own.willing"]).toBeGreaterThan(idle["own.later"]!);
  expect(busy["own.later"]).toBeGreaterThan(busy["own.willing"]!);
  // Without the rule the written reply lies unread: the general reply and the nod are back.
  expect(answers(vale, son, "Can we do the garage now? Can we?", {}, false)).toContain("(nod)");
});

test("the opener answers a written reply with the own written next line, and the listener then closes or nods", () => {
  const opener = memoryOf(bruno), first = opener.propose(me(bruno), [mom]).find(c => c.lines.includes("Can we do the garage now? Can we?"))!;
  opener.said(first, "Can we do the garage now? Can we?", 100);
  const reply = (text: string) => { const pending = { line: "l2", text, from: "vale", at: 104 }; opener.hear(pending, 105); return opener.propose(me(bruno, { now: 105 }), [mom], pending).map(c => c.nod ? "(nod)" : c.family + ": " + c.lines.join(" / ")); };
  expect(reply("Whose turn is it to cut?")).toEqual(["own.answer: Mine! Dad did the last one."]);
  // "Soon." needs no more, and nothing general comes in its place.
  expect(reply("Soon.")).toEqual([]);
  // A question that I have no line for still gets a plain word.
  opener.said(opener.propose(me(bruno, {}, { knows: true }), [mom]).find(c => c.lines.includes("Is the lift going up yet?"))!, "Is the lift going up yet?", 300);
  expect(bruno.next?.some(n => n.reply === "Not yet." && n.line === null)).toBe(true);
  const asked = { line: "l9", text: "Whose turn is it to cut?", from: "vale", at: 304 };
  opener.hear(asked, 305);
  expect(opener.propose(me(bruno, { now: 305 }), [mom], asked).map(c => c.family)).toEqual(["ans.none"]);
  // The listener asked, hears the answer, and closes with a short word or a nod. After "Soon." the next line is the end.
  const listener = (mine: string, family: string, then: string) => {
    const m = memoryOf(vale), heard = { line: "l1", text: "Can we do the garage now? Can we?", from: "bruno", at: 99 };
    m.hear(heard, 100);
    m.said(m.propose(me(vale), [son], heard).find(c => c.family === family)!, mine, 102);
    const next = { line: "l3", text: then, from: "bruno", at: 106 };
    m.hear(next, 107);
    return m.propose(me(vale, { now: 107 }), [son], next).map(c => c.nod ? "(nod)" : c.family);
  };
  expect(listener("Whose turn is it to cut?", "own.willing", "Mine! Dad did the last one.").sort()).toEqual(["(nod)", "ack"]);
  expect(listener("Soon.", "own.short", "The garage needs a door.")).toEqual([]);
  // A closing word of the other is the end, also for somebody who had asked.
  expect(listener("Whose turn is it to cut?", "own.willing", "Okay.")).toEqual([]);
  // A next line that is itself a question gets a plain word, not silence.
  expect(listener("After I finish this, love.", "own.later", "When is that?")).toEqual(["ans.none"]);
  // "Whose turn is it to cut?" / "Not sure.": an answer that says nothing gets no nod and no word, though I had asked.
  expect(listener("Whose turn is it to cut?", "own.willing", "Not sure.")).toEqual([]);
});

test("without a written reply the kind of the line decides, and a nod answers only news or a statement, at once", () => {
  const to = (text: string) => answers(vale, son, text).map(a => a.split(":")[0]).sort();
  expect(to("Where does the lift go?")).toEqual(["ans.none"]);
  expect(to("Cars or faces, which is harder?")).toEqual(["ans.choice"]);
  expect(to("I ripped my page doing a face.")).toEqual(["ack.worry"]);
  expect(to("The garage needs a door.")).toContain("(nod)");
  // Three seconds after the line a nod is late: then nothing is better.
  const late = (() => { const m = memoryOf(vale), p = { line: "l1", text: "The garage needs a door.", from: "bruno", at: 99 }; m.hear(p, 104); return m.propose(me(vale, { now: 104 }), [son], p).some(c => c.nod); })();
  expect(late).toBe(false);
  // Bruno hears his mother's line kinds the same way. A yes or no question gets an honest short word, and no nod: a nod would be a yes.
  const valeAsks = check({ ...valeRaw, subjects: [{ part: "mind", quote: "the class", first: { close: ["Did the class write back?", "Hands first."] } }], kinds: { "Did the class write back?": "yes_no", "Hands first.": "request" } });
  const heard = (text: string) => { const r = voiceReader([bruno, valeAsks]), m = talkMemory(TALK_DEFAULT, hashedNear(), (t, a) => r.read(t, a, true)), p = { line: "l1", text, from: "vale", at: 99 }; m.hear(p, 100); return m.propose(me(bruno), [mom], p).map(c => c.nod ? "(nod)" : c.family).sort(); };
  expect(heard("Did the class write back?")).toEqual(["ans.maybe", "ans.none"]);
  expect(heard("Hands first.")).toEqual(["req.see"]);
  // A plan that ends in a question asks what I want: a plain no, and no nod that would be a yes.
  const leaving = check({ ...valeRaw, moves: { leaving: { close: ["I'm off to {place}! Need anything?"] } }, kinds: { "I'm off to {place}! Need anything?": "yes_no" } });
  const off = (() => { const r = voiceReader([bruno, leaving]), m = talkMemory(TALK_DEFAULT, hashedNear(), (t, a) => r.read(t, a, true)), p = { line: "l1", text: "I'm off to the shop! Need anything?", from: "vale", at: 99 }; m.hear(p, 100); return m.propose(me(bruno), [mom], p).map(c => c.nod ? "(nod)" : c.family); })();
  expect(off).toEqual(["want.no"]);
  // A comfort that is a question asks about the worry. Somebody who told none says so plainly.
  expect(answers(vale, son, "Does it hurt a lot?").map(a => a.split(":")[0])).toEqual(["ans.none"]);
  // Without the rule the open question gets the nod and the comfort of before.
  expect(answers(vale, son, "Where does the lift go?", {}, false)).toContain("(nod)");
});

test("a line of the sheet opens a talk only while its cause holds, and never for somebody it is not for", () => {
  const opens = (m: Partial<Moment> = {}, fits = true) => memoryOf(bruno, fits).propose(me(bruno, fits ? {} : { fits: false }, m), [mom]).flatMap(c => c.lines).filter(l => Object.keys(bruno.kinds!).includes(l)).sort();
  // The request has "any". The yes or no question needs that she knows the matter. The open question needs cardboard in his hands. "follow" and a line without a cause never open.
  expect(opens()).toEqual(["Can we do the garage now? Can we?"]);
  expect(opens({ knows: true })).toEqual(["Can we do the garage now? Can we?", "Is the lift going up yet?"]);
  expect(opens({ mine: "cut cardboard" })).toEqual(["Can we do the garage now? Can we?", "Where does the lift go?"]);
  expect(opens({ mine: "sketch" })).toContain("I ripped my page doing a face.");
  expect(opens({}, false)).toEqual(expect.arrayContaining(["The garage needs a door.", "Where does the lift go?", "Cars or faces, which is harder?"]));
  expect([causesHold(["evening"], { ...moment, minute: 1260 }), causesHold(["evening"], moment), causesHold(["morning", "listener:cook"], { ...moment, theirs: "cook" }), causesHold(["follow"], moment), causesHold([], moment)]).toEqual([true, false, true, false, false]);
  const notFor = writtenOf({ not_for: { "Hello you.": ["vale"] } }, () => moment);
  expect([notFor.opens("Hello you.", mom), notFor.opens("Hello you.", son)]).toEqual([false, true]);
});

test("no sentence holds the name of a task, and no answer ends in two questions", () => {
  const work = { id: "doing/use laptop", kind: "doing" as const, source: "done" as const, at: 0, proof: "my current task", action: "use laptop", progress: .5 };
  const lines = (fits: boolean, asked?: string) => { const m = memoryOf(vale, fits), p = asked ? { line: "l1", text: asked, from: "bruno", at: 99 } : undefined; if (p) m.hear(p, 100); return m.propose(me(vale, { facts: [work], ...(!fits && { fits: false }) }), [son], p).flatMap(c => c.lines); };
  expect(lines(false).some(l => /working on the laptop/.test(l))).toBe(true);
  expect(lines(true).some(l => /laptop/.test(l))).toBe(false);
  expect(lines(false, "How's it going?").some(l => /laptop/.test(l))).toBe(true);
  expect(lines(true, "How's it going?")).toEqual(expect.arrayContaining(["About halfway."]));
  expect(lines(true, "How's it going?").some(l => /laptop/.test(l))).toBe(false);
});

test("an \"and you?\" behind any line is a question that gets its answer", () => {
  // "I've got to fit in the shop. What about you, love?" answers the question about the day with a plan, and asks back.
  const asker = check({ ...valeRaw, moves: { going: { close: ["I've got to fit in {place}."] }, ask_back: { close: ["What about you, love?"] } } }), r = voiceReader([bruno, asker]);
  const after = (fits: boolean) => {
    const m = talkMemory(TALK_DEFAULT, hashedNear(), (t, a) => r.read(t, a, fits)), self = (now: number) => me(bruno, { now, ...(!fits && { fits: false }) });
    m.said(m.propose(self(100), [mom]).find(c => c.family === "ask.day")!, "What are you doing today?", 100);
    const back = { line: "l2", text: "I've got to fit in the shop. What about you, love?", from: "vale", at: 103 };
    m.hear(back, 104);
    return m.propose(self(104), [mom], back).filter(c => !c.nod).map(c => c.family);
  };
  expect(after(false)).toEqual([]);
  expect(after(true).length).toBeGreaterThan(0);
  expect(after(true).every(f => f === "goal" || f.startsWith("ans.day"))).toBe(true);
});

test("a brother or a sister is close in talk, and every other tie stays what it was", () => {
  expect([talkRelation("familiar", "Is sibling of"), talkRelation("familiar", "Is the sister of"), talkRelation("familiar", "Knows"), talkRelation("familiar", undefined), talkRelation("parent", "Is parent of"), talkRelation("unfamiliar", "brother")])
    .toEqual(["friend", "friend", "familiar", "familiar", "parent", "unfamiliar"]);
});

test("a written reply comes over a scene cut, and a memory saved before this rule still loads", () => {
  const heard = { line: "line-1", text: "Can we do the garage now? Can we?", from: "bruno", at: 99 }, next = { line: "line-3", text: "Mine! Dad did the last one.", from: "bruno", at: 106 };
  const close = (m: ReturnType<typeof memoryOf>) => { m.hear(next, 107); return m.propose(me(vale, { now: 107 }), [son], next).map(c => c.nod ? "(nod)" : c.family).sort(); };
  const before = memoryOf(vale);
  before.hear(heard, 100);
  before.said(before.propose(me(vale), [son], heard).find(c => c.family === "own.willing")!, "Whose turn is it to cut?", 102);
  const saved = before.clock.save(), after = memoryOf(vale);
  after.clock.load(saved);
  // She asked before the cut, so after it she still closes his answer as in the uncut day.
  expect([close(after), close(before)]).toEqual([["(nod)", "ack"], ["(nod)", "ack"]]);
  // A memory from before this rule has no part for written replies: it loads, and nothing was written.
  const { fit, ...old } = JSON.parse(saved) as Record<string, string>, plain = memoryOf(vale);
  expect(fit).toContain("bruno");
  plain.clock.load(JSON.stringify(old));
  expect(close(plain)).not.toContain("ack");
});
