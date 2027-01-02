// Rules that read one person's own profile into aims. They look at the structure of each clause:
// who acts, on what, with whom, when and why. What is not found stays open.
import { activityFor } from "./personal-projects.ts";
import { aloof, gravity, hiding, isVerb, kin, moving, plain, restful, resting, roomFor, standing, thinking, timeWords, turning, wish, workplace } from "./personal-life-lexicon.ts";
import type { Aim, Field, How, LifeProfile, Who } from "./personal-life-types.ts";
import { clock, determiner, fold, isClosed, isNumber, particle, preposition, pronoun, reason, sentences, span, type Token } from "./personal-life-words.ts";

export type Namer = (t: Token) => string | undefined;
export interface Clause { tokens: Token[]; why?: Token[] }
export interface Reading { clauses: Clause[]; statements: Token[][] }

/** First names and full names that this person uses, mapped to the people known. */
export function namer(p: LifeProfile): Namer {
  const map = new Map<string, string>();
  for (const [id, name] of Object.entries(p.names ?? {})) {
    if (id === p.id) continue;
    const first = fold(name).split(" ")[0]!;
    if (first.length > 1) map.set(first, map.has(first) ? "" : id);
  }
  for (const [alias, id] of Object.entries(p.also ?? {})) map.set(fold(alias), id);
  return t => {
    const word = fold(t.text).replace(/['’]s?$/, "");
    return /^\p{Lu}/u.test(t.text) || kin.has(word) ? map.get(word) || undefined : undefined;
  };
}
const isName = (t: Token | undefined, known: Namer) => !!t && known(t) !== undefined;
const sayable = (t: Token) => /[\p{L}\p{N}]/u.test(t.text);
const negator = /^(?:not|never|don't)$/;
const modal = new Set("must should will can could would may might has had is was does did needs wants forgets keeps said says thinks gets".split(" "));

/** Does a new act start here? A verb of the small list, or any open word with an object behind it. */
function startsAct(ts: readonly Token[], i: number, known: Namer, first = false): boolean {
  const t = ts[i], next = ts[i + 1];
  if (negator.test(ts[i - 1]?.low ?? "") && t && !isClosed(t)) return true;
  if (!t || !sayable(t) || isName(t, known) || (/^\p{Lu}/u.test(t.text) && !first)) return false;
  const object = !!next && (determiner.has(next.low) || isNumber(next) || pronoun.has(next.low) || isName(next, known) || particle.has(next.low) || /^\p{Lu}/u.test(next.text));
  if (t.low === "be") return true;
  if (t.low === "do" || t.low === "have") return !!next && determiner.has(next.low);
  if (isClosed(t) || reason.has(t.low)) return false;
  if (first) return true;
  if (t.low.length > 6 && /ing$/.test(t.low)) return false;
  if (isVerb(t.low)) return !next || next.low !== "for" || !!ts[i + 2] && determiner.has(ts[i + 2]!.low);
  return object && !isNumber(t);
}

/** Steps over "would like to", "also have to" and "do not want to". Gives the place of the act and of the negation. */
function wishAt(ts: readonly Token[], from: number, subject: boolean): { i: number; wanted: boolean; no?: number } {
  const at = (n: number) => ts[n]?.low ?? "";
  let i = from, wanted = false, no: number | undefined;
  for (;;) {
    if ((/^(?:will|must|should)$/.test(at(i)) || at(i) === "would" && wish.has(at(i + 1))) && subject) { i++; wanted = true; }
    else if (at(i) === "to" && wanted) i++;
    else if (wish.has(at(i)) && at(i + 1) === "to") { i += 2; wanted = true; }
    else if (at(i) === "do" && at(i + 1) === "not") { no = i + 1; i += 2; }
    else if (at(i) === "don't") no = i++;
    else if (ts[i] && isClosed(ts[i]!) && /ly$|^(?:just|maybe|perhaps|first|then|also|please|always|finally|only)$/.test(at(i))) i++;
    else return { i, wanted, ...(no !== undefined && { no }) };
  }
}

/** Cut one sentence into own clauses and plain statements. Another person's act is never a clause. */
export function clausesOf(sentence: Token[], known: Namer, owner: readonly string[]): Reading {
  const out: Reading = { clauses: [], statements: [] };
  let i = 0, ts = sentence;
  while (/^(?:[,:]|and|but|so|then|afterwards|also)$/.test(ts[0]?.low ?? "")) ts = ts.slice(1);
  const at = (n: number) => ts[n]?.low ?? "";
  const named = owner.includes(fold(at(0)));
  const subject = named || /^(?:i|he|she|they)$/.test(at(0));
  if (subject) { i = 1; while (owner.includes(fold(at(i)))) i++; }
  if (/^(?:my|his|her|their)$/.test(at(i)) && /^(?:goal|plan|aim|wish|dream)$/.test(at(i + 1)) && at(i + 2) === "is") i += 3;
  const wished = wishAt(ts, i, subject), { wanted } = wished;
  i = wished.i;
  if (wished.no !== undefined) { ts = [...ts.slice(0, i), ts[wished.no]!, ...ts.slice(i)]; }
  // "Have Sami tidy his room" is Sami's act. Own acts can follow it.
  if (/^(?:have|let)$/.test(at(i)) && isName(ts[i + 1], known)) {
    const next = ts.findIndex((t, k) => k > i && /^(?:,|and|then)$/.test(t.low) && startsAct(ts, /^(?:and|then)$/.test(at(k + 1)) ? k + 2 : k + 1, known));
    out.statements.push(next < 0 ? ts.slice(i) : ts.slice(i, next));
    if (next < 0) return out;
    i = /^(?:and|then)$/.test(at(next + 1)) ? next + 2 : next + 1;
  }
  const negative = negator.test(at(i)) || at(i) === "no" && at(i + 1) === "more";
  const start = negative ? i + 1 : i;
  if (subject && !wanted && !isVerb(at(start)) || isName(ts[i], known) || !startsAct(ts, start, known, true)
      || !subject && !wanted && modal.has(at(i + 1)) && !determiner.has(at(i + 1))) {
    out.statements.push(ts);
    return out;
  }
  let current: Clause = { tokens: [] }, why = false;
  const push = () => { if (current.tokens.some(sayable)) out.clauses.push(current); current = { tokens: [] }; why = false; };
  ts = ts.slice(i); i = 0;
  while (i < ts.length) {
    const t = ts[i]!;
    const joint = /^(?:[,:\u2014–]|and|then|so|but)$/.test(t.low);
    if (joint && i) {
      let j = i;
      while (/^(?:[,:\u2014–]|and|then|so|but|also|maybe|again|afterwards|later|finally)$/.test(at(j)) || ts[j] && /ly$/.test(at(j)) && isClosed(ts[j]!)) j++;
      const no = /^(?:not|never|without)$/.test(at(j)) ? j + 1 : j;
      // After a reason a new own act needs a clear break.
      if ((!why || t.low === "," || t.low === "so") && startsAct(ts, no, known)) { push(); i = j; current.tokens.push(ts[i++]!); continue; }
      // "And I would like to" starts an own act again.
      const mine = at(j) === "i" || owner.includes(fold(at(j))) ? wishAt(ts, j + 1, true) : undefined;
      if (mine?.wanted && startsAct(ts, mine.i, known, true)) { push(); if (mine.no !== undefined) current.tokens.push(ts[mine.no]!); i = mine.i; current.tokens.push(ts[i++]!); continue; }
      const actor = ts[j];
      if (actor && (isName(actor, known) || /^(?:i|he|she|they)$/.test(actor.low)) && (modal.has(at(j + 1)) || !!plain(at(j + 1)) && !isVerb(at(j + 1)))) {
        out.statements.push(ts.slice(j)); why = true;
      }
    }
    if (reason.has(t.low) && i > 1 || t.low === "without" && /ing$/.test(at(i + 1))) why = true;
    (why ? current.why ??= [] : current.tokens).push(t);
    i++;
  }
  push();
  return out;
}

/** Acts that keep something from somebody when they are negated. */
const silent = /^(?:let|tell|say|show|mention|admit|reveal)$/;
interface Chunk { lead: string; tokens: Token[] }
function chunks(ts: readonly Token[]): Chunk[] {
  const out: Chunk[] = [{ lead: "", tokens: [] }];
  for (const [i, t] of ts.entries()) {
    if (!sayable(t)) { out.push({ lead: "", tokens: [] }); continue; }
    const tail = out.at(-1)!;
    const clauseTime = /^(?:before|until|till|while|when|after)$/.test(tail.lead);
    const noun = i > 0 && determiner.has(ts[i - 1]!.low);
    const opens = !noun && preposition.has(t.low) && t.low !== "of" && !particle.has(t.low) || t.low === "every" && dayTime(ts.slice(i, i + 3)) || /^(?:when|if|later|twice|today|tonight|tomorrow|what|how|to)$/.test(t.low)
      || (t.low === "in" || t.low === "on") && i > 0;
    if (opens && !(clauseTime && !clock(ts.slice(i)))) out.push({ lead: t.low, tokens: [t] });
    else tail.tokens.push(t);
  }
  return out.filter(c => c.tokens.length);
}
const inner = (c: Chunk) => c.lead && c.tokens.length > 1 ? c.tokens.slice(1) : c.tokens;
const dayTime = (ts: readonly Token[]) => ts.some(t => timeWords.has(t.low)) || clock(ts) !== undefined;

/** The person in a chunk. A possessive means that the thing belongs to that person. */
export function personIn(ts: readonly Token[], known: Namer, field: Field = "goal"): { who: Who; owns: boolean } | undefined {
  for (const [i, t] of ts.entries()) {
    const id = known(t), bare = t.low.replace(/'s?$/, "");
    if (id === undefined && !kin.has(bare)) continue;
    const named = id ? undefined : ts.slice(i + 1, i + 3).find(n => known(n));
    const end = named ? ts.indexOf(named) : i, last = ts[end]!;
    const from = end > i || !id && i && (determiner.has(ts[i - 1]!.low)) ? (id ? i : Math.max(0, i - 1)) : i;
    const whoId = id ?? (named && known(named));
    return { who: { words: span(field, ts.slice(from, end + 1)), ...(whoId && { id: whoId }) }, owns: /['’]s?$/.test(last.text) };
  }
  return;
}

export function aimOf(c: Clause, n: number, known: Namer, last: Who | undefined, text: string, equipped = false): Aim | undefined {
  const lows = c.tokens.map(t => t.low);
  let i = negator.test(lows[0]!) || lows[0] === "without" ? 1 : 0;
  const verb = c.tokens[i]!;
  const all = c.why ? [...c.tokens, ...c.why] : c.tokens;
  const aim: Aim = { id: "aim-" + n, words: span("goal", all.filter(sayable)), how: "open" };
  i++;
  while (c.tokens[i] && particle.has(lows[i]!) && !(lows[i] === "in" || lows[i] === "on") || lows[i] === "in" && lows[i + 1] === "on") i++;
  const parts = chunks(c.tokens.slice(i));
  let direct = false, owned = false;
  for (const [k, part] of parts.entries()) {
    const body = inner(part);
    if (!aim.time && (/^(?:before|until|till|while|when|after|every|later|today|tonight|tomorrow)$/.test(part.lead) || dayTime(part.tokens))) {
      const minute = clock(part.tokens);
      if (/^(?:before|until|till|while|when|after|every|by|at|on|for|from|later|today|tonight|tomorrow|this|in|during|all)$/.test(part.lead) || part.lead && minute !== undefined) {
        aim.time = { words: span("goal", part.tokens), ...(minute !== undefined && { minute }), ...(/^(?:before|by|until|till)$/.test(part.lead) && { before: true as const }), ...(part.lead === "every" && { daily: true as const }) };
        continue;
      }
    }
    // "Before the slot at eleven": the clock belongs to the same time.
    const same = aim.time && aim.time.minute === undefined && /^(?:at|by|on)$/.test(part.lead) && part.tokens[0]!.from - aim.time.words[2] < 3 ? clock(part.tokens) : undefined;
    if (aim.time && same !== undefined) { aim.time = { ...aim.time, minute: same, words: ["goal", aim.time.words[1], part.tokens.at(-1)!.to] }; continue; }
    if (k === 0 && turning.has(verb.low) && body.length === 1 && /ing$/.test(body[0]!.low)) continue;
    const person = personIn(body, known);
    const back = !person && /^(?:him|her|them)$/.test(body[0]!.low) && !(body.length > 1 && body[0]!.low === "her") ? last : undefined;
    const who = person?.who ?? back;
    if (who && !aim.person) {
      const role = part.lead === "for" ? "for" : part.lead === "about" ? "about" : part.lead === "from" ? "from" : person?.owns ? "for" : part.lead === "what" || part.lead === "how" ? "about" : "with";
      aim.person = { ...who, role };
      direct = role === "with" && (k === 0 || !aim.thing || part.lead === "with");
      if (person?.owns && !aim.thing) { owned = true; aim.thing = span("goal", body); }
      else if (!aim.thing && body.length > 1 && direct && !person) aim.thing = span("goal", body.slice(1));
      continue;
    }
    if (k && dayTime(part.tokens) && part.lead || body.some(t => known(t))) continue;
    const content = body.some(t => !isClosed(t) && sayable(t));
    if (!content) continue;
    const zone = part.lead && !isVerb(body[0]!.low) && /^(?:in|on|at|under|to|into|from|onto|outside|by|near|over)$/.test(part.lead) ? roomFor(body.map(t => t.low)) : undefined;
    const away = /^(?:in|at|to|of|into|from|for)$/.test(part.lead) && body.some(t => /^\p{Lu}/u.test(t.text)) || part.lead && body.some(t => workplace.test(t.low));
    if (!aim.place && (zone || away) && (k > 0 || away)) {
      aim.place = { words: span("goal", part.tokens), at: away ? "other" : "home", ...(zone && { zone }) };
      continue;
    }
    if (!aim.thing) aim.thing = span("goal", body);
    // "Change her sheets" after a sentence about somebody else: the thing is theirs.
    if (last && !aim.person && /^(?:his|her|their)$/.test(body[0]!.low) && body.length > 1) { aim.person = { ...last, role: "for" }; owned = true; }
  }
  const words = new Set(lows), v = verb.low;
  const clause = c.tokens.slice(c.tokens.indexOf(verb));
  aim.act = span("goal", clause.slice(0, Math.max(1, i - c.tokens.indexOf(verb))));
  const object = (to: number) => text.slice(clause[0]!.from, to).toLowerCase();
  const known1 = activityFor(object(clause.at(-1)!.to), equipped)?.activity ?? activityFor(object(aim.thing?.[2] ?? verb.to), equipped)?.activity
    ?? (v === "write" ? "writing" : v === "draw" && aim.thing && !/curtain|blind|bath|water|money|cash|breath|line/.test(object(aim.thing[2])) ? "drawing" : undefined)
    ?? (/^(?:eat|drink)$/.test(v) ? v : /^(?:have|take|get|grab)$/.test(v) && [...words].some(w => /^(?:breakfast|lunch|dinner|supper|snack|bite)$/.test(w)) ? "eat" : [...words].some(w => /^(?:bath|shower|teeth)$/.test(w)) && /^(?:take|have|brush)$/.test(v) ? "wash" : undefined);
  // "Keep the boy away from the stove" guards him. "Keep away from the boy" is distance.
  const guards = v === "keep" && !!aim.person && c.tokens.some(t => aloof.has(t.low) && t.from > aim.person!.words[1]);
  const negative = i > 0 && c.tokens[0] !== verb || turning.has(v) || words.has("nothing") || words.has("less")
    || !guards && (standing.has(v) || !!aim.person || words.has("way")) && [...aloof].some(w => words.has(w) && /^(?:of|from)$/.test(lows[lows.indexOf(w) + 1] ?? ""));
  const rests = resting.has(v) && !owned && !(v === "sit" && aim.person) || [...words].some(w => restful.has(w)) && /^(?:put|take|have|get|go|catch|need|lie|stay)$/.test(v);
  // "Get through the week": only time stands behind the verb. That is something to last, not to do.
  const endured = lows[1] === "through" && !!parts[0] && dayTime(parts[0].tokens) || !!aim.thing && parts.some(p => p.tokens[0]!.from === aim.thing![1] && p.tokens.every(t => isClosed(t) || timeWords.has(t.low) || /^\d/.test(t.low)));
  const how = (): How => {
    // "Not let her see it" is a rule for my own acts. I do not have to keep away from her.
    if (negator.test(lows[0]!) && silent.test(v)) return "keep";
    if (negative) return "avoid";
    if (rests) return "rest";
    if (direct && !known1 && !(standing.has(v) && v !== "be")) return "see";
    if (v === "make" && words.has("sure")) return aim.person || last ? "see" : "keep";
    if (standing.has(v)) return "keep";
    if (known1) return "work";
    if (aim.person?.role === "from" && /^(?:get|hear|collect|take|learn)$/.test(v)) return "see";
    if (endured) return "keep";
    if (v === "learn" && /^(?:what|how)$/.test(parts[0]?.lead ?? "")) return "open";
    if (v === "find" && aim.thing && lows[1] !== "out" && !/\b(?:way|time|courage|peace|reason|answer|what|how|if)\b/.test(object(aim.thing[2]))) return "work";
    if (thinking.has(v)) return aim.person ? "see" : "open";
    if (moving.has(v) && !aim.person) return "go";
    return aim.thing || !isClosed(verb) ? "work" : "open";
  };
  aim.how = how();
  if (aim.how === "open" && !aim.thing && aim.place) { aim.thing = aim.place.words; delete aim.place; }
  if (aim.how === "see" && !aim.person && last) aim.person = { ...last, role: "with" };
  if (known1 && aim.how === "work") aim.known = known1;
  const after = parts.find(k => /^(?:after|from|about|without)$/.test(k.lead) && k.tokens.some(t => gravity(t.low) >= 2));
  if (after) aim.worry = span("goal", after.tokens);
  if (c.why) aim.worry = span("goal", c.why.filter(sayable));
  if (all.some(t => hiding.has(t.low)) || negator.test(lows[0]!) && silent.test(v)) aim.hidden = true;
  return aim;
}

export function readAims(p: LifeProfile): { aims: Aim[]; statements: Token[][] } {
  const goal = p.goal ?? "", known = namer(p), owner = fold(p.name ?? "").split(" ").filter(Boolean);
  const aims: Aim[] = [], statements: Token[][] = [];
  const equipped = !!p.items?.some(x => /cardboard/i.test(x.label));
  let last: Who | undefined, before: Token[] | undefined;
  for (const s of sentences(goal)) {
    const read = clausesOf(s, known, owner);
    for (const c of read.clauses) {
      const aim = aimOf(c, aims.length + 1, known, last, goal, equipped);
      if (!aim) continue;
      if (before && !aim.worry) { aim.worry = span("goal", before.filter(sayable)); before = undefined; }
      aims.push(aim);
      last = aim.person ?? personIn(c.tokens, known)?.who ?? last;
    }
    for (const t of read.statements) {
      statements.push(t);
      last = personIn(t, known)?.who ?? last;
      // A statement next to an aim often gives the reason for it.
      if (!t.some(w => gravity(w.low) >= 2)) continue;
      const aim = aims.at(-1);
      if (!aim) before = t;
      else if (!aim.worry) aim.worry = span("goal", t.filter(sayable));
    }
  }
  return { aims, statements };
}
