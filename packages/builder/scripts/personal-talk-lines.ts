// Licensed lines with open slots. A speaker fills a slot only from one of their own facts.
// A listener reads the same table back: the words alone give the subject and what was asked.
import { fnv } from "./personal-talk-near.ts";
import { agrees } from "./personal-talk-spoken.ts";
import type { Manner, TalkNear, TalkWays } from "./personal-types.ts";

export type Move = "tell" | "ask" | "offer" | "tease" | "together" | "answer" | "accept" | "decline" | "ack";
/** What a line is to the one who hears it. Under the rule "an answer answers" a reply must fit it. */
export const LINE_KINDS = ["yes_no", "choice", "open", "request", "trouble", "news", "statement", "greeting", "reply"] as const;
export type LineKind = typeof LINE_KINDS[number];
export type Asks = "worry" | "want" | "join" | "doing" | "progress" | "goal" | "when" | "still" | "eaten" | "hungry" | "tired" | "day";
export interface Slots { item?: string; place?: string; time?: string; doing?: string; words?: string }
export interface Family {
  id: string;
  move: Move;
  subject: string;
  forms: readonly string[];
  young?: readonly string[];
  /** How a child says it, under the rule of spoken forms. */
  child?: readonly string[];
  /** Few words, for people who know each other well. */
  short?: readonly string[];
  asks?: Asks;
  answers?: Asks;
  invites?: "pour" | "eat" | "watch" | "drink";
}
const f = (id: string, move: Move, subject: string, forms: string[], more: Partial<Family> = {}): Family => ({ id, move, subject, forms, ...more });

export const FAMILIES: readonly Family[] = [
  f("offer.drink", "offer", "drink", ["I made {item}. Want some?", "Want some {item}? I just made it.", "There's {item} if you want some."], { short: ["Some {item}?"], asks: "want", invites: "pour" }),
  f("offer.food", "offer", "food", ["I cooked {item}. Want some?", "Come and eat, there's {item}."], { asks: "want", invites: "eat" }),
  f("made.drink", "tell", "drink", ["I made {item}.", "There's fresh {item} in the kitchen.", "The {item} is ready."], { short: ["Fresh {item} in the kitchen."] }),
  f("made.food", "tell", "food", ["I cooked {item}.", "Food's ready: {item}."]),
  f("together.drink", "together", "drink", ["Shall I make some {item}?", "I'm making {item}. Want one?"], { short: ["Kettle on?"], asks: "want", invites: "drink" }),
  f("together.eat", "together", "food", ["Shall we eat something?", "Let's have something to eat."], { short: ["Eat something?", "Time to eat?"], asks: "join", invites: "eat" }),
  f("together.watch", "together", "doing/watch", ["Mind if I join you?", "Can I watch with you?"], { short: ["Room for me?"], asks: "join", invites: "watch" }),
  f("done", "tell", "doing", ["I just finished {doing}.", "Done {doing} for now."], { short: ["Finished {doing}."] }),
  f("doing", "tell", "doing", ["I'm {doing}.", "Just {doing} for a bit."]),
  f("plan.soon", "tell", "plan", ["I'm off to {place} in a few minutes.", "I have to leave for {place} soon.", "I'm heading to {place} in a bit.", "I need to be at {place} shortly."], { short: ["Off to {place} soon."] }),
  f("plan", "tell", "plan", ["I'm going to {place} at {time}.", "I have to leave for {place} at {time}.", "I'm due at {place} at {time}.", "I leave for {place} at {time}."], { short: ["Off to {place} at {time}."] }),
  f("plan.later", "tell", "plan", ["I'm going to {place} later.", "I need to go to {place} today.", "Later I'm going to {place}.", "I still have {place} to do today."], { short: ["{place} later today."] }),
  f("need.hungry", "tell", "food", ["I'm getting hungry.", "I could eat something."], { short: ["Getting hungry.", "Could eat."], young: ["I'm hungry!", "I'm getting hungry."] }),
  f("need.tired", "tell", "tired", ["I'm tired.", "I'm worn out today."], { short: ["Worn out.", "Tired today."], young: ["I'm sleepy.", "I'm tired."] }),
  f("need.thirsty", "tell", "drink", ["I'm thirsty.", "I could use a drink."], { short: ["Thirsty."] }),
  f("goal", "tell", "goal", ["I want to {words}.", "I still have to {words}.", "I'd like to {words}.", "Today I mean to {words}."], { short: ["Still have to {words}.", "Hoping to {words}."], young: ["I'm going to {words}!", "I want to {words}."] }),
  f("goal.now", "tell", "goal", ["I'm trying to {words}.", "The plan is to {words}.", "I'm busy trying to {words}.", "Right now I mean to {words}."]),
  f("youback", "tell", "return", ["You're back.", "Back already?"]),
  f("back", "answer", "return", ["I'm back.", "Yes, back again."]),
  f("ask.draw", "ask", "doing/draw", ["What are you drawing?", "What's the drawing going to be?"], { asks: "doing" }),
  f("ask.read", "ask", "doing/read", ["What are you reading?", "How's the book?", "What's the book about?", "Is that one worth reading?"], { short: ["Good book?", "Any good?"], asks: "doing" }),
  f("ask.cook", "ask", "doing/cook", ["What are you making?", "What's cooking?"], { short: ["What's in the pan?"], asks: "doing" }),
  f("ask.watch", "ask", "doing/watch", ["What are you watching?", "Anything good on?"], { short: ["What's on?"], asks: "doing" }),
  f("ask.sew", "ask", "doing/sew", ["What are you sewing?", "How's the sewing going?"], { asks: "doing" }),
  f("ask.work", "ask", "doing", ["How's it going over there?", "Is the work going okay?", "How's the work?", "Getting on all right?"], { short: ["Going okay?", "All good there?"], asks: "progress", child: ["How's it going?", "Is it going okay?", "Are you nearly done?"] }),
  f("ask.plan", "ask", "plan", ["Are you still going to {place}?", "Is {place} still on for today?", "You're still off to {place}, right?"], { asks: "still" }),
  f("ask.when", "ask", "plan", ["When are you leaving?", "What time are you going?", "When do you have to go?", "What time do you leave?"], { asks: "when", child: ["When do you go?", "When are you going?"] }),
  f("ask.eaten", "ask", "food", ["Have you eaten?", "Did you eat something?"], { short: ["Eaten yet?"], asks: "eaten" }),
  f("ask.hungry", "ask", "food", ["Are you hungry?", "Hungry yet?"], { short: ["Hungry?"], asks: "hungry" }),
  f("ask.better", "ask", "tired", ["Still tired?", "Feeling any better?"], { short: ["Better now?"], asks: "tired" }),
  f("ask.goal", "ask", "goal", ["How's that going?", "Have you started on it?", "Did you get to it yet?", "How far along are you?"], { short: ["Started yet?", "Going well?"], asks: "goal", child: ["Did you do it yet?", "Have you started?"] }),
  f("ask.day", "ask", "plan", ["What are you up to today?", "Any plans for today?", "What's on for you today?"], { short: ["Plans today?", "What's on today?"], asks: "day", child: ["What are you doing today?", "What are we doing today?"] }),
  f("tease.draw", "tease", "doing/draw", ["Look at you go!", "The artist is at work."]),
  f("tease.read", "tease", "doing/read", ["Lost in that book again?", "Don't mind me, bookworm."]),
  f("tease.cook", "tease", "doing/cook", ["Chef's at it again.", "Should I be worried about the kitchen?"]),
  f("tease.watch", "tease", "doing/watch", ["Comfortable there?", "Hard at work, I see."]),
  f("want.yes", "accept", "", ["Yes, please.", "Sure, thanks.", "I'd love some."], { short: ["Please.", "Go on then."], answers: "want", young: ["Yes!", "Yes, please."] }),
  f("want.no", "decline", "", ["Not now, thanks.", "Maybe later.", "No, thanks.", "I'm fine, thanks."], { short: ["Not now.", "Later."], answers: "want" }),
  f("join.yes", "accept", "", ["Yes, let's.", "Good idea.", "Sure, come on."], { short: ["Let's.", "Okay, yes."], answers: "join" }),
  f("join.no", "decline", "", ["You go ahead.", "In a bit."], { short: ["You first.", "Give me a minute."], answers: "join" }),
  f("ans.cook", "answer", "doing/cook", ["It's {item}.", "Just {item}."], { answers: "doing" }),
  f("ans.read.start", "answer", "doing/read", ["Just started it.", "Only a few pages in."], { answers: "doing" }),
  f("ans.read.on", "answer", "doing/read", ["I like it so far.", "It's getting good."], { answers: "doing" }),
  f("ans.watch", "answer", "doing/watch", ["Whatever's on.", "Not really watching."], { answers: "doing" }),
  f("ans.plain", "answer", "doing", ["Nothing special yet.", "Just passing the time."], { answers: "doing", child: ["Nothing much yet.", "Just stuff."] }),
  f("ans.start", "answer", "doing", ["I've only just started.", "Barely begun.", "Only just started {doing}."], { short: ["Just begun."], answers: "progress", child: ["I just started.", "Only just started {doing}."] }),
  f("ans.mid", "answer", "doing", ["About halfway.", "Getting there.", "Halfway through {doing}."], { short: ["Halfway."], answers: "progress", child: ["About half.", "Halfway."] }),
  f("ans.end", "answer", "doing", ["Almost done.", "Nearly finished.", "Almost done {doing}."], { short: ["Nearly."], answers: "progress", child: ["Nearly done!", "Almost done."] }),
  f("ans.idle", "answer", "doing", ["Nothing on right now.", "Taking a break."], { answers: "progress", child: ["Nothing right now.", "Just a break."] }),
  f("ans.goal.now", "answer", "goal", ["I'm on it right now.", "Working on it as we speak.", "Doing it right now.", "In the middle of it."], { answers: "goal", child: ["I'm doing it now!", "Doing it now."] }),
  f("ans.goal.did", "answer", "goal", ["I worked on it just now.", "I made a start earlier.", "I did some of it earlier.", "Got a bit done already."], { answers: "goal", child: ["I did a bit already.", "I started before."] }),
  f("ans.goal.no", "answer", "goal", ["Haven't started yet.", "Not got to it yet.", "Still to come, that one.", "It has to wait a bit."], { short: ["Not started."], answers: "goal", child: ["I haven't started.", "Not started yet."] }),
  f("ans.goal.after", "answer", "goal", ["Not yet. I'm {doing} first.", "After {doing}.", "Once I'm done {doing}.", "First {doing}, then that."], { answers: "goal" }),
  f("ans.same", "answer", "goal", ["Still the same thing.", "Same as I said before."], { answers: "doing", child: ["The same as before.", "Still the same."] }),
  f("ans.when", "answer", "plan", ["At {time}.", "Around {time}.", "About {time}.", "I leave at {time}."], { answers: "when" }),
  f("ans.still.yes", "answer", "plan", ["Yes, at {time}.", "That's the plan, {time}."], { answers: "still" }),
  f("ans.still.no", "answer", "plan", ["No, not any more.", "Not today after all."], { answers: "still" }),
  f("ans.eaten.just", "answer", "food", ["Just now.", "I just had something."], { answers: "eaten" }),
  f("ans.eaten.yes", "answer", "food", ["Yes, a while ago.", "I had something earlier."], { answers: "eaten" }),
  f("ans.eaten.no", "answer", "food", ["Not yet.", "No, nothing yet."], { answers: "eaten" }),
  f("ans.hungry.yes", "answer", "food", ["Starving.", "A bit, yes."], { answers: "hungry" }),
  f("ans.hungry.no", "answer", "food", ["Not really.", "I'm fine for now."], { answers: "hungry" }),
  f("ans.tired.yes", "answer", "tired", ["Still tired.", "Not much better."], { answers: "tired" }),
  f("ans.tired.no", "answer", "tired", ["Better, thanks.", "I'm fine now."], { answers: "tired" }),
  f("ans.day.none", "answer", "plan", ["Nothing fixed.", "No plans yet.", "Nothing much.", "I'll see how the day goes."], { answers: "day", child: ["Nothing yet.", "I don't know yet."] }),
  f("ans.day.some", "answer", "plan", ["This and that.", "A few things.", "Bits and pieces.", "The usual, mostly."], { answers: "day", child: ["Some things.", "This and that."] }),
  f("too", "answer", "", ["Me too.", "Same here."]),
  f("ack.nice", "ack", "", ["Nice.", "Oh, good.", "Good.", "Lovely."], { child: ["Cool!", "Nice!", "Good!"] }),
  f("ack.care", "ack", "plan", ["Okay. Take care.", "All right. See you later.", "Okay, see you.", "Fine. Mind how you go."], { child: ["Okay, bye!", "Bye! See you later!", "See you!"] }),
  f("ack.luck", "ack", "goal", ["Good luck with that.", "You'll manage.", "Hope it works out.", "Sounds like a plan."], { child: ["Good luck!", "You can do it!"] }),
  f("worry.thing", "tell", "worry", ["I keep thinking about {words}.", "I can't get {words} out of my head.", "I worry about {words}.", "I lie awake over {words}."], { short: ["Thinking about {words} again."] }),
  f("worry.clause", "tell", "worry", ["I keep thinking that {words}.", "It bothers me that {words}.", "It stays with me that {words}.", "I can't stop thinking that {words}."]),
  f("mind.thing", "tell", "mind", ["I was thinking about {words}.", "I thought of {words} just now.", "I remembered {words} today.", "Funny, I had {words} in my head all morning."]),
  f("mind.clause", "tell", "mind", ["I was thinking that {words}.", "I just remembered that {words}.", "It came back to me that {words}.", "Did I tell you that {words}?"]),
  f("ask.worry", "ask", "worry", ["Is it very bad?", "Does it weigh on you a lot?", "How bad is it, really?", "Is it keeping you up?"], { asks: "worry", child: ["Is it very bad?", "Does it scare you?"] }),
  f("ask.worry.still", "ask", "worry", ["Is that still on your mind?", "Are you still worried about that?", "Any better with that worry of yours?"], { short: ["Still worried?"], asks: "worry", child: ["Are you still worried?", "Is it better now?"] }),
  f("ans.worry.heavy", "answer", "worry", ["It weighs on me, yes.", "I don't know what to do about it.", "More than I like to say.", "It won't leave me alone."], { short: ["Yes. A lot."], answers: "worry", child: ["Yes. A lot.", "It scares me."] }),
  f("ans.worry.light", "answer", "worry", ["It will sort itself out.", "It's not so bad. Thanks.", "I'll manage. Thanks for asking.", "Less than it sounds."], { short: ["I'll manage."], answers: "worry", child: ["It's okay.", "Not so bad."] }),
  f("ack.worry", "ack", "worry", ["That sounds hard.", "I'm sorry. That's a lot.", "No wonder it's on your mind.", "I'm here, you know.", "We'll work it out."], { short: ["I'm here.", "Come here."], child: ["Oh no.", "That's sad.", "Poor you."] }),
  f("ack.mind", "ack", "mind", ["Funny how that comes back.", "I can see why.", "That stays with you.", "Good that you said it."], { child: ["Oh.", "Really?", "That's funny."] }),
  f("ack.rest", "ack", "tired", ["Take it easy then.", "Rest a bit.", "Go easy today."], { child: ["Go and lie down.", "Have a rest."] }),
  f("ack.fun", "ack", "", ["Very funny.", "Ha."]),
  f("ack", "ack", "", ["Okay.", "Mm-hm.", "Right.", "Sure.", "Fine.", "Got it.", "I see.", "Mm.", "Yeah.", "All right.", "Uh-huh.", "Ah."]),
  f("ack.later", "ack", "", ["Later then.", "Another time.", "No rush.", "Whenever you like."], { child: ["Okay, later.", "Later then."] }),
];
/** Lines of the rule "an answer answers". They stand apart from the table above: an older run never says them and never reads them.
 * An "own" line has no general wording. It is written for one person, as the reply to one line of one other person, or as the next line after such a reply.
 * The others are plain honest short answers for a question or a request that has no written reply. */
export const FITTING: readonly Family[] = [
  f("own.willing", "answer", "", []), f("own.short", "answer", "", []), f("own.later", "answer", "", []), f("own.reply", "answer", "", []), f("own.answer", "answer", "", []), f("own.last", "ack", "", []),
  // Moves that speak only in written chains: a greeting, a goodbye, "I'm home".
  f("hello", "tell", "hello", []), f("bye", "tell", "leaving", []), f("home.back", "tell", "return", []),
  // Rule "more to say": a word in a quiet moment at home, a thing that is true on any day.
  f("home.talk", "tell", "mind", []), f("home.ask", "ask", "mind", []),
  f("ans.none", "answer", "", ["I don't know.", "Not sure.", "No idea.", "Hard to say."], { child: ["I don't know.", "Dunno."] }),
  f("ans.maybe", "answer", "", ["Maybe.", "Could be.", "I think so.", "I hope so."], { child: ["Maybe.", "I think so."] }),
  f("ans.choice", "answer", "", ["You choose.", "Either is fine.", "Up to you.", "I don't mind."], { child: ["You choose.", "I don't mind."] }),
  f("req.see", "answer", "", ["Not right now.", "Ask me later.", "We'll see."], { child: ["Not right now.", "Ask me later."] }),
  f("ack.oh", "ack", "", ["Oh?", "Is that so?", "Go on.", "Huh."], { child: ["Oh!", "Wow."] }),
];
const byId = new Map([...FAMILIES, ...FITTING].map(x => [x.id, x]));
export const family = (id: string) => {
  const found = byId.get(id);
  if (!found) throw Error("Unknown talk line " + id);
  return found;
};

const BRIDGE = "By the way, ", BACK = " And you?";
const TELL_OPENERS = ["You know, ", "Well, ", "Oh, ", "Listen, "], ASK_OPENERS = ["Hey, ", "So, ", "Say, "], OPENERS = [...TELL_OPENERS, ...ASK_OPENERS];
const cap = (t: string) => t[0]!.toUpperCase() + t.slice(1), low = (t: string) => /^I(?:'|\b)/.test(t) ? t : t[0]!.toLowerCase() + t.slice(1);
function fill(form: string, s: Slots) {
  let missing = false;
  const text = form.replace(/\{(\w+)\}/g, (_, k: keyof Slots) => s[k] ?? (missing = true, ""));
  return missing ? undefined : cap(text);
}
/** How one person words things: manner, closeness to this listener, and a personal choice among the licensed forms. */
export interface Voice {
  manner?: Manner | undefined; close?: boolean; who?: string; opening?: boolean;
  /** From this person's voice sheet: own forms for lines of the table, own endings for "and you?", and how near the listener is. */
  own?: Readonly<Record<string, TalkWays>> | undefined; back?: TalkWays | undefined; near?: TalkNear;
  /** Spoken forms: a child has own wordings, and a wording must fit the number of its thing. */
  spoken?: boolean | undefined;
}
/** The ways for one listener: somebody close may also hear what a known person hears. */
export const waysFor = (ways: TalkWays | undefined, near: TalkNear): readonly string[] => ways?.[near]?.length ? ways[near] : near === "close" ? ways?.known ?? [] : [];
/** Every licensed wording of one chosen line, in this speaker's own voice. */
export function render(id: string, s: Slots, voice: Voice = {}, bridge = false, askBack = false) {
  const fam = family(id), who = voice.who;
  const young = voice.manner === "young" ? voice.spoken && fam.child || fam.young : undefined, fits = (form: string) => !voice.spoken || agrees(form, s.item);
  let pool = (young ?? [...voice.close && fam.short || [], ...fam.forms]).filter(fits);
  // Two people rarely pick the same half of the wordings, so homes do not echo each other.
  if (who && pool.length > 2) pool = [...pool].sort((a, b) => fnv(who + "/" + a) - fnv(who + "/" + b)).slice(0, Math.max(2, pool.length >> 1));
  const own = waysFor(voice.own?.[id], voice.near ?? "known").filter(fits), backs = waysFor(voice.back, voice.near ?? "known");
  if (own.length) pool = id === "ack" ? [...new Set([...own, ...pool])] : own;
  const set = fam.move === "tell" ? TELL_OPENERS : ASK_OPENERS;
  const opener = who && !own.length && voice.opening && !bridge && ["tell", "ask", "offer", "together"].includes(fam.move) && fnv(who + "/" + id + "/" + JSON.stringify(s)) % 4 === 0
    ? set[fnv(who + "/opener") % set.length]! : "";
  return pool.flatMap(form => {
    const text = fill(form, s);
    if (!text) return [];
    const line = bridge ? BRIDGE + low(text) : opener ? opener + low(text) : text;
    return [askBack ? line + (backs.length ? " " + backs[fnv((who ?? "") + "/" + line) % backs.length] : BACK) : line];
  });
}

// The wording with the most fixed letters is read first, so that an open slot never swallows another line.
const patternsOf = (table: readonly Family[]) => table.flatMap(fam => [...fam.forms, ...fam.young ?? [], ...fam.short ?? [], ...fam.child ?? []].map(form => ({ fam, open: (form.match(/\{/g) ?? []).length, fixed: form.replace(/\{\w+\}/g, "").length,
  re: new RegExp("^" + form.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\\?\{(\w+)\\?\}/g, "(?<$1>.+?)") + "$", "i") }))).sort((a, b) => b.fixed - a.fixed || a.open - b.open);
const patterns = patternsOf(FAMILIES), fitting = patternsOf(FITTING);
/** `kind`: what the line is to its hearer, when the speaker's voice sheet says it. */
export interface Parsed { family: Family; slots: Slots; bridge: boolean; askBack: boolean; kind?: LineKind; /** Their written reply to my own line. */ chain?: boolean }
/** A plain answer of the rule "an answer answers", read back. */
export function parseFitting(text: string): Parsed | undefined {
  const found = fitting.find(x => x.re.test(text.trim()));
  return found && { family: found.fam, slots: {}, bridge: false, askBack: false };
}
/** What a clearly heard line means to its listener. Undefined for words outside the table. */
export function parse(text: string): Parsed | undefined {
  let rest = text.trim();
  const askBack = rest.endsWith(BACK);
  if (askBack) rest = rest.slice(0, -BACK.length);
  const bridge = rest.startsWith(BRIDGE);
  if (bridge) rest = cap(rest.slice(BRIDGE.length));
  const opener = OPENERS.find(o => rest.startsWith(o));
  if (opener) rest = cap(rest.slice(opener.length));
  for (const { fam, re } of patterns) {
    const m = re.exec(rest);
    if (m) return { family: fam, slots: { ...m.groups, ...(m.groups?.item && { item: m.groups.item.toLowerCase() }) }, bridge, askBack };
  }
  return undefined;
}

const GERUND: Record<string, string> = { "cut cardboard": "cutting cardboard", "sew mask": "sewing a mask", hem: "hemming", "use laptop": "working on the laptop",
  "take shower": "taking a shower", "look outside": "looking outside", "lie down": "lying down", watch: "watching TV", "wash hands": "washing my hands",
  "brush teeth": "brushing my teeth", "wash face": "washing my face", "write list": "writing a list", "get snack": "getting a snack",
  "make mate": "making mate", "make coffee": "making coffee", "make tea": "making tea", "unpack groceries": "unpacking the groceries", practice: "practising", play: "playing" };
/** "draw" to "drawing". An unknown action still gets a regular form. */
export function gerund(action: string) {
  const known = GERUND[action];
  if (known) return known;
  const [verb = "", ...rest] = action.split(" ");
  const ing = /[^aeiou]e$/.test(verb) ? verb.slice(0, -1) + "ing" : /^[^aeiou]*[aeiou][bdgmnprt]$/.test(verb) ? verb + verb.at(-1) + "ing" : verb + "ing";
  return [ing, ...rest].join(" ");
}
