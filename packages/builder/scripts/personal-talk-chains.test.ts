import { expect, test } from "vitest";
import { writtenOf } from "./personal-talk-fit.ts";
import { hashedNear } from "./personal-talk-near.ts";
import { checkVoice, voiceReader, type VoiceSheet } from "./personal-talk-voice.ts";
import { talkWorld, type TalkContext } from "./personal-talk-world.ts";
import { TALK_DEFAULT, talkMemory, type TalkFact, type TalkOther, type TalkSelf } from "./personal-talk.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { Option, Speech } from "./personal-types.ts";
import type { World } from "./society-world.ts";

// Ana and Bea live together. Each sheet holds the written chains of the moves: Ana's openings with her next lines, Bea's replies.
const OFFER = "There's {thing} ready. Want some?", READ = "What are you reading?", THING = "Have you seen the {thing}?";
const anaRaw = { form: "voice-1", person: "a", subjects: [], moves: { offer: { close: ["Have some {item}, go on."] }, ask_day: { close: ["What's the day got for you?"] } },
  chains: [{ to: "b", move: "offer_drink", line: OFFER }, { to: "b", move: "ask_act/read", line: READ }, { to: "b", move: "morning", line: "Morning, you." }, { to: "b", move: "bye", line: "Right, I'm off." },
    { to: "b", move: "ask_thing", line: THING }, { to: "b", move: "back_home", line: "Hi, I'm home." }, { to: "b", move: "fly", line: "Up we go." }, { to: "b", move: "leaving", line: "Back at 9." }],
  next: [{ to: "b", own: OFFER, reply: "Yes, {thing} sounds good.", way: "yes", line: "It's on the counter." }, { to: "b", own: OFFER, reply: "Not for me.", way: "no", line: null },
    { to: "b", own: THING, reply: "Try the {room}.", way: "place", line: "The {room}. Right." }],
  moments: { "till.greet/customer": { stranger: ["Hello."], known: ["Morning. All well?"], close: ["Hey, you."], waiting: ["Hi."] }, "till.pay/customer": { cash: ["Cash, please."], card: ["Card."] }, "till.ask/customer": { any: ["Any {item} at the back?"] },
    "visit.greet/host": { close: ["Come in, come in."] }, "visit.drink/host": { close: ["There's {drink}. Have some."], known: ["Costs 3."] } } };
const beaRaw = { form: "voice-1", person: "b", subjects: [], moves: {},
  replies: [{ from: "a", heard: OFFER, yes: "Yes, {thing} sounds good.", no: "Not for me.", not_now: "Later. I'm in the middle of this." }, { from: "a", heard: READ, willing: "A thriller. It's silly.", short: "A thriller." },
    { from: "a", heard: THING, gives: "Here.", place: "Try the {room}.", none: "No idea.", using: "I'm using them." }, { from: "a", heard: "Morning, you.", short: "Morning." }],
  moments: { "till.greet/seller": { stranger: ["Hello."] }, "till.greet.back/seller": { stranger: ["Hello."] }, "till.total/seller": { price: ["That's {price}."], "no price": ["There's your total."] }, "visit.greet/guest": { close: ["Hello."] } } };
const left: string[] = [], check = (raw: object) => { const c = checkVoice(raw); left.push(...c.left.map(l => l.where + ": " + l.why)); return c.sheet as VoiceSheet; };
const ana = check(anaRaw), bea = check(beaRaw), sheets = [ana, bea], reader = voiceReader(sheets);
const toBea: TalkOther = { id: "b", name: "Bea", relation: "partner", warmth: .8, seen: { action: "read", taskId: "t1" } }, toAna: TalkOther = { id: "a", name: "Ana", relation: "partner", warmth: .8 };
const coffee: TalkFact = { id: "made/coffee/0", kind: "made.drink", source: "done", at: 90, proof: "", item: "coffee" }, hungry: TalkFact = { id: "hungry/0", kind: "hungry", source: "needed", at: 100, proof: "", level: .9 };
const self = (sheet: VoiceSheet, more: Partial<TalkSelf> = {}): TalkSelf => ({ now: 100, manner: "casual", playful: true, sociability: .6, openness: .6, company: .6, hunger: .2, tiredness: .2, thirst: .6, busy: false, facts: [], clauses: [],
  sheetOnly: true, day: true, spoken: true, fits: true, strict: true, written: writtenOf(sheet, () => ({ knows: false, back: false, leaving: false, minute: 600 })), ...more });
const memoryOf = (sheet: VoiceSheet) => { const written = writtenOf(sheet, () => ({ knows: false, back: false, leaving: false, minute: 600 })); return talkMemory(TALK_DEFAULT, hashedNear(), (t, a) => reader.read(t, a, true), (from, own, reply) => written.next(from, own, reply)?.way); };

test("the check keeps the chains and the moments, and leaves out a move that nobody knows and a line with a number", () => {
  expect(left).toEqual(["chains: needs to and a known move", "chains: not a line without a number", "moments/visit.drink/host/known: not a line without a number"]);
  expect(ana.chains).toHaveLength(6);
  expect(JSON.stringify(checkVoice(ana).sheet)).toBe(JSON.stringify(ana));
  // An opening may not hold a word of a matter that is hidden from its hearer. The hearer's own name is no such word.
  const hides = checkVoice({ form: "voice-1", person: "c", moves: {}, subjects: [{ part: "mind", quote: "Nobody tells Bruna about the broken window", not_to: ["bruna"] }],
    chains: [{ to: "bruna", move: "morning", line: "Morning, Bruna." }, { to: "bruna", move: "bye", line: "Mind the window." }, { to: "dora", move: "bye", line: "Mind the window." }] });
  expect([hides.sheet?.chains?.map(c => c.to + ": " + c.line), hides.left.map(l => l.why)]).toEqual([["bruna: Morning, Bruna.", "dora: Mind the window."], ["gives away what is hidden from bruna"]]);
});

test("with written chains only a written opening is said: its fact must hold, and a move without a chain stays silent", () => {
  const open = (more: Partial<TalkSelf>) => memoryOf(ana).propose(self(ana, more), [toBea]).map(c => c.family + ": " + c.lines.join(" / ")).sort();
  // The drink is made, Bea reads, Ana is hungry. Nobody wrote "shall we eat" for her, so that stays unsaid, and so does every line of the general table and of the sheet's own general moves.
  expect(open({ facts: [coffee, hungry] })).toEqual(["ask.read: What are you reading?", "offer.drink: There's coffee ready. Want some?"]);
  expect(open({ facts: [hungry] })).toEqual(["ask.read: What are you reading?"]);
  expect(open({ facts: [{ id: "back/95", kind: "back", source: "done", at: 95, proof: "" }] })).toContain("home.back: Hi, I'm home.");
  // Without the chains in the sheet the general lines are back.
  const loose = memoryOf(ana).propose(self(ana, { strict: false, facts: [coffee, hungry] }), [toBea]).map(c => c.family);
  expect(loose).toEqual(expect.arrayContaining(["together.eat", "need.hungry", "made.drink"]));
});

test("a written opening is read as its move, and the listener answers in own written words by what they want", () => {
  const heard = { line: "l1", text: "There's coffee ready. Want some?", from: "a", at: 99 };
  expect(reader.read(heard.text, undefined, true)).toMatchObject({ family: { id: "offer.drink" }, slots: { item: "coffee" }, kind: "yes_no" });
  expect(reader.read(heard.text)).toBeUndefined();
  const answers = (more: Partial<TalkSelf>) => { const m = memoryOf(bea); m.hear(heard, 100); return Object.fromEntries(m.propose(self(bea, more), [toAna], heard).map(c => [c.lines[0], [c.family, c.score]])); };
  const likes = answers({ habit: "coffee", thirst: .9 });
  expect(Object.keys(likes).sort()).toEqual(["Later. I'm in the middle of this.", "Not for me.", "Yes, coffee sounds good."]);
  expect(likes["Yes, coffee sounds good."]![0]).toBe("want.yes");
  expect(likes["Yes, coffee sounds good."]![1]).toBeGreaterThan(likes["Not for me."]![1] as number);
  // It is not her drink: no yes. At work "later" wins over a plain no.
  const busy = answers({ habit: "mate", busy: true });
  expect(Object.keys(busy).sort()).toEqual(["Later. I'm in the middle of this.", "Not for me."]);
  expect(busy["Later. I'm in the middle of this."]![1]).toBeGreaterThan(busy["Not for me."]![1] as number);
  // A question about what she reads gets her written reply, whatever the general table would answer.
  const read = { line: "l2", text: READ, from: "a", at: 99 }, m = memoryOf(bea);
  m.hear(read, 100);
  expect(m.propose(self(bea), [toAna], read).map(c => c.lines[0]).sort()).toEqual(["A thriller.", "A thriller. It's silly."]);
});

test("a written yes is a yes: the opener means to do what was offered, and says the written next line", () => {
  const m = memoryOf(ana), offer = m.propose(self(ana, { facts: [coffee] }), [toBea]).find(c => c.family === "offer.drink")!;
  m.said(offer, offer.lines[0]!, 100);
  const yes = { line: "l2", text: "Yes, coffee sounds good.", from: "b", at: 104 };
  expect(m.hear(yes, 105)).toMatchObject({ family: { id: "want.yes" }, chain: true });
  expect(m.commitments(105)).toMatchObject([{ goal: "pour", with: "b", why: "they said yes" }]);
  expect(m.propose(self(ana, { now: 105 }), [toBea], yes).map(c => c.family + ": " + c.lines.join(" / "))).toEqual(["own.last: It's on the counter."]);
  // The same words from somebody I offered nothing are no yes.
  expect(memoryOf(ana).hear(yes, 105)?.family.id).toBe("own.reply");
});

test("a line that nobody wrote a reply for gets a plain honest word when it asks, and else a nod at once or nothing", () => {
  const to = (text: string, now = 100) => { const m = memoryOf(bea), p = { line: "l1", text, from: "a", at: 99 }; m.hear(p, now); return m.propose(self(bea, { now }), [toAna], p).map(c => c.nod ? "(nod)" : c.family + ": " + c.lines[0]); };
  expect(to("How's it going over there?").every(a => /^ans\.none: /.test(a))).toBe(true);
  expect(to("Shall we eat something?").every(a => /^req\.see: /.test(a))).toBe(true);
  expect(to("I'm worn out today.")).toEqual(["(nod)"]);
  expect(to("I'm worn out today.", 104)).toEqual([]);
});

const spec = { id: "a", name: "Ana Paz", goal: "", home: "flat", ties: [{ other: "b", strength: 5, type: "partner" }] } as unknown as AgentMindSpec, RULES = ["talk", "voice sheet", "day memory", "spoken forms", "an answer answers"] as const;
const world = (more: { open?: boolean; hot?: boolean } = {}) => ({ changes: { talk: RULES, free: true }, activeTasks: new Map([["b", { taskId: "t1", action: "read", open: !!more.open, startedSec: 0, durationSec: 900 }]]), placeOf: () => ({ id: "flat" }), places: new Map(),
  nameOf: () => "Bea Paz", workInSight: () => ({ entries: [{ agent: "b", action: "read", taskId: "t1" }] }), homeProps: { kettleNote: () => more.hot ? "hot" : undefined, drink: () => "coffee" }, homeMinute: () => 0 }) as unknown as World;
const context = (w: World): TalkContext => ({ world: w, minute: 600, needs: { hunger: .2, tiredness: .2, company: .6, duty: .3, curiosity: .3, comfort: .3 }, persona: { sociability: .6, openness: .6, habit: "coffee" }, thirst: .3, busy: false,
  near: [{ id: "b", warmth: .8, familiar: true }], ingredient: () => undefined, handle: who => "@" + who, rooms: ["kitchen"] });
const lines = (chat: ReturnType<typeof talkWorld>, w: World, now: number) => { const out: Option[] = []; chat.options(context(w), now, undefined, o => out.push(o)); return out.flatMap(o => o.speech?.lines ?? []); };

test("nobody asks about an act that is an aim, and a drink is offered only while it stands hot in this home", () => {
  const chat = () => { const c = talkWorld(spec, TALK_DEFAULT, () => .5, undefined, sheets); c.see(36000, "flat", ["b"], RULES); return c; };
  expect(lines(chat(), world(), 36000)).toEqual([READ]);
  expect(lines(chat(), world({ open: true }), 36000)).toEqual([]);
  const made = (hot: boolean) => { const c = chat(); c.applied({ verb: "use", params: { thing: "kettle", action: "make coffee" }, goal: "drink", drive: "comfort", finish: true, requiresSec: 0 }, undefined, 35990); return lines(c, world({ hot }), 36000); };
  expect(made(true)).toContain("There's coffee ready. Want some?");
  expect(made(false)).toEqual([READ]);
});

test("a greeting, a goodbye and a request for a thing are said in written words or not at all, and the answer to a request keeps its typed reason", () => {
  const chat = talkWorld(spec, TALK_DEFAULT, () => .5, undefined, sheets), say = (s: Partial<Speech>): Option => ({ verb: "say", params: { to: "@b" }, goal: "greet", drive: "company", finish: true, speech: chat.worded({ listener: "b", topic: "hello", act: "greet", ...s } as Speech, "") });
  chat.see(36000, "flat", ["b"], RULES);
  expect(say({}).speech?.lines).toEqual(["Morning, you."]);
  expect(say({ act: "part", topic: "leaving" }).speech?.lines).toEqual(["Right, I'm off."]);
  expect(say({ act: "ask", topic: "request", fact: "pencils" }).speech?.lines).toEqual(["Have you seen the pencils?"]);
  // In the afternoon there is no written greeting for home, and to somebody without a chain there is none at all: such an option is taken away, and other talk stays.
  chat.see(54000, "flat", ["b"], RULES);
  const legal = [say({}), say({ listener: "c" }), say({ act: "part", topic: "leaving" }), say({ act: "answer", topic: "work", listener: "c" }), { verb: "wait", params: {}, goal: "pause", drive: "tiredness", finish: true } as Option];
  chat.follow(legal, 54000, "kitchen", ["kitchen"], true);
  expect(legal.map(o => o.speech ? o.speech.act + "/" + o.speech.listener : o.verb)).toEqual(["part/b", "answer/c", "wait"]);
  // Bea hears the request as a request for that thing, and her written answer follows her own typed reason.
  const hers = talkWorld({ ...spec, id: "b", name: "Bea Paz", ties: [{ other: "a", strength: 5, type: "partner" }] } as unknown as AgentMindSpec, TALK_DEFAULT, () => .5, undefined, sheets);
  hers.see(36000, "flat", ["a"], RULES);
  expect([hers.asksFor("Have you seen the pencils?"), hers.asksFor("What are you reading?"), hers.hears("Have you seen the pencils?")]).toEqual(["pencils", undefined, false]);
  const answer = (act: Speech["act"], reason?: string) => hers.worded({ act, topic: "request", listener: "a", ...(reason && { expression: { reason } }) } as Speech, "Have you seen the pencils?").lines;
  expect([answer("offer", "requested"), answer("decline", "seenKitchen"), answer("decline", "missing"), answer("decline", "drawing")]).toEqual([["Here."], ["Try the kitchen."], ["No idea."], ["I'm using them."]]);
  // Ana said her request outside the talk memory. She still knows her own words, and reads the answer as the reply that it is.
  chat.see(36000, "flat", ["b"], RULES);
  chat.applied(say({ act: "ask", topic: "request", fact: "pencils" }), "Have you seen the pencils?", 36000);
  expect(chat.memory.hear({ line: "l5", text: "Try the kitchen.", from: "b", at: 36004 }, 36005)).toMatchObject({ chain: true });
  // Without the rule nothing of this is read or worded.
  chat.see(36000, "flat", ["b"], ["talk"]);
  expect([chat.asksFor("Have you seen the pencils?"), say({}).speech?.lines]).toEqual([undefined, undefined]);
});

test("at a till and at a visit a person has only the lines of the own part, in the set of the moment", () => {
  const chat = talkWorld(spec, TALK_DEFAULT, () => .5, undefined, sheets);
  chat.see(36000, "shop", [], RULES);
  expect(chat.momentLines("till.greet", "x", { as: "customer" })).toEqual(["Hello."]);
  expect(chat.momentLines("till.greet", "x", { as: "customer", waiting: true })).toEqual(["Hi."]);
  expect(chat.momentLines("till.greet", "x", { as: "seller" })).toBeUndefined();
  expect([chat.momentLines("till.pay", "x", { as: "customer", method: "card" }), chat.momentLines("till.pay", "x", { as: "customer", method: "cash", waiting: true })]).toEqual([["Card."], ["Cash, please."]]);
  expect([chat.momentLines("till.ask", "x", { as: "customer", item: "flour" }), chat.momentLines("till.ask", "x", { as: "customer" })]).toEqual([["Any flour at the back?"], undefined]);
  expect([chat.momentLines("visit.greet", "b", { as: "host" }), chat.momentLines("visit.greet", "x", { as: "host" }), chat.momentLines("visit.drink", "b", { as: "host", drink: "mate" })]).toEqual([["Come in, come in."], undefined, ["There's mate. Have some."]]);
  const seller = talkWorld({ ...spec, id: "b" } as AgentMindSpec, TALK_DEFAULT, () => .5, undefined, sheets);
  expect([seller.momentLines("till.total", "x", { as: "seller", price: "340 pesos" }), seller.momentLines("till.total", "x", { as: "seller" })]).toEqual([["That's 340 pesos."], ["There's your total."]]);
  // "Hello." is a greeting before it is the answer to one, and in a home it is a word of a visit.
  expect([chat.momentOf("Hello."), chat.momentOf("That's 340 pesos."), chat.momentOf("Nothing of the kind.")]).toEqual(["till.greet", "till.total", undefined]);
  chat.see(36100, "flat", [], RULES);
  expect(chat.momentOf("Hello.")).toBe("visit.greet");
});

test("the part at a till comes from the post and never from a role word, and a brother or a sister is close", () => {
  // Ana's role says cashier, but she stands in front of the till: the customer's lines, and no seller's line. Bea has no such word and stands at the post: the seller's lines.
  const ties = [{ other: "c", strength: 3, type: "Is sibling of" }, { other: "d", strength: 2, type: "Knows" }];
  const chat = talkWorld({ ...spec, role: "Cashier", ties } as unknown as AgentMindSpec, TALK_DEFAULT, () => .5, undefined, sheets);
  chat.see(36000, "shop", [], RULES);
  expect([chat.momentLines("till.greet", "x", { as: "customer" }), chat.momentLines("till.greet", "x", { as: "seller" })]).toEqual([["Hello."], undefined]);
  const post = talkWorld({ ...spec, id: "b", role: "Teacher" } as unknown as AgentMindSpec, TALK_DEFAULT, () => .5, undefined, sheets);
  expect(post.momentLines("till.greet", "x", { as: "seller" })).toEqual(["Hello."]);
  // The seller is who stands at the post, so the set is my tie to that person: somebody I know, and my sister as somebody close.
  expect([chat.momentLines("till.greet", "d", { as: "customer" }), chat.momentLines("till.greet", "c", { as: "customer" })]).toEqual([["Morning. All well?"], ["Hey, you."]]);
  // Without the rule a sister is somebody I know.
  chat.see(36000, "shop", [], ["talk"]);
  expect(chat.momentLines("till.greet", "c", { as: "customer" })).toEqual(["Morning. All well?"]);
});
