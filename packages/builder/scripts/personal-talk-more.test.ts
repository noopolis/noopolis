import { expect, test } from "vitest";
import { lightAct, lookUps, quietWords, suitsHour, talkAgain, type Ease } from "./personal-talk-more.ts";
import { checkVoice, voiceReader, type VoiceSheet } from "./personal-talk-voice.ts";
import { talkWorld, type TalkContext } from "./personal-talk-world.ts";
import { TALK_DEFAULT } from "./personal-talk.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { Option } from "./personal-types.ts";
import type { World } from "./society-world.ts";

// Ana and Bea live together. Ana has two ways to ask about a book, and four words for a quiet moment.
const ASKS = ["What are you reading?", "Is it a good one?"], QUIET = ["Do you remember the rain in Tandil?", "The tap drips again.", "Shall we go to bed early tonight?", "I like this hour."];
const raw = { form: "voice-1", person: "a", subjects: [], moves: {}, chains: [...ASKS.map(line => ({ to: "b", move: "ask_act/read", line })), ...QUIET.map(line => ({ to: "b", move: "home_talk", line })),
  { to: "b", move: "done/draw", line: "There, finished." }, { to: "b", move: "done/draw", line: "That one is done too." }] };
const sheet = checkVoice(raw).sheet as VoiceSheet, sheets = [sheet];
const spec = { id: "a", name: "Ana Paz", goal: "", home: "flat", ties: [{ other: "b", strength: 5, type: "partner" }] } as unknown as AgentMindSpec;
const OLD = ["talk", "voice sheet", "day memory", "spoken forms", "an answer answers"] as const, MORE = [...OLD, "more to say"] as const, LIGHT = [...MORE, "talk in light acts"] as const;
type Task = { taskId: string; action: string; room?: string; easy?: true; open?: true; startedSec: number; durationSec: number };
const world = (rules: readonly string[], mine?: Task, hers?: Task, kind = "home") => ({ changes: { talk: rules, free: true }, activeTasks: new Map([...(mine ? [["a", mine] as const] : []), ...(hers ? [["b", hers] as const] : [])]),
  placeOf: () => ({ id: "flat" }), places: new Map([["flat", { kind }]]), nameOf: () => "Bea Paz", workInSight: () => ({ entries: hers ? [{ agent: "b", action: hers.action, taskId: hers.taskId }] : [] }),
  homeProps: { kettleNote: () => undefined, drink: () => "coffee" }, homeMinute: () => 0 }) as unknown as World;
const context = (w: World, more: Partial<TalkContext> = {}): TalkContext => ({ world: w, minute: 600, needs: { hunger: .2, tiredness: .2, company: .6, duty: .3, curiosity: .3, comfort: .3 }, persona: { sociability: .6, openness: .6, habit: "coffee" }, thirst: .3, busy: false,
  near: [{ id: "b", warmth: .8, familiar: true }], ingredient: () => undefined, handle: who => "@" + who, rooms: ["kitchen"], ...more });
const menu = (chat: ReturnType<typeof talkWorld>, c: TalkContext, now: number) => { const out: Option[] = []; chat.options(c, now, undefined, o => out.push(o)); return out; };
const said = (chat: ReturnType<typeof talkWorld>, o: Option, line: string, now: number) => chat.applied(o, line, now);
const start = (rules: readonly string[], now = 36000) => { const c = talkWorld(spec, TALK_DEFAULT, () => .5, undefined, sheets); c.see(now - 600, "flat", ["b"], rules as never); c.see(now, "flat", ["b"], rules as never); return c; };
const reads = (id: string): Task => ({ taskId: id, action: "read", startedSec: 0, durationSec: 900 });

test("a word of a quiet moment is read as a question or as a plain word, and the check keeps it", () => {
  const reader = voiceReader(sheets);
  expect(sheet.chains).toHaveLength(8);
  expect(reader.read(QUIET[0]!, undefined, true)).toMatchObject({ family: { id: "home.ask", move: "ask" }, kind: "open" });
  expect(reader.read(QUIET[1]!, undefined, true)).toMatchObject({ family: { id: "home.talk", move: "tell" }, kind: "statement" });
  expect(suitsHour(QUIET[2]!, 600)).toBe(false);
  expect(suitsHour(QUIET[2]!, 1200)).toBe(true);
  expect(suitsHour("Did you sleep at all this morning?", 900)).toBe(true);
  expect(suitsHour(QUIET[3]!, 600)).toBe(true);
});

test("the weight of a quiet word is the time since the two last spoke by the own nature, and rest; its key changes with every line said", () => {
  const plain: Ease = { sociability: .5, rest: false, fed: false, duty: false }, why = (since: number, me: Partial<Ease> = {}) => quietWords(QUIET, since, { ...plain, ...me })[0]!.why!;
  const [ask, tell] = quietWords(QUIET, 0, plain);
  expect([ask!.family, ask!.lines, tell!.family, tell!.lines]).toEqual(["home.ask", [QUIET[0], QUIET[2]], "home.talk", [QUIET[1], QUIET[3]]]);
  // The wish to talk comes back over a hundred minutes, sooner for a sociable person, later for a quiet one.
  expect([talkAgain(.5), talkAgain(1), talkAgain(0)]).toEqual([6000, 3600, 8400]);
  expect(why(0)).toEqual([["we talked a short while ago", -2.5]]);
  expect(why(1800)).toEqual([["we talked a short while ago", -1.6]]);
  expect(why(1800, { sociability: 1 })).toEqual([["we talked a short while ago", -1]]);
  expect(why(1800, { sociability: 0 })[0]![1]).toBeLessThan(-1.6);
  expect(why(86400)).toEqual([["long since we talked", .5]]);
  // At rest and after a meal such a word comes easier, but not while something with an hour waits.
  expect(why(86400, { rest: true, fed: true })).toEqual([["long since we talked", .5], ["at rest", .8], ["after a meal", .6]]);
  expect(why(86400, { rest: true, fed: true, duty: true })).toEqual([["long since we talked", .5]]);
  expect(quietWords(QUIET, 0, plain)[0]!.key).not.toBe(quietWords(QUIET.slice(1), 0, plain)[0]!.key);
  expect(quietWords([], 900, plain)).toEqual([]);
});

test("in a quiet moment at home somebody may say such a word, each once a day, and not without the rule", () => {
  const quiet = (chat: ReturnType<typeof talkWorld>, c: TalkContext, now: number) => menu(chat, c, now).filter(o => o.speech?.expression?.talk?.line.startsWith("home."));
  expect(quiet(start(OLD), context(world(OLD)), 36000)).toEqual([]);
  const chat = start(MORE), w = world(MORE), first = quiet(chat, context(w), 36000);
  // At ten in the morning the line of the night waits.
  expect(first.map(o => o.speech!.lines)).toEqual([[QUIET[0]], [QUIET[1], QUIET[3]]]);
  expect(first[0]!.talk!.map(r => r.fact)).toEqual(expect.arrayContaining(["long since we talked", "at rest", "want company", "relationship"]));
  // With the shop in an hour nothing is "at rest".
  expect(quiet(start(MORE), context(w, { destination: "shop", dueSec: 3600 }), 36000)[0]!.talk!.map(r => r.fact)).not.toContain("at rest");
  expect(quiet(start(MORE), context(w, { minute: 1200 }), 36000).flatMap(o => o.speech!.lines)).toContain(QUIET[2]);
  // What she said is worn for the day, and the rest is a new thing to say: no "already told".
  said(chat, first[1]!, QUIET[1]!, 36000);
  const next = quiet(chat, context(w), 37000);
  expect(next.map(o => o.speech!.lines)).toEqual([[QUIET[0]], [QUIET[3]]]);
  expect(next.flatMap(o => o.talk!.map(r => r.fact)).filter(f => f.startsWith("already told"))).toEqual([]);
  expect(next[1]!.talk!.find(r => r.fact === "we talked a short while ago")!.points).toBeLessThan(0);
  said(chat, next[0]!, QUIET[0]!, 37000);
  const last = quiet(chat, context(w), 38000);
  expect(last.map(o => o.speech!.lines)).toEqual([[QUIET[3]]]);
  said(chat, last[0]!, QUIET[3]!, 38000);
  expect(quiet(chat, context(w), 40000)).toEqual([]);
  // In the evening the line of the night is the one thing left, and it is new.
  const night = quiet(chat, context(w, { minute: 1200 }), 41000);
  expect([night.map(o => o.speech!.lines), night.flatMap(o => o.talk!.map(r => r.fact)).filter(f => f.startsWith("already told"))]).toEqual([[[QUIET[2]]], []]);
});

test("a moment is not quiet when I just came in, when I leave soon, outside a home, or in work that needs my attention", () => {
  const any = (c: TalkContext, rules: readonly string[] = MORE, chat = start(rules)) => menu(chat, c, 36000).some(o => o.speech?.expression?.talk?.line.startsWith("home."));
  expect(any(context(world(MORE)))).toBe(true);
  const came = talkWorld(spec, TALK_DEFAULT, () => .5, undefined, sheets); came.see(35000, "street", [], MORE as never); came.see(35990, "flat", ["b"], MORE as never);
  expect(any(context(world(MORE)), MORE, came)).toBe(false);
  expect(any(context(world(MORE), { destination: "shop", dueSec: 300 }))).toBe(false);
  expect(any(context(world(MORE, undefined, undefined, "shop")))).toBe(false);
  const work: Task = { taskId: "t9", action: "use laptop", startedSec: 0, durationSec: 900 }, meal: Task = { taskId: "t8", action: "eat", startedSec: 0, durationSec: 900 };
  expect(any(context(world(MORE, work), { busy: true }))).toBe(false);
  // A meal is no such work, but only the rule of the light acts knows that.
  expect(any(context(world(MORE, meal), { busy: true }))).toBe(false);
  expect(any(context(world(LIGHT, meal), { busy: true }), LIGHT)).toBe(true);
  expect(any(context(world(LIGHT, work), { busy: true }), LIGHT)).toBe(false);
});

test("a second book of the day is a new occasion for a question, and without the rule the kind of act is asked about once a day", () => {
  const asks = (rules: readonly string[]) => {
    const chat = start(rules), ask = (w: World, now: number) => menu(chat, context(w), now).filter(o => o.speech?.expression?.talk?.line === "ask.read");
    const first = ask(world(rules, undefined, reads("task-1")), 36000)[0]!;
    said(chat, first, ASKS[0]!, 36000);
    // The same book a little later: asked already. Another book in the afternoon: a new occasion under the rule, in the words that are left.
    const same = ask(world(rules, undefined, reads("task-1")), 36600)[0], other = ask(world(rules, undefined, reads("task-2")), 50000)[0];
    const told = (o?: Option) => !!o?.talk?.some(r => r.fact.startsWith("already told"));
    return { same: told(same), other: told(other), words: other?.speech?.lines };
  };
  expect(asks(OLD)).toEqual({ same: true, other: true, words: [ASKS[1]] });
  expect(asks(MORE)).toEqual({ same: true, other: false, words: [ASKS[1]] });
});

test("a second finished drawing of the day may be told, each in its own words", () => {
  const tells = (rules: readonly string[]) => {
    const chat = start(rules), draws = (id: string, at: number): Task => ({ taskId: id, action: "draw", startedSec: at, durationSec: 600 });
    const done = (id: string, from: number) => { menu(chat, context(world(rules, draws(id, from)), { busy: true }), from + 300); return menu(chat, context(world(rules)), from + 601).find(o => o.speech?.expression?.talk?.line === "done"); };
    const first = done("task-1", 36000)!;
    said(chat, first, first.speech!.lines![0]!, 36601);
    const second = done("task-2", 50000);
    return [first.speech!.lines!.length, second?.speech?.lines, !!second?.talk?.some(r => r.fact.startsWith("already told"))];
  };
  expect(tells(OLD)).toEqual([2, ["That one is done too."], true]);
  expect(tells(MORE)).toEqual([2, ["That one is done too."], false]);
});

test("an act that leaves the head free is told by the act itself", () => {
  const act = (action: string, more: { room?: string; easy?: true } = {}) => lightAct({ action, room: "living room", ...more });
  expect(["eat", "drink", "make mate", "cook", "watch", "draw", "sketch", "sew mask", "hem", "clear the table and wash up", "tidy the kitchen", "look outside"].filter(a => !act(a))).toEqual([]);
  expect(["read", "use laptop", "write", "practice", "get through the shift", "keep the household steady", "take shower"].filter(a => act(a))).toEqual([]);
  expect(act("sit for a while", { easy: true })).toBe(true);
  expect(act("scroll on the phone", { easy: true })).toBe(true);
  expect(act("drink", { room: "bathroom" })).toBe(false);
  expect(lightAct(undefined)).toBe(false);
});

test("in a light act my attention is not on work, and a word costs the act nothing", () => {
  const cost = (rules: readonly string[], mine: Task) => menu(start(rules), context(world(rules, mine, reads("task-1")), { busy: true }), 36000).find(o => o.speech?.expression?.talk?.line === "ask.read")?.talk?.find(r => r.fact === "attention on my work")?.points;
  const meal: Task = { taskId: "t8", action: "eat", startedSec: 0, durationSec: 900 }, work: Task = { taskId: "t9", action: "use laptop", startedSec: 0, durationSec: 900 };
  expect(cost(MORE, meal)).toBe(-1.5);
  expect(cost(LIGHT, meal)).toBeUndefined();
  expect(cost(LIGHT, work)).toBe(-1.5);
});

test("somebody in a light act looks up a moment after a person near starts or ends something or comes in, once", () => {
  const look = lookUps(() => .5), acts = new Map<string, string>(), see = (now: number, near: string[]) => look.notice(now, near, who => acts.get(who));
  see(100, []);
  expect(look.looks(100)).toBe(false);
  // Bea comes in. A moment later I look up, and only once.
  see(200, ["b"]);
  expect([look.looks(200), look.looks(202), look.looks(203)]).toEqual([false, true, false]);
  see(260, ["b"]);
  expect(look.looks(270)).toBe(false);
  // She starts something, and later ends it.
  acts.set("b", "task-4"); see(300, ["b"]);
  expect(look.looks(303)).toBe(true);
  acts.delete("b"); see(400, ["b"]);
  expect(look.looks(402)).toBe(true);
  // A change that I could not look at in time is gone, and the next one counts again.
  acts.set("b", "task-5"); see(500, ["b"]);
  expect(look.looks(530)).toBe(false);
  acts.set("b", "task-6"); see(600, ["b"]);
  expect(look.looks(602)).toBe(true);
  // Over a scene cut the acts keep their names, and a memory saved before this rule loads as empty.
  const saved = look.clock.save(), after = lookUps(() => .5);
  after.clock.load(saved);
  after.notice(700, ["b"], () => "before/task-6");
  expect(after.looks(703)).toBe(false);
  after.clock.load(undefined as unknown as string);
  after.notice(800, ["b"], () => "before/task-6");
  expect(after.looks(802)).toBe(true);
});

test("the look belongs to a light act and to its rule", () => {
  const looks = (rules: readonly string[], action: string) => {
    const chat = talkWorld(spec, TALK_DEFAULT, () => .5, undefined, sheets), work = () => [{ agent: "b", taskId: "task-1" }];
    chat.see(100, "flat", [], rules as never, () => []); chat.see(200, "flat", ["b"], rules as never, work);
    return chat.looksUp({ action, room: "living room" }, 202);
  };
  expect(looks(LIGHT, "eat")).toBe(true);
  expect(looks(LIGHT, "use laptop")).toBe(false);
  expect(looks(MORE, "eat")).toBe(false);
});
