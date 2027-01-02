// The rule "an answer answers". A reply fits the line that was heard, and an opening needs a cause that holds now.
// Everything here is one person's own: written replies of the own voice sheet, the kind of the heard line, own facts.
// A written chain stays together: the opening, the listener's written reply, the opener's written next line. Nothing general stands in between.
import { LINE_KINDS, type LineKind, type Parsed, type Slots } from "./personal-talk-lines.ts";
import { wordsOf } from "./personal-talk-near.ts";
import { COMMON_WORDS } from "./personal-talk-voice-words.ts";
import type { HeardTalk, OwnReply, TalkOther, TalkSelf, TalkSource, Written } from "./personal-talk-types.ts";
import type { Relation } from "./personal-types.ts";

/** In talk a brother or a sister is close, like a friend. `tie`: the kind of my tie to this person, when I have one. */
export const talkRelation = (relation: Relation, tie: string | undefined): Relation => relation === "familiar" && !!tie && /sibling|brother|sister/i.test(tie) ? "friend" : relation;

export const WAYS = ["willing", "short", "not_now", "yes", "no", "gives", "place", "none", "using"] as const;
export type Way = typeof WAYS[number];
/** What I say after their reply to my own line. `null`: nothing more is needed. `way`: which of their replies it was. */
export interface OwnNext { to: string; own: string; reply: string; line: string | null; way?: Way }
/** One written opening of a move to one person. A drink or a thing that is asked for stands as {thing}. */
export interface Chain { to: string; move: string; line: string }
/** The optional parts of a voice sheet for this rule. A sheet without them loads as before.
 * `kinds`: what each own line is to its hearer. `causes`: what must hold now for a subject line to open a talk. `not_for`: who never hears a line.
 * `chains`: the written openings of the moves. With this part only written lines speak. `moments`: my lines at a till and at a visit, by move and role, in sets. */
export interface Fitting { kinds?: Record<string, LineKind>; causes?: Record<string, string[]>; not_for?: Record<string, string[]>; replies?: OwnReply[]; next?: OwnNext[]; chains?: Chain[]; moments?: Record<string, Record<string, string[]>> }

/** The line of the general table that a move stands for: the typed meaning of a written opening. A request for a thing has none: it is read by `asksFor`. */
const CHAIN_FAMILY: Readonly<Record<string, string>> = { offer_drink: "offer.drink", make_drink: "together.drink", food_ready: "offer.food", eat_together: "together.eat", join_watch: "together.watch", leaving: "plan.soon", back_home: "home.back",
  morning: "hello", hello: "hello", bye: "bye", part: "bye" };
const ASK_FAMILY: Readonly<Record<string, string>> = { draw: "ask.draw", read: "ask.read", cook: "ask.cook", watch: "ask.watch", sew: "ask.sew" };
const asks = (line: string) => line.trim().endsWith("?");
/** `line`: the words. A word of a quiet moment at home (rule "more to say") is a question or not by its own words. */
export const chainFamily = (move: string, line = "") => move === "home_talk" ? asks(line) ? "home.ask" : "home.talk" : CHAIN_FAMILY[move] ?? (move.startsWith("done/") ? "done" : move.startsWith("ask_act/") ? ASK_FAMILY[move.slice(8)] ?? "ask.work" : undefined);
/** What a written opening is to its hearer. */
export const chainKind = (move: string, line = ""): LineKind => move === "home_talk" ? asks(line) ? "open" : "statement" : /^(?:morning|hello|bye|part)$/.test(move) ? "greeting" : /^(?:done\/|leaving$|back_home$)/.test(move) ? "statement" : move.startsWith("ask_act/") ? "open" : move === "ask_thing" ? "request" : "yes_no";
/** A line with slots as a pattern, or nothing for a line without one. */
export const slotPattern = (line: string) => line.includes("{") ? new RegExp("^" + line.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\\?\{(\w+)\\?\}/g, "(?<$1>.+?)") + "$", "i") : undefined;
export const fillSlots = (line: string, slots: Readonly<Record<string, string | undefined>>) => line.replace(/\{(\w+)\}/g, (all, k: string) => slots[k] ?? all);

export const CAUSE_ACTS: Readonly<Record<string, RegExp>> = { draw: /^(?:draw|sketch)/, read: /^read/, cook: /^cook/, eat: /^(?:eat|get snack)/, drink: /^(?:drink|pour cup|make (?:mate|coffee|tea))/, watch: /^watch/,
  sew: /^(?:sew|hem|knit)/, write: /^write/, laptop: /laptop/, build: /cardboard/, play: /^(?:play|practice)/, window: /^look outside/, rest: /^(?:rest|lie down)/ };
const PLAIN_CAUSES = ["any", "knows", "back", "leaving", "morning", "evening", "follow", "never"];
const cause = (c: unknown) => typeof c === "string" && (PLAIN_CAUSES.includes(c) || /^(?:speaker|listener):\w+$/.test(c) && c.split(":")[1]! in CAUSE_ACTS);
/** What I can tell of this moment from my own facts. */
export interface Moment { mine?: string | undefined; theirs?: string | undefined; knows: boolean; back: boolean; leaving: boolean; minute: number }
/** Does every cause of an opening hold now? "follow" and "never" hold for no opening. */
export const causesHold = (causes: readonly string[], m: Moment) => causes.length > 0 && causes.every(c => c === "any" || c === "knows" && m.knows || c === "back" && m.back || c === "leaving" && m.leaving
  || c === "morning" && m.minute % 1440 < 660 || c === "evening" && m.minute % 1440 >= 1230
  || c.startsWith("speaker:") && !!m.mine && CAUSE_ACTS[c.slice(8)]!.test(m.mine) || c.startsWith("listener:") && !!m.theirs && CAUSE_ACTS[c.slice(9)]!.test(m.theirs));

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const said = (v: unknown, slots: readonly string[] = ["thing", "room"]): v is string => typeof v === "string" && !!v.trim() && v.trim().split(/\s+/).length <= 30 && !/\d/.test(v) && [...v.matchAll(/\{(\w+)\}/g)].every(m => slots.includes(m[1]!));
/** Checks the parts of this rule in a raw sheet. A bad entry is left out and named. `lines`: the lines that the checked sheet holds.
 * A written line may not hold a word that only a matter hidden from its hearer holds. */
export function checkFitting(raw: Record<string, unknown>, lines: ReadonlySet<string>, subjects: readonly { quote: string; not_to?: readonly string[] | "anybody" }[], out: (where: string, line: unknown, why: string) => void): Fitting {
  const hiddenFrom = new Map<string, Set<string>>();
  const hidden = (who: string) => {
    let words = hiddenFrom.get(who);
    if (!words) {
      const hides = (s: { not_to?: readonly string[] | "anybody" }) => s.not_to === "anybody" || !!s.not_to?.includes(who), open = new Set(subjects.filter(s => !hides(s)).flatMap(s => wordsOf(s.quote)));
      // The hearer's own name gives nothing away, though the hidden matter may hold it.
      hiddenFrom.set(who, words = new Set(subjects.filter(hides).flatMap(s => wordsOf(s.quote)).filter(w => w.length > 4 && !open.has(w) && !COMMON_WORDS.has(w) && !wordsOf(who).includes(w))));
    }
    return words;
  };
  const gives = (line: string, who: string) => wordsOf(line).some(w => hidden(who).has(w));
  const map = <T>(name: "kinds" | "causes" | "not_for", ok: (v: unknown) => v is T) => {
    const kept: Record<string, T> = {};
    for (const [line, v] of Object.entries(record(raw[name]) ? raw[name] : {})) if (!lines.has(line)) out(name, line, "no such line in this sheet"); else if (!ok(v)) out(name, line, "not a value for " + name); else kept[line] = v;
    return Object.keys(kept).length ? kept : undefined;
  };
  const kinds = map("kinds", (v): v is LineKind => LINE_KINDS.includes(v as LineKind)), causes = map("causes", (v): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= 2 && v.every(cause));
  const notFor = map("not_for", (v): v is string[] => Array.isArray(v) && v.every(x => typeof x === "string"));
  const replies: OwnReply[] = [], next: OwnNext[] = [];
  for (const r of (Array.isArray(raw.replies) ? raw.replies : []).filter(record)) {
    if (typeof r.from !== "string" || typeof r.heard !== "string") { out("replies", r.heard, "needs from and heard"); continue; }
    const kept: OwnReply = { from: r.from, heard: r.heard };
    for (const way of WAYS) if (r[way] !== undefined) { if (!said(r[way])) out("replies/" + way, r[way], "not a line without a number"); else if (gives(r[way], r.from)) out("replies/" + way, r[way], "gives away what is hidden from " + r.from); else kept[way] = r[way].trim(); }
    if (WAYS.some(way => kept[way])) replies.push(kept);
  }
  for (const n of (Array.isArray(raw.next) ? raw.next : []).filter(record)) {
    if (typeof n.to !== "string" || typeof n.own !== "string" || typeof n.reply !== "string") { out("next", n.own, "needs to, own and reply"); continue; }
    if (n.line !== null && !said(n.line)) { out("next", n.line, "not a line without a number"); continue; }
    const way = WAYS.includes(n.way as Way) ? { way: n.way as Way } : {}, hides = n.line !== null && gives(n.line, n.to);
    if (hides) out("next", n.line, "gives away what is hidden from " + n.to);
    next.push({ to: n.to, own: n.own, reply: n.reply, line: n.line === null || hides ? null : n.line.trim(), ...way });
  }
  const chains: Chain[] = [], moments: Record<string, Record<string, string[]>> = {};
  for (const c of (Array.isArray(raw.chains) ? raw.chains : []).filter(record)) {
    if (typeof c.to !== "string" || typeof c.move !== "string" || !chainFamily(c.move) && c.move !== "ask_thing") out("chains", c.line, "needs to and a known move");
    else if (!said(c.line, ["thing"])) out("chains", c.line, "not a line without a number");
    else if (gives(c.line, c.to)) out("chains", c.line, "gives away what is hidden from " + c.to);
    else chains.push({ to: c.to, move: c.move, line: c.line.trim() });
  }
  for (const [move, sets] of Object.entries(record(raw.moments) ? raw.moments : {})) for (const [set, list] of Object.entries(record(sets) ? sets : {})) for (const line of Array.isArray(list) ? list : []) {
    if (!said(line, ["item", "price", "drink"])) out("moments/" + move + "/" + set, line, "not a line without a number"); else ((moments[move] ??= {})[set] ??= []).push(line.trim());
  }
  return { ...(kinds && { kinds }), ...(causes && { causes }), ...(notFor && { not_for: notFor }), ...(replies.length && { replies }), ...(next.length && { next }), ...(chains.length && { chains }), ...(Object.keys(moments).length && { moments }) };
}

export function writtenOf(sheet: Fitting, moment: (to: TalkOther, line: string) => Moment): Written {
  // A line with a slot is found by its pattern, and what the slot held goes into the answer.
  const replies = new Map<string, OwnReply>(), open: { from: string; re: RegExp; reply: OwnReply }[] = [], next = new Map<string, OwnNext>(), later: { n: OwnNext; own?: RegExp | undefined; reply?: RegExp | undefined }[] = [];
  for (const r of sheet.replies ?? []) { const re = slotPattern(r.heard); if (re) open.push({ from: r.from, re, reply: r }); else replies.set(r.from + "|" + r.heard, r); }
  for (const n of sheet.next ?? []) { const own = slotPattern(n.own), reply = slotPattern(n.reply); if (own || reply) later.push({ n, own, reply }); else next.set(n.to + "|" + n.own + "|" + n.reply, n); }
  const fits = (re: RegExp | undefined, line: string, text: string) => re ? re.exec(text) : line === text ? ([] as unknown as RegExpExecArray) : null;
  return {
    replies: (from, heard) => {
      const exact = replies.get(from + "|" + heard);
      if (exact) return exact;
      for (const o of open) { const m = o.from === from && o.re.exec(heard); if (m) return Object.fromEntries(Object.entries(o.reply).map(([k, v]) => [k, k === "from" || k === "heard" ? v : fillSlots(v, m.groups ?? {})])) as unknown as OwnReply; }
      return;
    },
    next: (to, own, reply) => {
      const exact = next.get(to + "|" + own + "|" + reply);
      if (exact) return { line: exact.line, way: exact.way ?? "reply" };
      for (const { n, own: a, reply: b } of later) { const m = n.to === to && fits(a, n.own, own), k = m && fits(b, n.reply, reply); if (m && k) return { line: n.line === null ? null : fillSlots(n.line, { ...m.groups, ...k.groups }), way: n.way ?? "reply" }; }
      return;
    },
    // A sheet without causes is an older sheet: its lines open as before. With causes, a line without one stays unsaid.
    opens: (line, to) => !sheet.not_for?.[line]?.includes(to.id) && (!sheet.causes || causesHold(sheet.causes[line] ?? [], moment(to, line))),
    chain: (to, move, thing) => (sheet.chains ?? []).filter(c => c.to === to && c.move === move).map(c => fillSlots(c.line, { thing })).filter(l => !l.includes("{")),
    moveOf: (id, key) => {
      const act = key.replace(/^(?:seen|done)\//, ""), kind = Object.keys(CAUSE_ACTS).find(a => CAUSE_ACTS[a]!.test(act));
      return id === "done" ? kind && "done/" + kind : id.startsWith("ask.") ? kind && "ask_act/" + kind : Object.keys(CHAIN_FAMILY).find(m => CHAIN_FAMILY[m] === id && id !== "hello" && id !== "bye");
    },
  };
}

type Reason = [string, number];
type Add = (o: TalkOther, id: string, slots: Slots, key: string, sources: TalkSource[], reasons: Reason[], more: { replyTo?: string; subject?: string; lines?: string[] }) => void;
const ASKING: readonly (LineKind | undefined)[] = ["yes_no", "choice", "open", "request"];
/** The lines that everybody has and that a person may still say when only written lines speak: a plain honest answer, and a short closing word. */
export const PLAIN: ReadonlySet<string> = new Set(["ans.none", "ans.maybe", "ans.choice", "req.see", "ack"]);
/** A nod answers news or a statement, and only at once: three seconds after the line it is late. An answer that says nothing ("Not sure.") gets no nod: then silence. */
export const mayNod = (p: Parsed, h: HeardTalk, now: number) => now - h.at <= 3 && !h.text.endsWith("?") && !p.family.asks && !PLAIN.has(p.family.id) && (p.kind ? p.kind === "news" || p.kind === "statement" : p.family.move === "tell" || p.family.move === "answer" || p.family.id === "own.last");
/** The reply of this rule to a heard line. True: the line is dealt with, and no general reply is added.
 * `own`: my last line to this person. `wrote`: my last written reply to them. `mine`: my written replies to this line. `nod`: adds a nod to my choices. */
export function fitReply(x: { self: TalkSelf; o: TalkOther; h: HeardTalk; p: Parsed; own: string | undefined; wrote: { at: number; asked: boolean } | undefined; mine: OwnReply | undefined; close: boolean; add: Add; nod: () => void }): boolean {
  const { self, o, h, p, add, mine } = x, fam = p.family, text = h.text, more = { replyTo: h.line, subject: fam.subject || "mind" };
  const q: Reason = ["asked a question", 9], spoken: Reason = ["spoken to", 3 + 2 * self.sociability];
  const plain = (id: string, key: string, why: string, lead = q) => add(o, id, {}, key + "/" + h.line, ["heard"], [lead, [why, 1]], more);
  // Their reply to my own line: my written next line, and nothing else.
  if (p.chain || fam.id === "own.reply") {
    const line = x.own === undefined ? undefined : self.written?.next(o.id, x.own, text)?.line, asks = text.endsWith("?");
    if (line) add(o, asks ? "own.answer" : "own.last", {}, "next/" + h.line, ["heard", "mind"], asks ? [q, ["they ask about what I said", 2]] : [spoken, ["a last word", .6]], { ...more, lines: [line] });
    // They asked, and I have no line for it, or none that I may say to them: a plain short word, never silence.
    else if (asks) plain("ans.none", "none", "I know no better answer");
    return true;
  }
  // Their next line after my written reply. I close it when I had asked, else it is over. A new question of theirs is a new matter.
  if (x.wrote && self.now - x.wrote.at < 25 && !fam.asks && !ASKING.includes(p.kind)) {
    // A next line that asks ("Why me?") gets a plain word. Nobody wrote more, and a question does not stay open.
    if (text.endsWith("?")) plain("ans.none", "none", "I know no better answer");
    // A closing word of theirs is the end: two people who both asked would else close for ever. An answer that says nothing ("Not sure.") ends it too: then silence.
    else if (fam.move !== "ack" && !PLAIN.has(fam.id) && (x.wrote.asked || fam.id === "own.answer")) { x.nod(); add(o, "ack", {}, "close/" + h.line, ["heard"], [spoken, ["short answer", .2]], more); }
    return true;
  }
  if (fam.id === "own.answer" || fam.id === "own.last") return true;
  // My own written replies to this line of this person. Yes and no to an offer are chosen by what I want: the general reply does that, in my written words.
  const lead = ASKING.includes(p.kind) ? q : spoken, wants = fam.asks === "want" || fam.asks === "join";
  if (mine && wants && (mine.yes || mine.no)) return false;
  if (mine) {
    // Willing, short or not now, by my mood, my work and who they are to me.
    if (mine.willing) add(o, "own.willing", {}, "own/willing/" + h.line, ["heard", "mind"], [lead, ["glad to talk", 1 + 1.6 * self.company + 1.2 * o.warmth]], { ...more, lines: [mine.willing] });
    if (mine.short) add(o, "own.short", {}, "own/short/" + h.line, ["heard", "mind"], [lead, ["few words are enough", 1.4 + 1.4 * (1 - self.sociability) + (self.busy ? 1 : 0)]], { ...more, lines: [mine.short] });
    if (mine.not_now) add(o, "own.later", {}, "own/later/" + h.line, ["heard", "mind"], [lead, ["not now", (self.busy ? 2.6 : 0) + 1.8 * self.tiredness + 1.2 * (1 - self.company) - 1.4]], { ...more, lines: [mine.not_now] });
    return true;
  }
  if (self.strict) {
    // Nobody wrote a reply to this line. A question still gets a plain honest word. Anything else gets a nod at once, or nothing.
    const kind = p.kind ?? (wants ? "request" : fam.asks || text.endsWith("?") ? "open" : undefined);
    if (kind === "open") plain("ans.none", "none", "I know no better answer");
    else if (kind === "choice") plain("ans.choice", "choice", "either is fine with me");
    else if (kind === "request") plain("req.see", "request", "I can not do it now");
    else if (kind === "yes_no") { plain("ans.maybe", "maybe", "an honest short answer", spoken); plain("ans.none", "none", "I do not know it", spoken); }
    else if (fam.move !== "ack" && fam.move !== "accept" && fam.move !== "decline") x.nod();
    return true;
  }
  if (fam.asks || p.askBack || fam.move !== "tell") return false;
  // "I'm off to the shop. Need anything?": a question at the end of a plan asks what I want. I have no such wish on my list, and a nod would be a yes.
  if (fam.subject === "plan" && ASKING.includes(p.kind)) { add(o, "want.no", {}, "no/" + h.line, ["heard"], [q, ["I need nothing", 1]], more); return true; }
  // No written reply. The kind of the line says what fits.
  switch (p.kind ?? (fam.subject === "worry" ? "trouble" : undefined)) {
    case "open": plain("ans.none", "none", "I know no better answer"); return true;
    case "choice": plain("ans.choice", "choice", "either is fine with me"); return true;
    case "request": plain("req.see", "request", "I can not do it now"); return true;
    case "yes_no":
      add(o, "ans.maybe", {}, "maybe/" + h.line, ["heard"], [spoken, ["an honest short answer", 1.2]], more);
      add(o, "ans.none", {}, "none/" + h.line, ["heard"], [spoken, ["I do not know it", .6]], more);
      return true;
    case "trouble":
      add(o, "ack.worry", {}, h.line, ["heard"], [spoken, ["short answer", .8 + (self.busy ? 1.2 : 0)]], more);
      if (fam.subject === "worry" && x.close) add(o, "ask.worry", {}, "care/" + h.line, ["heard"], [spoken, ["I care how they are", .6 + 2 * o.warmth]], more);
      return true;
    default: return false;
  }
}
