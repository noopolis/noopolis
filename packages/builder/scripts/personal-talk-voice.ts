// One person's own ways of saying things (form voice-1). A model writes the sheet once, when the world is written.
// While the clock runs nothing here asks a model: a line is picked from the sheet, and a heard line is read from it.
import { chainFamily, chainKind, checkFitting, slotPattern, WAYS, type Fitting } from "./personal-talk-fit.ts";
import { FAMILIES, family, parse, parseFitting, waysFor, type Asks, type LineKind, type Parsed, type Slots } from "./personal-talk-lines.ts";
import { wordsOf } from "./personal-talk-near.ts";
import type { Fit } from "./personal-talk-types.ts";
import type { Relation, TalkNear, TalkSubject, TalkWays } from "./personal-types.ts";
import { COMMON_WORDS, TIME_WORDS } from "./personal-talk-voice-words.ts";

export type Nearness = TalkNear;
export type Ways = TalkWays;
/** The common moves a sheet may word, the lines of the general table they stand for, and the slot each needs. */
export const VOICE_MOVES = {
  greet: { families: [], slot: undefined }, thank: { families: [], slot: undefined }, ask_back: { families: [], slot: undefined },
  ask_how: { families: ["ask.work"], slot: undefined }, comfort: { families: ["ack.worry"], slot: undefined },
  offer: { families: ["offer.drink", "offer.food"], slot: "item" }, accept: { families: ["want.yes", "join.yes"], slot: undefined },
  decline: { families: ["want.no", "join.no"], slot: undefined }, doing: { families: ["doing"], slot: "doing" }, end: { families: ["ack"], slot: undefined },
  // The second round: what the runs with sheets still took from the general table. A sheet without them loads as before.
  ask_day: { families: ["ask.day"], slot: undefined }, ask_plan: { families: ["ask.goal"], slot: undefined },
  ask_worry: { families: ["ask.worry"], slot: undefined }, ask_worry_later: { families: ["ask.worry.still"], slot: undefined },
  just_started: { families: ["ans.start", "ans.read.start"], slot: undefined }, halfway: { families: ["ans.mid"], slot: undefined }, nearly_done: { families: ["ans.end"], slot: undefined },
  nothing_special: { families: ["ans.plain", "ans.idle", "ans.day.none", "ans.day.some"], slot: undefined }, no_news: { families: ["ans.same", "ans.goal.no"], slot: undefined },
  weighs: { families: ["ans.worry.heavy"], slot: undefined }, leaving: { families: ["plan.soon"], slot: "place" }, going: { families: ["plan.later", "plan"], slot: "place" },
  send_off: { families: ["ack.care"], slot: undefined }, finished: { families: ["done"], slot: undefined },
} as const satisfies Record<string, { families: readonly string[]; slot: string | undefined }>;
export type VoiceMove = keyof typeof VOICE_MOVES;
export interface VoiceSubject {
  part: "worries" | "aims" | "mind" | "people";
  /** The words of the card that hold it, as the life record quotes them. */
  quote: string;
  weight?: 1 | 2 | 3;
  /** People on the card who know it already: they live with it, were there, or were told. */
  knows?: string[];
  /** People it is hidden from, or "anybody". */
  not_to?: string[] | "anybody";
  first?: Ways;
  later?: Ways;
}
export interface VoiceSheet extends Fitting { form: "voice-1"; person: string; by?: string; age?: number; manner?: string; subjects: VoiceSubject[]; moves: Partial<Record<VoiceMove, Ways>> }
export interface Left { person: string; where: string; line: string; why: string }
/** What the checker may hold a line against: all text of the card, the ids on it, and the quotes the life record marks secret. */
export interface VoiceCard { texts: readonly string[]; ids: readonly string[]; secrets?: readonly string[] }

const NEAR: readonly Nearness[] = ["close", "known", "stranger"];
const plain = (line: string) => line.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9{} ]+/g, " ").replace(/\s+/g, " ").trim();
// The lines that everybody has: the talk table, and the plain greetings and thanks of the basic wording.
const TABLE = new Set([...FAMILIES.flatMap(f => [...f.forms, ...f.young ?? [], ...f.short ?? []]), "Hello.", "Hey there.", "Hi.", "Hi there.", "Hey.", "Thanks.", "Thank you."].map(plain));
const GENERAL = FAMILIES.flatMap(f => [...f.forms, ...f.young ?? [], ...f.short ?? []]).flatMap(wordsOf);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const nearness = (relation: Relation): Nearness => relation === "unfamiliar" ? "stranger" : relation === "familiar" ? "known" : "close";

/** Checks one sheet. A bad line is left out and named with its reason. Nothing is repaired.
 * Without a card only the checks that need no text are made: form, slots, length, the general table, time words.
 * A word that neither the card nor everyday speech holds removes nothing: the line is kept and marked, for a reader to judge. */
export function checkVoice(raw: unknown, card?: VoiceCard): { sheet?: VoiceSheet; left: Left[]; marked: Left[] } {
  const left: Left[] = [], marked: Left[] = [], person = record(raw) && typeof raw.person === "string" ? raw.person : "?";
  const out = (where: string, line: unknown, why: string) => { left.push({ person, where, line: typeof line === "string" ? line : JSON.stringify(line) ?? "", why }); };
  if (!record(raw) || raw.form !== "voice-1" || person === "?") { out("sheet", "", "not a sheet of the form voice-1 with a person"); return { left, marked }; }
  const known = card && new Set([...card.texts.flatMap(wordsOf), ...COMMON_WORDS, ...GENERAL]), text = card?.texts.join("\n") ?? "";
  const subjects = (Array.isArray(raw.subjects) ? raw.subjects : []).filter(record), seen = new Set<string>();
  // A word that only a secret holds gives the secret away wherever it stands.
  const hides = (s: Record<string, unknown>) => s.not_to === "anybody" || Array.isArray(s.not_to) && s.not_to.length > 0 || !!card?.secrets?.includes(String(s.quote));
  const open = new Set(subjects.filter(s => !hides(s)).flatMap(s => wordsOf(String(s.quote))));
  const secret = new Set(subjects.filter(hides).flatMap(s => wordsOf(String(s.quote))).filter(w => w.length > 4 && !open.has(w) && !COMMON_WORDS.has(w)));
  // A closing word may equal a line of the table, and only the question about the day may say "today": there it is true on any day.
  function fault(line: unknown, slot: string | undefined, own?: Record<string, unknown>, move?: string): string | undefined {
    if (typeof line !== "string" || !line.trim()) return "not a line";
    const words = line.trim().split(/\s+/), slots = [...line.matchAll(/\{(\w+)\}/g)].map(m => m[1]);
    if (words.length > 14) return "more than 14 words";
    if (slots.some(s => s !== slot) || slots.length > 1 || !!slot !== !!slots.length) return slot ? "needs the slot {" + slot + "} once and no other" : "no slot may stand here";
    if (move !== "end" && TABLE.has(plain(line))) return "equal to a line of the general table";
    if (seen.has(plain(line))) return "twice in this sheet";
    if (/\d/.test(line) || TIME_WORDS.test(move === "ask_day" ? line.replace(/\btoday\b/gi, " ") : line)) return "a date, an hour or a time word that can be wrong later";
    const bare = line.replace(/\{\w+\}/g, " ");
    if (wordsOf(bare).some(w => secret.has(w) && !(own && hides(own) && wordsOf(String(own.quote)).includes(w)))) return "gives away what is hidden";
    if (!known) return;
    const name = [...bare.matchAll(/(?<=[\p{L},;:'’] )\p{Lu}[\p{L}'’-]+/gu)].map(m => m[0]).find(n => n !== "I" && !/^I['’]/.test(n) && !text.includes(n.replace(/['’]s$/, "")) && !wordsOf(n).every(w => COMMON_WORDS.has(w)));
    return name ? "a name that is not on the card: " + name : undefined;
  }
  function ways(raw: unknown, where: string, slot: string | undefined, own?: Record<string, unknown>, move?: string): Ways {
    const kept: Ways = {};
    if (!record(raw)) return kept;
    for (const near of NEAR) for (const line of Array.isArray(raw[near]) ? raw[near] as unknown[] : []) {
      const why = fault(line, slot, own, move);
      if (why) { out(where + "/" + near, line, why); continue; }
      const text = (line as string).trim(), word = known && wordsOf(text.replace(/\{\w+\}/g, " ")).find(w => w.length > 3 && !known.has(w));
      if (word) marked.push({ person, where: where + "/" + near, line: text, why: "a word that neither the card nor everyday speech holds: " + word });
      seen.add(plain(text));
      (kept[near] ??= []).push(text);
    }
    return kept;
  }
  const sheet: VoiceSheet = { form: "voice-1", person, ...(typeof raw.by === "string" && { by: raw.by }), ...(typeof raw.age === "number" && { age: raw.age }),
    ...(typeof raw.manner === "string" && { manner: raw.manner }), subjects: [], moves: {} };
  for (const [n, s] of subjects.entries()) {
    const where = "subjects/" + (n + 1), part = s.part as VoiceSubject["part"];
    if (!["worries", "aims", "mind", "people"].includes(part) || typeof s.quote !== "string") { out(where, s.quote, "needs a part and a quote"); continue; }
    if (card && !text.includes(s.quote)) { out(where, s.quote, "the quote is not in the card"); continue; }
    const ids = (v: unknown, name: string) => (Array.isArray(v) ? v : []).filter((id): id is string => typeof id === "string" && (!card || card.ids.includes(id) || (out(where + "/" + name, id, "nobody of that id on the card"), false)));
    const notTo = s.not_to === "anybody" ? "anybody" as const : ids(s.not_to, "not_to"), knows = ids(s.knows, "knows");
    // What the record marks secret needs a word to whom it is hidden. Hidden from everybody means no way of saying it.
    if (card?.secrets?.includes(s.quote) && notTo !== "anybody" && !notTo.length) { out(where, s.quote, "the record marks this secret: say in not_to from whom"); continue; }
    if (notTo === "anybody") { for (const w of [s.first, s.later]) for (const near of NEAR) for (const line of record(w) && Array.isArray(w[near]) ? w[near] as unknown[] : []) out(where, line, "hidden from everybody"); }
    const first = notTo === "anybody" ? {} : ways(s.first, where + "/first", undefined, s), later = notTo === "anybody" ? {} : ways(s.later, where + "/later", undefined, s);
    // A stranger hears nothing that is hidden from somebody.
    if (notTo !== "anybody" && notTo.length) for (const w of [first, later]) { for (const line of w.stranger ?? []) out(where + "/stranger", line, "hidden from somebody, so not for a stranger"); delete w.stranger; }
    sheet.subjects.push({ part, quote: s.quote, ...([1, 2, 3].includes(s.weight as number) && { weight: s.weight as 1 | 2 | 3 }), ...(knows.length && { knows }),
      ...((notTo === "anybody" || notTo.length) && { not_to: notTo }), ...(Object.keys(first).length && { first }), ...(Object.keys(later).length && { later }) });
  }
  for (const [move, value] of Object.entries(record(raw.moves) ? raw.moves : {})) {
    if (!(move in VOICE_MOVES)) { out("moves/" + move, "", "no such move"); continue; }
    // The last word of a talk may be one that everybody has: it joins the general ones, and a double is said once.
    const kept = ways(value, "moves/" + move, VOICE_MOVES[move as VoiceMove].slot, undefined, move);
    if (Object.keys(kept).length) sheet.moves[move as VoiceMove] = kept;
  }
  Object.assign(sheet, checkFitting(raw, new Set(sheetLines(structuredClone(sheet)).map(l => l.line)), sheet.subjects, out));
  return { sheet, left, marked };
}

/** Adds the moves of a later round to a sheet as it was written. New lines come behind the old ones, and a double is left out. The check comes after. */
export function addMoves(raw: Record<string, unknown>, more: Record<string, unknown>): Record<string, unknown> {
  const moves: Record<string, Record<string, unknown[]>> = {};
  for (const source of [raw.moves, more.moves]) for (const [move, ways] of Object.entries(record(source) ? source : {})) for (const near of NEAR) {
    const lines = record(ways) && Array.isArray(ways[near]) ? ways[near] as unknown[] : [], kept = (moves[move] ??= {})[near] ?? [];
    if (lines.length) moves[move][near] = [...kept, ...lines.filter(l => !kept.includes(l))];
  }
  return { ...raw, moves };
}

/** Every line of a checked sheet with its number, in a fixed order. With `drop`, the lines of those numbers are taken out of the sheet. */
export function sheetLines(sheet: VoiceSheet, drop?: ReadonlySet<number>): { n: number; where: string; line: string }[] {
  const out: { n: number; where: string; line: string }[] = [];
  const walk = (where: string, ways: Ways | undefined) => {
    for (const near of NEAR) {
      const lines = ways?.[near];
      if (!ways || !lines) continue;
      for (const line of lines) out.push({ n: out.length + 1, where: where + "/" + near, line });
      const kept = drop ? lines.filter((_, i) => !drop.has(out.length - lines.length + i + 1)) : lines;
      if (kept.length) ways[near] = kept; else delete ways[near];
    }
  };
  sheet.subjects.forEach((s, i) => { walk("subjects/" + (i + 1) + "/first", s.first); walk("subjects/" + (i + 1) + "/later", s.later); });
  for (const [move, ways] of Object.entries(sheet.moves)) walk("moves/" + move, ways);
  return out;
}

const KIND = { worries: "worry", aims: "aim", mind: "mind", people: "mind" } as const;
/** The subjects of a sheet as talk subjects with their own ways. */
export const voiceSubjects = (sheet: VoiceSheet): TalkSubject[] => sheet.subjects.filter(s => s.not_to !== "anybody" && (s.first || s.later)).map((s, n) => ({
  id: "voice/" + (n + 1), kind: KIND[s.part], form: "clause" as const, words: s.quote, ...(s.weight && { weight: s.weight }), ...(s.knows && { knows: s.knows }),
  ...(s.not_to && { notTo: s.not_to }), ways: { ...(s.first && { first: s.first }), ...(s.later && { later: s.later }) } }));
/** The forms a sheet gives for the lines of the general table. */
export function voiceForms(sheet: VoiceSheet): Record<string, Ways> {
  const forms: Record<string, Ways> = {};
  for (const [move, ways] of Object.entries(sheet.moves)) for (const id of VOICE_MOVES[move as VoiceMove].families) forms[id] = ways;
  return forms;
}

/** `asked`: what the listener asked this speaker last. One line may answer several kinds of question, and the listener takes it as the answer to the own one. */
export interface VoiceReader { read: (text: string, asked?: Asks, fits?: boolean) => Parsed | undefined; /** Is this a written "not now" of some sheet, or the plain one? */ postpones: (text: string) => boolean; greets: (text: string) => boolean; thanks: (text: string) => boolean;
  /** The thing that a written request asks for. */ asksFor: (text: string) => string | undefined; /** The moves at a till or at a visit that some sheet has this line for, a first word before its answer. */ moments: (text: string) => string[] }
const SUBJECT_LINE = { worries: "worry.clause", aims: "goal", mind: "mind.clause", people: "mind.clause" } as const;
const readers = new WeakMap<object, VoiceReader>();
/** How a heard line is understood in a world with sheets: the general table first, then every sheet of that world. Hearing a sentence is not reading a mind. */
export function voiceReader(sheets: readonly VoiceSheet[]): VoiceReader {
  const made = readers.get(sheets);
  if (made) return made;
  const exact = new Map<string, readonly string[]>(), greet = new Set<string>(), thank = new Set<string>(), backs = new Set<string>(), open: { re: RegExp; id: string; kind?: LineKind | undefined }[] = [];
  // For the rule "an answer answers": what a line is to its hearer, and the written replies and next lines of every sheet. The first sheet gives the reading.
  const kinds = new Map<string, LineKind>(), written = new Map<string, string>(), notNow = new Set<string>(), slotted: RegExp[] = [], asking: RegExp[] = [];
  const chains = new Map<string, { id: string; kind: LineKind }>(), chainOpen: { re: RegExp; id: string; kind: LineKind }[] = [], moments = new Map<string, Set<string>>(), momentOpen: { re: RegExp; move: string }[] = [];
  const all = (ways: Ways | undefined) => NEAR.flatMap(n => ways?.[n] ?? []);
  for (const sheet of sheets) {
    for (const [line, kind] of Object.entries(sheet.kinds ?? {})) if (!kinds.has(line)) kinds.set(line, kind);
    for (const r of sheet.replies ?? []) for (const way of WAYS) { const line = r[way], re = line && slotPattern(line); if (re) slotted.push(re); else if (line && !written.has(line)) written.set(line, "own.reply"); }
    for (const c of sheet.chains ?? []) {
      const id = chainFamily(c.move, c.line), re = slotPattern(c.line), kind = chainKind(c.move, c.line);
      if (!id) { if (re) asking.push(re); } else if (re) chainOpen.push({ re, id, kind }); else if (!chains.has(c.line)) chains.set(c.line, { id, kind });
    }
    for (const [key, sets] of Object.entries(sheet.moments ?? {})) for (const line of Object.values(sets).flat()) {
      const move = key.split("/")[0]!, re = slotPattern(line);
      if (re) momentOpen.push({ re, move }); else (moments.get(line) ?? moments.set(line, new Set()).get(line)!).add(move);
    }
    for (const r of sheet.replies ?? []) if (r.not_now) notNow.add(r.not_now);
    for (const n of sheet.next ?? []) if (n.line && !written.has(n.line)) written.set(n.line, n.reply.endsWith("?") ? "own.answer" : "own.last");
    for (const s of sheet.subjects) for (const line of [...all(s.first), ...all(s.later)]) if (!exact.has(line)) exact.set(line, [SUBJECT_LINE[s.part]]);
    for (const [move, ways] of Object.entries(sheet.moves)) for (const line of all(ways)) {
      const ids: readonly string[] = VOICE_MOVES[move as VoiceMove].families, id = ids[0];
      if (move === "greet") greet.add(line); else if (move === "thank") thank.add(line); else if (move === "ask_back") backs.add(line);
      else if (!id) continue;
      else if (line.includes("{")) open.push({ id, kind: sheet.kinds?.[line], re: new RegExp("^" + line.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\\?\{(\w+)\\?\}/g, "(?<$1>.+?)") + "$", "i") });
      // Yes and no of the first round keep their one reading, so that older recordings with sheets stay exact.
      else if (!exact.has(line)) exact.set(line, move === "accept" || move === "decline" ? [id] : ids);
    }
  }
  const own = (text: string, askBack: boolean, asked?: Asks, fits?: boolean): Parsed | undefined => {
    const ids = exact.get(text), id = ids?.find(i => asked && family(i).answers === asked) ?? ids?.[0], kind = fits ? kinds.get(text) : undefined;
    if (id) return { family: family(id), slots: id === "worry.clause" || id === "mind.clause" || id === "goal" ? { words: text } : {}, bridge: false, askBack, ...(kind && { kind }) };
    for (const { re, id, kind } of open) { const m = re.exec(text); if (m) return { family: family(id), slots: { ...m.groups } as Slots, bridge: false, askBack, ...(fits && kind && { kind }) }; }
    return;
  };
  const chained = (text: string): Parsed | undefined => {
    const exact = chains.get(text);
    if (exact) return { family: family(exact.id), slots: {}, bridge: false, askBack: false, kind: exact.kind };
    for (const { re, id, kind } of chainOpen) { const m = re.exec(text); if (m) return { family: family(id), slots: m.groups?.thing ? { item: m.groups.thing.toLowerCase() } : {}, bridge: false, askBack: false, kind }; }
    return;
  };
  const first = (a: string, b: string) => Number(a.endsWith(".back")) - Number(b.endsWith(".back")) || (a < b ? -1 : 1);
  const reader: VoiceReader = { greets: text => greet.has(text), thanks: text => thank.has(text), postpones: text => notNow.has(text) || parseFitting(text)?.family.id === "req.see",
    asksFor: text => { for (const re of asking) { const thing = re.exec(text)?.groups?.thing; if (thing) return thing.toLowerCase(); } return; },
    moments: text => [...new Set([...moments.get(text) ?? [], ...momentOpen.filter(m => m.re.test(text)).map(m => m.move)])].sort(first),
    read: (text, asked, fits) => {
    // Under the rule "an answer answers" a written opening of a move is read as that move, before anything else.
    const move = fits ? chained(text) : undefined;
    if (move) return move;
    // A whole line of a sheet is read as that line. Then the table, then a line with a personal "and you?" at its end.
    const whole = exact.has(text) ? own(text, false, asked, fits) : parse(text) ?? own(text, false, asked, fits);
    if (whole) return whole;
    const back = [...backs].find(b => text.endsWith(" " + b)), rest = back && text.slice(0, -back.length - 1), general = rest ? parse(rest) : undefined;
    const ended = general ? { ...general, askBack: true } : rest ? own(rest, true, asked, fits) : undefined, line = written.get(text);
    // Last, under the rule "an answer answers": a plain answer, or a written line of some sheet.
    return ended || !fits ? ended : parseFitting(text) ?? (line ?? (slotted.some(re => re.test(text)) ? "own.reply" : undefined) ? { family: family(line ?? "own.reply"), slots: {}, bridge: false, askBack: false } : undefined);
  } };
  readers.set(sheets, reader);
  return reader;
}
const checked = new WeakMap<object, VoiceSheet[]>();
/** The sheets of a run: from the scene, or from the events of a recorded run. Each is checked again, once for the run.
 * They stand in order of person. A heard line can fit the sheets of two people, and the first sheet gives its reading:
 * a replay gets the sheets in the order of the first steps, and must read every line as the run did. */
export function voicesOf(rows: readonly unknown[] | undefined): VoiceSheet[] {
  if (!rows) return [];
  const made = checked.get(rows) ?? rows.flatMap(row => { const { sheet } = checkVoice(row); return sheet ? [sheet] : []; })
    .sort((a, b) => a.person < b.person ? -1 : a.person > b.person ? 1 : 0);
  checked.set(rows, made);
  return made;
}

const CLOSE: readonly Relation[] = ["partner", "parent", "child", "friend"];
/** My own worries, aims and thoughts that are fit for this listener's ears, and how I may say each.
 * `spoke`: we have talked before. `told`: I told this listener before. `link`: which part of my goal an aim is.
 * `sheetOnly`: without ready ways from my sheet I say nothing of it, because its written form is no way to talk. */
export function fitSubjects(subjects: readonly TalkSubject[] | undefined, o: { id: string; name: string; relation: Relation }, spoke: boolean,
  told: (key: string) => boolean, link: (words: string) => number, sheetOnly: boolean): Fit[] {
  const out: Fit[] = [];
  for (const s of subjects ?? []) {
    if (s.notTo === "anybody" || s.notTo?.includes(o.id)) continue;
    if (s.hidden && (!s.about || [o.name, o.id].some(n => n.localeCompare(s.about!, undefined, { sensitivity: "base" }) === 0))) continue;
    const part = s.kind === "aim" ? link(s.words) : -1, key = part >= 0 ? "goal/" + part : "mind/" + s.id;
    const fit = { kind: s.kind, family: s.kind === "aim" ? "goal" : s.kind + "." + s.form, slots: { words: s.words }, key, points: s.kind === "worry" ? .3 + .5 * (s.weight ?? 1) : s.kind === "aim" ? .9 : .7 };
    if (s.ways) {
      // A worry is not the first word of the day, and not for my own child unless the child lives with it.
      if (s.kind === "worry" && (!spoke || o.relation === "child" && !s.knows?.includes(o.id))) continue;
      // Does this listener know it already: lives here, was there, was told? Then only the short later form, or nothing.
      const lines = waysFor(s.knows?.includes(o.id) || told(key) ? s.ways.later : s.ways.first, nearness(o.relation));
      if (lines.length) out.push({ ...fit, lines: [...lines] });
      continue;
    }
    if (sheetOnly || s.kind === "aim") continue;
    // A worry is for somebody close, not for my own child, and not the first words of the day.
    if (s.kind === "worry" && (!CLOSE.includes(o.relation) || o.relation === "child" || !spoke)) continue;
    // A sentence that names this listener is about them, not for them.
    if (!new RegExp("(?:^|[^\\p{L}])" + o.name + "(?:$|[^\\p{L}])", "iu").test(s.words)) out.push(fit);
  }
  return out;
}
