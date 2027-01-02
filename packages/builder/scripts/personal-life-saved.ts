// The saved record of one private life: data of the world, written once with the person. An author, a model or the rules
// write the same form, and the same check reads it. Every entry quotes this person's own words. Nothing is repaired here:
// a false quote, a wrong person or an invented act takes the entry out. A part that does not hold goes out alone. All of it is reported.
import { feelings, isVerb, kin, plain, type feelingNames } from "./personal-life-lexicon.ts";
import { namer } from "./personal-life-reader.ts";
import { fieldText, sealed, sourceOf } from "./personal-life-record.ts";
import { parts, type Aim, type Field, type Life, type LifeProfile, type Part, type Who, type Words, type Worry, type Zone } from "./personal-life-types.ts";
import { fold, isClosed, sentences, type Token } from "./personal-life-words.ts";

export const SAVED_FORM = "life-2";
export interface SavedPerson { quote: string; id: string | null }
export interface SavedAim {
  quote: string;
  kind: keyof typeof kinds;
  act?: string | null;
  serves?: keyof typeof serves | null;
  person?: SavedPerson | null;
  thing?: string | null;
  place?: { quote: string; room: Zone | "away" | null } | null;
  when?: { quote: string; at?: string | null; before?: boolean; part?: Part | null; every?: number | null; later?: boolean } | null;
  way?: Aim["way"] | null;
  toward?: Aim["toward"] | null;
  minutes?: number | null;
  secret?: boolean;
}
export interface SavedLife {
  form: typeof SAVED_FORM;
  person: string;
  by: "author" | "model" | "rules";
  aims: SavedAim[];
  nothing?: string | null;
  worries?: { quote: string; weight: 1 | 2 | 3; aim?: number | null; person?: SavedPerson | null; secret?: boolean }[];
  people?: { quote: string; person: SavedPerson; feels: typeof feelingNames[number] }[];
  mind?: { quote: string; person?: SavedPerson | null; secret?: boolean }[];
  habits?: { quote: string; at?: string | null }[];
  manner?: { quotes: string[]; talk: number; warmth: number; patience: number } | null;
}
/** `part`: only this part of the entry is gone. */
export interface Fault { entry: string; code: string; say: string; part?: true }

export const kinds = { do: "work", duty: "work", with: "see", rest: "rest", want: "want", other: "other", refuse: "refuse", away: "avoid", keep: "keep", go: "go", decide: "open" } as const;
/** Ordinary acts that the day already has, and the name of each in the choice. */
export const serves = { groceries: "shopping", cooking: "meal", eating: "eat", drinking: "drink", washing: "wash", drawing: "drawing", writing: "writing", reading: "read", music: "music", sewing: "sewing", laptop: "laptop", cutting: "cut", money: "budget", television: "watch" } as const;
const own = new Set<SavedAim["kind"]>(["do", "duty", "rest", "go"]), needsAct = new Set<SavedAim["kind"]>(["do", "duty"]), noAct = new Set<SavedAim["kind"]>(["want", "other", "decide"]), busy = new Set<Aim["how"]>(["work", "see", "go"]);
/** A part of the day must have a word for it. */
const dayWord = /\b(?:mornings?|dawn|sunrise|early|breakfast|noon|midday|lunch|lunchtime|afternoons?|tea|evenings?|dusk|sunset|dark|dinner|supper|tonight|nights?|midnight|bed|bedtime|asleep|wakes?|waking|get(?:s|ting)? up)\b/i;
const rooms = ["kitchen", "living room", "bedroom", "bathroom"], feels = new Set(feelings.map(f => f[0]));
const fields = (p: LifeProfile): Field[] => ["goal", "story", "memories", "role", ...(p.ties ?? []).map((_, i) => `tie/${i}` as const), ...(p.traits ?? []).map((_, i) => `trait/${i}` as const), ...(p.items ?? []).map((_, i) => `item/${i}` as const)];
/** Curly and straight marks and any single space are the same. The length never changes, so a position stays true. */
const same = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[\s\u00a0]/g, " ").normalize("NFC");
const stem = (w: string) => fold(w).replace(/['’]s?$/, "").replace(/(?:ings?|e?d|e?s|e)$/, "").slice(0, 6);
/** The same word in another form: "shelf" and "shelves", "write" and "writing". */
const akin = (a: string, b: string) => { const x = fold(a).replace(/['’]s?$/, ""), y = fold(b).replace(/['’]s?$/, ""); let n = 0; while (n < x.length && x[n] === y[n]) n++; return n >= Math.min(4, x.length, y.length) && n >= Math.min(x.length, y.length) - 3; };
const content = (s: string) => sentences(s).flat().filter(t => /\p{L}/u.test(t.text) && !isClosed(t));
const on = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** An hour must stand in the words that it was read from: "ten", "10:30", "half past six", "noon". */
function hourFits(quote: string, minute: number): boolean {
  const low = sentences(quote).flat().map(t => t.low), h = Math.floor(minute / 60) % 12, before = low.includes("to");
  if (low.some(w => w === "noon" || w === "midday")) return minute === 720;
  if (low.includes("midnight")) return minute === 0;
  const names = ["twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"];
  return low.some(w => { const d = /^(\d{1,2})(?:[:.](\d{2}))?/.exec(w), n = d ? Number(d[1]) % 12 : names.indexOf(w); return n >= 0 && (n === h && (!d?.[2] || Number(d[2]) === minute % 60) || before && (n + 11) % 12 === h && minute % 60 > 0); });
}

export function checkLife(row: unknown, p: LifeProfile): { life: Life; faults: Fault[] } {
  const faults: Fault[] = [], r = (on(row) ? row : {}) as unknown as SavedLife;
  if (!on(row) || r.form !== SAVED_FORM || !Array.isArray(r.aims)) throw Error("The life record of " + p.id + " does not have the form " + SAVED_FORM);
  if (r.person !== p.id) throw Error("This life record is not of " + p.id);
  const texts = fields(p).map(f => [f, same(fieldText(p, f))] as const), all = texts.map(t => t[1]).join("\n"), known = namer(p);
  const vocabulary = [...content(all), ...content(Object.values(p.names ?? {}).concat(Object.keys(p.also ?? {})).join(" "))].map(t => t.text);
  class Bad extends Error { code: string; constructor(code: string, say: string) { super(say); this.code = code; } }
  const bad = (code: string, say: string): never => { throw new Bad(code, say); };
  /** Where a quote stands. First inside the words of its own entry, then in the same text, then anywhere. */
  function at(quote: unknown, near?: Words): Words {
    if (typeof quote !== "string" || !quote.trim()) return bad("quote", "an entry needs the words that it comes from");
    const q = same(quote.trim());
    if (near) { const text = same(fieldText(p, near[0])), i = text.slice(near[1], near[2]).indexOf(q); if (i >= 0) return [near[0], near[1] + i, near[1] + i + q.length]; }
    for (const [f, text] of near ? [...texts].sort((a, b) => Number(b[0] === near[0]) - Number(a[0] === near[0])) : texts) { const i = text.indexOf(q); if (i >= 0) return [f, i, i + q.length]; }
    return bad("quote", "these words are not in the text of this person: " + JSON.stringify(quote));
  }
  function who(name: string, v: SavedPerson | null | undefined, near?: Words): Who | undefined {
    if (v === null || v === undefined) return;
    if (!on(v)) return bad("person", "a person needs a quote and an id, or null");
    // "Ben's sister" is not Ben.
    const words = entry(name + "/person", () => at(v.quote, near), true);
    if (!words) return;
    const ts = sentences(v.quote).flat(), names = new Set(ts.flatMap((t, i) => /['’]s?$/.test(t.text) && ts[i + 1] ? [] : known(t) ?? []));
    if (v.id && v.id === p.id) return bad("person", "the other person of an entry cannot be the owner");
    if (names.size === 1 && !names.has(v.id ?? "")) return bad("person", JSON.stringify(v.quote) + " is " + [...names][0] + ", not " + v.id);
    if (v.id && !(p.names && v.id in p.names)) { faults.push({ entry: name + "/person", code: "person", say: "the card has nobody with the id " + JSON.stringify(v.id) + ". Somebody who is not on it has the id null", part: true }); return { words }; }
    return { words, ...(v.id && { id: v.id }) };
  }
  const minuteOf = (s: unknown) => { const m = typeof s === "string" ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s) : null; return m ? Number(m[1]) * 60 + Number(m[2]) : bad("time", "a time has the form HH:MM"); };
  /** One entry. A fault leaves it out, and everything else stays. */
  function entry<T>(name: string, read: () => T, part = false): T | undefined {
    try { return read(); } catch (e) { if (!(e instanceof Bad)) throw e; faults.push({ entry: name, code: e.code, say: e.message, ...(part && { part }) }); return undefined; }
  }
  /** A part that does not hold is left out alone. The entry is still true without it. */
  const part = <T>(name: string, read: () => T) => entry(name, read, true);
  /** Somebody else stands before the act as the one who does it: "Ben should sand", "she has to". */
  function othersAct(quote: string, act: string): boolean {
    const ts = sentences(quote).flat(), verb = stem(content(act)[0]?.text ?? ""), v = ts.findIndex(t => stem(t.text) === verb), to = v < 0 ? ts.length : v;
    const self = new Set(fold(p.name ?? "").split(" "));
    return ts.slice(0, to).some((t, i) => !self.has(fold(t.text)) && (known(t) !== undefined || kin.has(t.low)) && (/^(?:should|must|has|needs|ought|could|would|will|to|stops?|not|never)$/.test(ts[i + 1]?.low ?? "") || v === i + 1 && plain(ts[v]!.low) !== ts[v]!.low));
  }
  const seenActs = new Set<string>(), ids = new Map<number, string>();
  const aims = r.aims.flatMap((a, i): Aim[] => entry("aims/" + (i + 1), () => {
    const name = "aims/" + (i + 1);
    if (!on(a) || !(a.kind in kinds)) return bad("kind", "a kind is one of " + Object.keys(kinds).join(", "));
    const words = at(a.quote), quote = a.quote, act = a.act || needsAct.has(a.kind) ? part(name + "/act", () => {
      const said = typeof a.act === "string" ? a.act.trim() : "";
      if (!said) return bad("act", "this kind needs an act that others could see");
      if (noAct.has(a.kind)) return bad("act", "this kind has no act of this person. Use act null");
      if (said.length > 64 || /[.!?\n]/.test(said) || /\b(?:I|[Mm]y|[Mm]e)\b/.test(said)) return bad("act", "an act is one short phrase of at most 64 letters, without I, my or me");
      return (content(said)[0]?.from ?? 99) > 12 ? bad("act", "an act starts with its verb") : said;
    }) : undefined;
    if (act) {
      const foreign = content(act).slice(1).find(t => !isVerb(t.low) && !kin.has(t.low) && !vocabulary.some(v => akin(v, t.text)));
      if (foreign) return bad("invented", JSON.stringify(foreign.text) + " in the act is not in the text of this person");
      if (own.has(a.kind) && othersAct(quote, act)) return bad("doer", "somebody else does this in the text. Use the kind other");
    }
    const served = a.serves ? part(name + "/serves", () => a.serves! in serves ? serves[a.serves!] : bad("serves", "serves is one of " + Object.keys(serves).join(", ") + ", or null")) : undefined;
    const person = who(name, a.person, words);
    if (a.kind === "with" && !person) part(name + "/person", () => bad("person", "this kind needs the other person"));
    const key = [words.join(), a.kind, act].join("/");
    if (seenActs.has(key)) return bad("twice", "the same entry stands here twice");
    seenActs.add(key);
    const way = a.way ? part(name + "/way", () => a.kind === "other" && ["ask", "remind", "wait"].includes(a.way!) ? a.way! : bad("way", "way belongs to the kind other alone: ask, remind or wait")) : undefined;
    const toward = a.toward ? part(name + "/toward", () => a.kind === "want" && ["quiet", "company", "rest"].includes(a.toward!) ? a.toward! : bad("toward", "toward belongs to the kind want alone: quiet, company or rest")) : undefined;
    const thing = a.thing ? part(name + "/thing", () => at(a.thing, words)) : undefined;
    const place = a.place ? part(name + "/place", (): Aim["place"] => {
      const room = a.place!.room;
      if (room !== null && room !== "away" && !rooms.includes(room)) return bad("place", "a room is one of " + rooms.join(", ") + ", away or null");
      return { words: at(a.place!.quote, words), at: room === "away" ? "other" : "home", ...(room && room !== "away" && { zone: room }) };
    }) : undefined;
    const time = a.when ? part(name + "/when", (): Aim["time"] => {
      const w = a.when!, when = at(w.quote, words);
      const minute = w.at ? part(name + "/when/at", () => { const m = minuteOf(w.at); return hourFits(w.quote, m) ? m : bad("time", w.at + " does not stand in " + JSON.stringify(w.quote)); }) : undefined;
      const of = w.part && minute === undefined ? part(name + "/when/part", () => !(w.part! in parts) ? bad("time", "a part of the day is one of " + Object.keys(parts).join(", "))
        : dayWord.test(w.quote) ? w.part! : bad("time", JSON.stringify(w.quote) + " has no word for a part of the day")) : undefined;
      const every = w.every ? part(name + "/when/every", () => w.every! >= 5 && w.every! <= 720 ? w.every! : bad("time", "every is a number of minutes from 5 to 720")) : undefined;
      return { words: when, ...(minute !== undefined && { minute }), ...(w.before && { before: true as const }), ...(of && { part: of }), ...(every && { every }), ...(w.later && { later: true as const }) };
    }) : undefined;
    const minutes = a.minutes ? part(name + "/minutes", () => Number.isFinite(a.minutes) && a.minutes! >= 1 && a.minutes! <= 240 ? a.minutes! : bad("time", "minutes is a number from 1 to 240")) : undefined;
    ids.set(i + 1, "aim-" + (i + 1));
    return [{ id: "aim-" + (i + 1), words, how: kinds[a.kind], ...(act && { label: act }), ...(a.kind === "duty" && { must: true as const }), ...(served && { known: served }),
      ...(person && { person: { ...person, role: "with" as const } }), ...(thing && { thing }), ...(place && { place }), ...(time && { time }),
      ...(way && { way }), ...(toward && { toward }), ...(minutes && { seconds: Math.round(minutes * 60) }), ...(a.secret && { hidden: true as const }) }];
  }) ?? []);
  const worries = (r.worries ?? []).flatMap((w, i): Worry[] => entry("worries/" + (i + 1), () => {
    const name = "worries/" + (i + 1), weight = part(name + "/weight", () => [1, 2, 3].includes(w.weight) ? w.weight : bad("weight", "a weight is 1, 2 or 3")) ?? 1;
    const aim = w.aim ? part(name + "/aim", () => ids.get(w.aim!) ?? bad("worry", "there is no good entry number " + w.aim + " in aims. This worry stands alone now")) : undefined;
    const of = aims.find(a => a.id === aim), words = at(w.quote, of?.words), person = part(name + "/person", () => who(name, w.person, words));
    // A secret must not show in the act that it belongs to. What the text says openly may.
    if (of?.label && (w.secret || of.hidden)) part(name + "/aim", () => {
      const open = content(same(fieldText(p, of.words[0])).slice(of.words[1], of.words[2]).replace(same(w.quote.trim()), " ")), shown = content(of.label!).slice(1).find(t => content(w.quote).some(x => akin(x.text, t.text)) && !open.some(x => akin(x.text, t.text)));
      if (!shown) return;
      const act = of.label;
      delete of.label;
      return bad("shown", "the act " + JSON.stringify(act) + " tells others about this secret: " + JSON.stringify(shown.text));
    });
    return [{ id: "worry-" + (i + 1), words, weight, ...(aim && { aim }), ...(person && { who: person }), ...(w.secret && { hidden: true as const }) }];
  }) ?? []);
  for (const w of worries) { const a = w.aim && aims.find(x => x.id === w.aim); if (a && !a.worry) a.worry = w.words; }
  const people = new Map((p.ties ?? []).flatMap((t, i) => p.names?.[t.other] ? [[t.other, { who: { words: [`tie/${i}`, 0, (t.note ?? "").length] as Words, id: t.other }, tie: t.type, feels: [], knows: [] } as Life["people"][number]] as const] : []));
  for (const [i, x] of (r.people ?? []).entries()) entry("people/" + (i + 1), () => {
    if (!feels.has(x.feels)) return bad("feels", "a feeling is one of " + [...feels].join(", "));
    const words = at(x.quote), person = who("people/" + (i + 1), x.person, words) ?? bad("person", "a feeling needs its person"), key = person.id ?? same(x.person.quote).toLowerCase();
    const bond = people.get(key) ?? { who: person, feels: [], knows: [] };
    people.set(key, bond);
    if (!bond.feels.some(f => f.feeling === x.feels)) bond.feels.push({ feeling: x.feels, words });
    if (!bond.knows.some(k => k.join() === words.join())) bond.knows.push(words);
  });
  const mind = (r.mind ?? []).flatMap((m, i) => entry("mind/" + (i + 1), () => { const words = at(m.quote), person = part("mind/" + (i + 1) + "/person", () => who("mind/" + (i + 1), m.person, words)); return [{ id: "mind-" + (i + 1), words, ...(person && { who: person }), ...(m.secret && { hidden: true as const }) }]; }) ?? []);
  const habits = (r.habits ?? []).flatMap((h, i) => entry("habits/" + (i + 1), () => {
    const words = at(h.quote), minute = h.at ? part("habits/" + (i + 1) + "/at", () => { const m = minuteOf(h.at); return hourFits(h.quote, m) ? m : bad("time", h.at + " does not stand in " + JSON.stringify(h.quote)); }) : undefined;
    return [{ id: "habit-" + (i + 1), words, ...(minute !== undefined && { minute }) }];
  }) ?? []);
  const side = (n: unknown) => n === -1 || n === 0 || n === 1 ? n : bad("manner", "talk, warmth and patience are -1, 0 or 1");
  const manner = r.manner && entry("manner", () => ({ talk: side(r.manner!.talk), warmth: side(r.manner!.warmth), patience: side(r.manner!.patience), words: r.manner!.quotes.map(q => at(q)) }));
  const free = r.nothing ? entry("nothing", () => aims.some(a => busy.has(a.how)) ? bad("nothing", "this person has something to do, so the day is not free") : at(r.nothing)) : undefined;
  return { faults, life: sealed({ form: SAVED_FORM, agent: p.id, reader: ["author", "model", "rules"].includes(r.by) ? r.by : "author", source: sourceOf(p), aims, worries, people: [...people.values()], mind, habits,
    manner: manner ?? { talk: 0, warmth: 0, patience: 0, words: [] }, ...(free && { free }), ...(faults.some(f => !f.part) && { left: faults.filter(f => !f.part).length }) }) };
}
/** Sentences of the goal with words that no entry quotes. It is no fault. A reader may have missed it. */
export function unread(p: LifeProfile, life: Life): string[] {
  const used = [...life.aims, ...life.worries, ...life.mind, ...life.habits, ...(life.free ? [{ words: life.free }] : [])].map(x => x.words).filter(w => w[0] === "goal");
  return sentences(p.goal ?? "").flatMap((ts: Token[]) => ts.some(t => !isClosed(t) && /\p{L}/u.test(t.text) && !used.some(w => w[1] <= t.from && t.to <= w[2])) ? [(p.goal ?? "").slice(ts[0]!.from, ts.at(-1)!.to)] : []);
}
