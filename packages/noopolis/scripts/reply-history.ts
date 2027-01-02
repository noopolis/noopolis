import { spokenWords, type BehaviorTrace } from "@noopolis/model";
import { replyAccess } from "./reply-access.ts";
import { scoreChoices } from "./reply-votes.ts";

type Line = ReturnType<typeof replyAccess>["lines"][number];
const flat = (s: string) => s.replace(/\s+/gu, " ").trim();
const said = (line: Line) => flat(line.speaker + " “" + line.text + "”");
const normalized = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? "";
const subjects = [
  "milk|leche", "eggs?|cartons?", "bread|loaf|loaves|toast", "yerba|mate|gourd", "coffee|café|espresso",
  "tea|kettle|boil|boiling", "breakfast|desayuno", "dinner|supper", "rice|arroz", "pasta|spaghetti|noodles",
  "school|classes|class|students?|teaching|lessons?|teacher|homework", "meeting|meetings|zoom",
  "cellos?|bow|strings", "cardboard|garage|scissors|tape|roof", "envelope|landlord|rent",
  "balcony|clapping|applause|clap", "masks?|sewing|sew|stitch|elastic",
  "shops?|shopping|groceries|store|market|supermarket|aisles?", "pesos?|change|cash|bills?|coins?",
  "door|doorstep|doormat|landing|threshold", "lockdown|quarantine|virus|covid|pandemic",
  "bed|sleep|asleep|awake|bedtime|slept", "phone|call|text|messages?|voicemail",
  "windows?|curtains?", "book|novel|reading|pages?", "cartoons?|television|tv|news",
].map(words => new RegExp("\\b(?:" + words + ")\\b", "iu"));

/** No reply content is used to choose a match. Keep only preceding speech
 * available to this respondent, and stop rather than bridge a missing turn. */
export function historyOptions(trace: BehaviorTrace, source: string, model: string) {
  const { lines, linked, known } = replyAccess(trace);
  const rooms = new Map<string, Line[]>(), choices = [];
  for (const line of lines) {
    const local = rooms.get(line.room) ?? [];
    local.push(line);
    rooms.set(line.room, local);
  }
  for (const [room, local] of rooms) for (const [i, reply] of local.entries()) {
    const cue = local[i - 1], agent = reply.speaker;
    if (!cue || cue.speaker === agent || cue.to && cue.to !== agent || reply.start - cue.start > 30
      || !linked(cue, reply) || !known(cue, reply)) continue;
    const pair = [agent, cue.speaker], prior: Line[] = [];
    for (let j = i - 2; j >= 0 && prior.length < 4; j--) {
      const line = local[j];
      if (!line || cue.start - line.start > 120 || !pair.includes(line.speaker) || line.to && !pair.includes(line.to)
        || line.available > reply.start || (line.speaker !== agent && !known(line, reply))) break;
      prior.unshift(line);
    }
    if (!prior.length) continue;
    const text = prior.map(s => s.text).join(" ");
    const topics = subjects.flatMap((re, n) => re.test(text) ? [n] : []);
    const speakers = prior.map(s => s.speaker);
    choices.push({ source, model, room, agent, clock: reply.clock, seq: reply.seq, speakers,
      pattern: JSON.stringify([model, room, pair, speakers]), topics, words: spokenWords(text),
      history: prior.map(said).join(" / "), cue: said(cue), reply: said(reply) });
  }
  return choices;
}

type Candidate = ReturnType<typeof historyOptions>[number];

export function compatibleHistory(a: Candidate, b: Candidate) {
  return a.source !== b.source && !!a.model && a.pattern === b.pattern && a.topics.some(t => b.topics.includes(t))
    && Math.abs(a.words - b.words) <= Math.max(3, Math.max(a.words, b.words) / 4)
    && normalized(a.history) !== normalized(b.history);
}

type Pick = { target: Candidate; donor: Candidate | null };
type Draw = (limit: number) => number;

// Both sides have an eligible reply of their own. Match scarce sources
// first. No recording can supply the answer to a different probe.
export function matchHistories(pool: Candidate[][], draw: Draw) {
  const grouped = new Map<string, Candidate[]>();
  const links = new Map<string, Map<string, [Candidate, Candidate][]>>();
  const add = (a: Candidate, b: Candidate) => {
    const byDonor = links.get(a.source) ?? new Map<string, [Candidate, Candidate][]>();
    const rows = byDonor.get(b.source) ?? [];
    rows.push([a, b]);
    byDonor.set(b.source, rows);
    links.set(a.source, byDonor);
  };
  for (const c of pool.flat()) {
    const rows = grouped.get(c.pattern) ?? [];
    for (const other of rows) if (compatibleHistory(c, other)) {
      add(c, other);
      add(other, c);
    }
    rows.push(c);
    grouped.set(c.pattern, rows);
  }
  const choices: Pick[] = [];
  const used = new Set<string>();
  const random = <T>(values: T[]) => {
    const result = values[draw(values.length)];
    if (!result) throw Error("Empty history draw");
    return result;
  };
  for (;;) {
    const remaining = [...links].filter(([s]) => !used.has(s)).map(([source, donors]) =>
      ({ source, donors: [...donors].filter(([s]) => !used.has(s)) })).filter(group => group.donors.length);
    if (!remaining.length) break;
    const fewest = Math.min(...remaining.map(g => g.donors.length));
    const { donors } = random(remaining.filter(g => g.donors.length === fewest));
    const [, pairs] = random(donors);
    const [one, two] = random(pairs);
    const [target, donor] = draw(2) ? [one, two] : [two, one];
    used.add(target.source);
    used.add(donor.source);
    choices.push({ target, donor });
  }
  const available = pool.filter(group => group.length);
  const unmatched = available.filter(group => !group.some(c => used.has(c.source)));
  const pairs = choices.length;
  // Repeated seeds can give separate recordings the same dialogue.
  // An identical control must be new even on the sheet without replies.
  const signature = (c: Candidate) => normalized(c.history + " " + c.cue);
  const shown = new Set(choices.map(p => signature(p.target)));
  const wanted = Math.min(4, Math.ceil(pairs / 4));
  while (choices.length - pairs < wanted && unmatched.length) {
    const [group] = unmatched.splice(draw(unmatched.length), 1);
    const available = group?.filter(c => !shown.has(signature(c)));
    if (!available?.length) continue;
    const target = random(available);
    shown.add(signature(target));
    choices.splice(draw(choices.length + 1), 0, { target, donor: null });
  }
  const summary = { recordings: pool.length, candidates: pool.flat().length, noContext: pool.length - available.length,
    noMatch: available.length - links.size, unusedMatches: links.size - 2 * pairs, pairs, identical: choices.length - pairs };
  return { summary, choices };
}

export function historySheets(choices: Pick[], draw: Draw) {
  const key = choices.map(({ target, donor }, i) => ({
    n: i + 1, source: target.source, clock: target.clock, seq: target.seq, agent: target.agent,
    donor: donor?.source ?? null, otherClock: donor?.clock ?? null, otherSeq: donor?.seq ?? null,
    words: target.words, otherWords: donor?.words ?? target.words, lines: target.speakers.length,
    correct: donor ? draw(2) ? "A" : "B" : "same",
  }));
  function sheet(reverse: boolean, reply: boolean) {
    const rows = choices.map(({ target, donor }, i) => {
      const other = donor?.history ?? target.history;
      const [a, b] = (key[i]?.correct === "A") !== reverse ? [target.history, other] : [other, target.history];
      return `${i + 1}. A · ${a}\n   B · ${b}\n   Cue · ${target.cue}` + (reply ? "\n   Reply · " + target.reply : "");
    });
    return (reverse ? rows.reverse() : rows).join("\n\n") + "\n";
  }
  return { key, sheet };
}

export function scoreHistories(key: unknown, first: string, second: string) {
  if (!Array.isArray(key) || !key.length) throw Error("Expected a nonempty answer key");
  const ids: number[] = [], positions: string[] = [], controls = [];
  const votes = [first, second].map(s => s.toUpperCase().replace(/\s/gu, ""));
  if (votes.some(s => s.length !== key.length || !/^[ABTNU]+$/u.test(s))) throw Error("Expected one A/B/T/N/U vote per probe");
  const rated = ["", ""];
  for (const [i, entry] of (key as unknown[]).entries()) {
    if (!entry || typeof entry !== "object" || !("n" in entry) || entry.n !== i + 1 || !("correct" in entry))
      throw Error("Invalid or unordered answer key");
    const [a, b] = votes.map(s => s.charAt(i));
    if (!a || !b) throw Error("Missing vote");
    if (entry.correct === "same") {
      controls.push({ n: i + 1, first: a, second: b, directional: Number(/[AB]/u.test(a)) + Number(/[AB]/u.test(b)) });
      continue;
    }
    if (entry.correct !== "A" && entry.correct !== "B") throw Error("Invalid history key");
    ids.push(i + 1);
    positions.push(entry.correct);
    rated[0] += a;
    rated[1] += b;
  }
  if (!rated[0] || !rated[1]) throw Error("No matched trials");
  const result = scoreChoices(positions, rated[0], rated[1]);
  const index = (list: number[]) => list.map(n => ids[n - 1]);
  return { ...result, original: index(result.original), alternative: index(result.alternative), both: index(result.both),
    neither: index(result.neither), unsure: index(result.unsure), disagreements: index(result.disagreements), controls };
}
