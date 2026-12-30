import type { BehaviorTrace, SenseEvent, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";

const heading = "Recent actions and words. Check these against older plans. ";

function entriesOf(text: string) {
  const at = text.indexOf(heading);
  return at < 0 ? [] : text.slice(at + heading.length).split("\n", 1)[0]?.split(" | ") ?? [];
}

// A compact wake can append further context to its final entry.
const exact = (s: string, entry: string) => s === entry || s.startsWith(entry + " ");

/** Compare actual dated entries. A quotation can also be present in a message,
 * another person's words or the answer itself. None attributes it to the asker. */
function reminder(entries: string[], match: (s: string) => boolean, asked: string, said: string) {
  const answer = entries.findIndex(match);
  if (answer < 0) return;
  const self = entries.findIndex(s => exact(s, asked) || exact(s, said));
  return { attributed: self >= 0, adjacent: self >= 0 && self === answer - 1,
    another: entries.some((s, i) => i !== answer && /^\d\d:\d\d [^“]+ said to you “/u.test(s)) };
}

// Independent reading of the simulation's two-reply rule. Keep this list
// fixed across versions when testing whether a change displaces an answer.
const cue = /\b(?:I['’]ll|we['’]ll|I(?: am|['’]m) going to|agreed|promise|deal|I won['’]t|we won['’]t|let['’]s|no|don['’]t|won['’]t|instead|anyway|still|already|please|remember|forget)\b/iu;
type Read = { s: SpeechEvent; seq: number; as: string | undefined };

/** Require independent evidence about the earlier prompt before inspecting
 * the current one. A prompt with neither of the selected answers still counts. */
function twoAnswers(lines: SpeechEvent[], wakes: SenseEvent[], shown: ReadonlyMap<string, { seq: number | undefined }>) {
  const receipts = new Map<string, Read[]>();
  for (const s of lines) for (const [id, r] of Object.entries(s.receipts ?? {})) {
    if (r.receivedSeq === undefined) continue;
    const list = receipts.get(id) ?? [];
    list.push({ s, seq: r.receivedSeq, as: r.as });
    receipts.set(id, list);
  }
  for (const list of receipts.values()) list.sort((a, b) => a.seq - b.seq);
  const pairs = new Set<string>(), review = [];
  let checked = 0, unverified = 0, identical = 0, withQuestion = 0;
  for (const w of wakes) {
    if (!w.promptRecorded || w.seq === undefined) continue;
    const history = receipts.get(w.agent);
    if (!history) continue;
    const seq = w.seq;
    const n = history.findLastIndex(r => r.seq < seq) + 1;
    const selected = history.slice(Math.max(0, n - 120), n).filter(({ s, as }) => {
      const age = Math.floor(w.t / 60) - Math.floor(s.t / 60);
      return as && age > 0 && age <= 60 && s.called?.includes(w.agent) && s.heardBy?.[w.agent] === "clear" && cue.test(s.text);
    }).slice(-2);
    const [a, b] = selected;
    if (!a || !b) continue;
    if (selected.some(({ s }) => (shown.get(JSON.stringify([s.line, w.agent]))?.seq ?? Infinity) >= seq)) {
      unverified++;
      continue;
    }
    const quote = ({ s, as }: Read) => s.clock.slice(0, 5) + " " + as + " said to you “" + s.text.slice(0, 145) + "”";
    if (quote(a) === quote(b)) { identical++; continue; }
    const entries = entriesOf(w.text);
    const pos = selected.map(r => entries.findIndex(e => exact(e, quote(r))));
    checked++;
    pairs.add(JSON.stringify([w.agent, a.s.line, b.s.line]));
    if (pos.some((p, i) => p > 0 && entries[p - 1]?.slice(6).startsWith("you asked " + selected[i]?.as + " “"))) withQuestion++;
    if ((pos[0] ?? -1) < 0 || (pos[1] ?? -1) <= (pos[0] ?? -1))
      review.push({ agent: w.agent, clock: w.clock, t: w.t, earlier: a.s.t, first: a.s.line, second: b.s.line, positions: pos });
  }
  return { checked, retained: checked - review.length, distinctPairs: pairs.size, unverified, identical, withQuestion, review };
}

/** Inspect literal answer reminders, leaving the person's other memory
 * unmeasured. Require a verified direct question in the respondent's input,
 * and a verified return in the asker's input. Neither establishes intent. */
export function answerContext(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>, links: ReadonlyMap<string, readonly string[]>) {
  const lines = trace.speech.filter(s => s.kind === "say");
  const shown = new Map(prompts.rows.filter(r => r.status === "verified").map(r => [JSON.stringify([r.line, r.agent]), r]));
  const rows = [], encounters = [], verifiedReplies = [];
  let eligible = 0, ambiguous = 0;
  const lastDirected = new Map<string, SpeechEvent>();
  for (const a of lines) {
    const agent = a.to, to = a.agent, name = agent && a.receipts?.[agent]?.as;
    if (!agent || !to || agent === to || !a.place) continue;
    lastDirected.set(JSON.stringify([to, agent, a.place]), a);
    if (!name || !a.line || !a.text || a.text.length > 145
      || a.heardBy?.[agent] !== "clear" || a.receipts?.[agent]?.invalid) continue;
    const seen = shown.get(JSON.stringify([a.line, agent]));
    const q = lastDirected.get(JSON.stringify([agent, to, a.place]));
    if (!seen || !q?.line || !/[?？]/u.test(q.text) || q.text.length > 160 || !links.get(a.line)?.includes(q.line)
      || q.heardBy?.[to] !== "clear" || a.t - q.t > 30 || a.t < q.t) continue;
    eligible++;
    if (seen.seq !== undefined) verifiedReplies.push({ question: q.line, reply: a.line, agent, to, t: seen.t, seq: seen.seq, clock: seen.clock });
    const repeat = lines.find(s => s.agent === to && s.to === agent && s.text === a.text && s.line !== a.line);
    // A generic answer like "No." can belong to several earlier questions.
    // Do not attach a reminder to the later one on the strength of its words.
    if (repeat && (repeat.seq ?? 0) < (a.seq ?? 0)) { ambiguous++; continue; }
    const answer = a.clock.slice(0, 5) + " " + name + " said to you “" + a.text + "”";
    const asked = q.clock.slice(0, 5) + " you asked " + name + " “" + q.text + "”";
    const said = q.clock.slice(0, 5) + " you said “" + q.text + "”";
    // The travel list and the selected reply list use different formats.
    // Keep denominators separate and require the full dated quotation in each.
    const visit = a.clock.slice(0, 5) + " you heard " + name + " at ";
    const end = " say “" + a.text + "”";
    const direct = [], away = [];
    for (const w of trace.sense) {
      if (w.agent !== agent || !w.promptRecorded || (w.seq ?? 0) <= (seen.seq ?? Infinity)
        || w.t - a.t < 60 || w.t - a.t > 3600 || (repeat && (w.seq ?? Infinity) >= (repeat.seq ?? 0))
        || !w.text.includes("“" + a.text + "”")) continue;
      const entries = entriesOf(w.text);
      const point = { t: w.t, clock: w.clock, literal: w.text.includes("“" + q.text + "”") };
      const context = reminder(entries, s => exact(s, answer), asked, said);
      if (context) direct.push({ ...point, ...context });
      const other = reminder(entries, s => {
        const i = s.indexOf(end, visit.length);
        return s.startsWith(visit) && i > visit.length && !/[“”]/u.test(s.slice(visit.length, i)) && exact(s.slice(i), end);
      }, asked, said);
      if (other) away.push({ ...point, ...other });
    }
    for (const instances of [direct, away]) {
      const first = instances[0], last = instances.at(-1);
      if (!first || !last) continue;
      const missing = instances.find(w => !w.attributed);
      const row = { agent, to, earlier: q.t, t: last.t, clock: q.clock, question: q.line, reply: a.line, words: a.words,
        first: first.clock, last: last.clock, firstWithout: missing?.clock ?? null, reminders: instances.length,
        withQuestion: instances.filter(w => w.attributed).length, literalQuestion: instances.filter(w => w.literal).length,
        adjacent: instances.filter(w => w.adjacent).length, withSecondAnswer: instances.filter(w => w.another).length,
        afterFiveMinutes: instances.filter(w => w.t - a.t >= 300).length };
      if (instances === direct) rows.push(row);
      else encounters.push(row);
    }
  }
  return { eligible, ambiguous, verifiedReplies,
    encounters: { rows: encounters, reminders: encounters.reduce((n, r) => n + r.reminders, 0),
      withQuestion: encounters.reduce((n, r) => n + r.withQuestion, 0), adjacent: encounters.reduce((n, r) => n + r.adjacent, 0) },
    retention: twoAnswers(lines, trace.sense, shown), reminders: rows.reduce((n, r) => n + r.reminders, 0),
    withQuestion: rows.reduce((n, r) => n + r.withQuestion, 0), literalQuestion: rows.reduce((n, r) => n + r.literalQuestion, 0),
    adjacent: rows.reduce((n, r) => n + r.adjacent, 0), withSecondAnswer: rows.reduce((n, r) => n + r.withSecondAnswer, 0), rows };
}
