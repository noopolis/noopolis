import { sha256Hex } from "@noopolis/model";
import type { AgentMindSpec } from "./society-bodies.ts";
import { feelings, gravity, hiding, timeWords } from "./personal-life-lexicon.ts";
import { namer, personIn, readAims } from "./personal-life-reader.ts";
import type { Aim, Bond, Field, Life, LifeProfile, Manner, Who, Words, Worry } from "./personal-life-types.ts";
import { clock, sentences, span, type Token } from "./personal-life-words.ts";

export const RULE_READER = "rules-1";
const partner = ["partner", "husband", "wife"], child = ["son", "daughter", "child"], parent = ["mother", "father", "mom", "mum", "dad"];
/** Who is called "Mom", "my son" or "my sister". A word belongs to somebody only when the design says it: one parent alone is not "Mom"
 * and "Dad" at once. Two of a kind stay open. Each row: the word for anybody, the words for her, the words for him. */
const kinWords: [RegExp, RegExp | undefined, string[], string[], string[]][] = [[/parent of/, /child of/, [], ["mother", "mom", "mum"], ["father", "dad"]], [/child of/, /parent of/, ["child"], ["daughter"], ["son"]],
  [/partner|spouse|married/, undefined, ["partner"], ["wife"], ["husband"]], [/sibling/, undefined, [], ["sister"], ["brother"]]];
function kinNames(spec: AgentMindSpec): Record<string, string> {
  const also: Record<string, string> = {};
  for (const [theirs, mine, any, she, he] of kinWords) {
    const all = [...new Set((spec.ties ?? []).filter(t => { const type = t.type.toLowerCase(); return mine ? (t.inward ? theirs : mine).test(type) : theirs.test(type); }).map(t => t.other))];
    const said = (id: string) => { const title = spec.parents?.find(p => p.id === id)?.title; return title ? title === "mother" ? "she" : "he" : spec.pronouns?.[id]; };
    for (const [words, found] of [[any, all], [she, all.filter(id => said(id) === "she")], [he, all.filter(id => said(id) === "he")]] as const) if (found.length === 1) for (const w of words) also[w] = found[0]!;
  }
  return also;
}
/** The names as life level 1 knew them. Older recordings need them. */
function firstNames(spec: AgentMindSpec): Record<string, string> {
  const also: Record<string, string> = {};
  const group = (words: string[], test: (type: string, inward: boolean) => boolean) => {
    const found = spec.ties?.filter(t => test(t.type.toLowerCase(), !!t.inward)) ?? [];
    if (found.length === 1) for (const w of words) also[w] = found[0]!.other;
  };
  group(partner, t => /partner|spouse|married/.test(t));
  group(child, (t, inward) => /parent of/.test(t) && !inward);
  if ((spec.ties ?? []).filter(t => /parent of/i.test(t.type) && t.inward).length === 1) group(parent, (t, inward) => /parent of/.test(t) && inward);
  for (const p of spec.parents ?? []) if (p.title) { also[p.title] = p.id; also[p.title === "mother" ? "mom" : "dad"] = p.id; }
  return also;
}

/** This person's own profile and nothing else. A name enters only through a tie or a known face. */
export function lifeProfile(spec: AgentMindSpec, nameOf: (id: string) => string, memories?: string, level = 2): LifeProfile {
  const ids = [...new Set([...spec.ties?.map(t => t.other) ?? [], ...spec.knows ?? []])];
  const also = level === 2 ? kinNames(spec) : firstNames(spec);
  return { id: spec.id, name: spec.name, ...(spec.goal && { goal: spec.goal }), ...(spec.role && { role: spec.role }), ...(spec.story && { story: spec.story }),
    ...(memories && { memories }), traits: spec.traits ?? [], items: (spec.items ?? []).map(({ label, kind, count }) => ({ label, kind, count })),
    ties: spec.ties ?? [], names: Object.fromEntries(ids.map(id => [id, nameOf(id)])), also };
}

export function fieldText(p: LifeProfile, field: Field): string {
  const [name, n] = field.split("/");
  if (name === "trait") return p.traits?.[Number(n)] ?? "";
  if (name === "tie") return p.ties?.[Number(n)]?.note ?? "";
  if (name === "item") return p.items?.[Number(n)]?.label ?? "";
  return p[field as "goal" | "role" | "story" | "memories"] ?? "";
}
export const lifeText = (p: LifeProfile, [field, from, to]: Words) => fieldText(p, field).slice(from, to);

const talkative = /outgoing|talkative|lively|expressive|sociable|cheerful|energetic|playful|funny/i, silent = /quiet|shy|reserved|guarded|evasive|plainspoken|solitary/i;
const tender = /warm|kind|caring|gentle|generous|compassionate|friendly|loyal/i, cool = /clinical|sharp|dry|proud|stubborn|bossy|distant/i;
const patient = /patient|calm|steady|careful|dignified/i, hasty = /restless|impatient|brisk|overworked|overstretched|energetic|hasty/i;
function mannerOf(p: LifeProfile): Manner {
  const words: Words[] = [], score = (yes: RegExp, no: RegExp) => {
    let sum = 0;
    for (const [i, t] of (p.traits ?? []).entries()) {
      const v = Number(yes.test(t)) - Number(no.test(t));
      if (v && !words.some(w => w[0] === `trait/${i}`)) words.push([`trait/${i}`, 0, t.length]);
      sum += v;
    }
    return Math.max(-1, Math.min(1, sum));
  };
  return { talk: score(talkative, silent), warmth: score(tender, cool), patience: score(patient, hasty), words };
}

/** What lies years back weighs less than what is open now. */
const old = (ts: readonly Token[]) => ts.some(t => /^(?:once|ago|(?:19|20)\d\d|childhood)$/.test(t.low));
const weigh = (ts: readonly Token[]) => old(ts) ? 0 : Math.max(0, ...ts.map(t => gravity(t.low)));
const spoken = (ts: readonly Token[]) => ts.filter(t => /[\p{L}\p{N}]/u.test(t.text));
const MOST = 5;

function build(p: LifeProfile, reader: string, aims: Aim[], statements: Token[][]): Life {
  const known = namer(p), worries: Worry[] = [], people = new Map<string, Bond>();
  const life: Omit<Life, "digest"> = { form: "life-1", agent: p.id, reader, source: sourceOf(p), aims, worries, people: [], mind: [], habits: [], manner: mannerOf(p) };
  const bond = (who: Who) => {
    const key = who.id ?? lifeText(p, who.words).toLowerCase(), made = people.get(key) ?? { who, feels: [], knows: [] };
    people.set(key, made);
    return made;
  };
  function feel(who: Who, ts: readonly Token[], words: Words) {
    const b = bond(who);
    for (const [feeling, test] of feelings) if (!b.feels.some(f => f.feeling === feeling) && ts.some(t => test.test(t.low))) b.feels.push({ feeling, words });
    return b;
  }
  for (const [i, tie] of (p.ties ?? []).entries()) {
    const name = p.names?.[tie.other];
    if (!name) continue;
    const field: Field = `tie/${i}`, note = tie.note ?? "", words: Words = [field, 0, note.length];
    const b = feel({ words, id: tie.other }, sentences(note).flat(), words);
    b.tie = tie.type;
    if ((tie.strength ?? 0) >= 4 && !b.feels.some(f => f.feeling === "care")) b.feels.push({ feeling: "care", words });
  }
  const goal = sentences(p.goal ?? "").flat();
  for (const a of aims) {
    const ts = goal.filter(t => t.from >= a.words[1] && t.to <= a.words[2]);
    if (a.person) feel({ words: a.person.words, ...(a.person.id && { id: a.person.id }) }, ts, a.words);
    const why = a.worry && goal.filter(t => t.from >= a.worry![1] && t.to <= a.worry![2]), weight = Math.max(weigh(why ?? []), weigh(ts));
    if (weight < 2) continue;
    worries.push({ id: "worry-" + (worries.length + 1), words: a.worry ?? a.words, weight: weight as 2 | 3, aim: a.id,
      // A sentence beside the aim has its own people. Only a reason inside the aim is about the person of the aim.
      ...(a.person && (!a.worry || a.worry[1] >= a.words[1] && a.worry[2] <= a.words[2]) && { who: { words: a.person.words, ...(a.person.id && { id: a.person.id }) } }), ...(a.hidden && { hidden: true as const }) });
  }
  const lines: [Field, Token[]][] = [...statements.map(t => ["goal", t] as [Field, Token[]]),
    ...(["story", "memories"] as const).flatMap(f => sentences(p[f] ?? "").map(t => [f, t] as [Field, Token[]]))];
  for (const [field, all] of lines) {
    const ts = spoken(all);
    if (ts.length < 3 || aims.some(a => a.worry?.[0] === field && a.worry[1] === ts[0]!.from)) continue;
    const words = span(field, ts), who = personIn(ts, known, field)?.who, weight = weigh(ts);
    const hidden = ts.some(t => hiding.has(t.low)) && { hidden: true as const };
    if (who && (who.id || /\p{Lu}/u.test(lifeText(p, who.words)))) feel(who, ts, words).knows.push(words);
    if (ts.some(t => /^(?:every|always|usually|daily|each)$/.test(t.low)) && ts.some(t => timeWords.has(t.low) || clock([t]) !== undefined)) {
      const minute = clock(ts);
      life.habits.push({ id: "habit-" + (life.habits.length + 1), words, ...(minute !== undefined && { minute }) });
    } else if (weight >= 2) worries.push({ id: "worry-" + (worries.length + 1), words, weight: weight as 2 | 3, ...(who && { who }), ...hidden });
    else life.mind.push({ id: "mind-" + (life.mind.length + 1), words, ...(who && { who }), ...hidden });
  }
  // Nobody has every trouble on their mind at once. Keep the heavy ones, in the order of the text.
  const kept = new Set([...worries].sort((a, b) => Number(!!b.aim) - Number(!!a.aim) || b.weight - a.weight).slice(0, MOST));
  life.worries = worries.filter(w => kept.has(w));
  for (const w of worries) if (!kept.has(w)) life.mind.push({ id: "mind-" + (life.mind.length + 1), words: w.words, ...(w.who && { who: w.who }), ...(w.hidden && { hidden: w.hidden }) });
  life.people = [...people.values()];
  return sealed(life);
}
export const sourceOf = (p: LifeProfile) => sha256Hex(JSON.stringify([p.id, p.name, p.goal, p.role, p.story, p.memories, p.traits, p.items, p.ties, p.names, p.also])).slice(0, 24);
export const sealed = (life: Omit<Life, "digest">): Life => ({ ...life, digest: sha256Hex(JSON.stringify(life)).slice(0, 24) });

/** The record with rules alone. It needs no model and no server, and the same profile gives the same record. */
export function rulesLife(p: LifeProfile): Life {
  const { aims, statements } = readAims(p);
  return build(p, RULE_READER, aims, statements);
}
/** The same record with aims from another reader that were checked against the text. */
export const withAims = (p: LifeProfile, reader: string, aims: Aim[]) => build(p, reader, aims, readAims(p).statements);

/** A saved record must fit this exact profile. The digest finds changes. It is no proof of an author. */
export function checkedLife(row: unknown, p: LifeProfile): Life {
  const r = row as Life;
  if (!r || typeof r !== "object") throw Error("Not a life record of " + p.id);
  // A record read from a run also carries the fields of its log row.
  const life: Life = { form: r.form, agent: r.agent, reader: r.reader, source: r.source, aims: r.aims, worries: r.worries, people: r.people, mind: r.mind, habits: r.habits, manner: r.manner, ...(r.free && { free: r.free }), ...(r.left && { left: r.left }), digest: r.digest };
  if (life.form !== "life-1" && life.form !== "life-2" || life.agent !== p.id) throw Error("Not a life record of " + p.id);
  const { digest, ...rest } = life;
  if (sealed(rest).digest !== digest) throw Error("The life record of " + p.id + " was changed");
  if (life.source !== sourceOf(p)) throw Error("The life record of " + p.id + " belongs to another profile");
  return life;
}
