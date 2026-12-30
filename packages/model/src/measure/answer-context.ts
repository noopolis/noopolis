import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";

const heading = "Recent actions and words. Check these against older plans. ";

/** Compare actual dated entries. A quotation can also be present in a message,
 * another person's words or the answer itself. None attributes it to the asker. */
function reminder(text: string, expected: string, asked: string, said: string) {
  const at = text.indexOf(heading);
  if (at < 0) return;
  const entries = text.slice(at + heading.length).split("\n", 1)[0]?.split(" | ") ?? [];
  // A compact wake can append further context to its final entry.
  const exact = (s: string, entry: string) => s === entry || s.startsWith(entry + " ");
  const answer = entries.findIndex(s => exact(s, expected));
  if (answer < 0) return;
  const self = entries.findIndex(s => exact(s, asked) || exact(s, said));
  return { attributed: self >= 0, adjacent: self >= 0 && self === answer - 1,
    another: entries.some((s, i) => i !== answer && /^\d\d:\d\d [^“]+ said to you “/u.test(s)) };
}

/** Inspect literal answer reminders, leaving the person's other memory
 * unmeasured. Require a verified direct question in the respondent's input,
 * and a verified return in the asker's input. Neither establishes intent. */
export function answerContext(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>, links: ReadonlyMap<string, readonly string[]>) {
  const lines = trace.speech.filter(s => s.kind === "say");
  const shown = new Map(prompts.rows.filter(r => r.status === "verified").map(r => [JSON.stringify([r.line, r.agent]), r]));
  const rows = [];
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
    const repeat = lines.find(s => s.agent === to && s.to === agent && s.text === a.text && s.line !== a.line);
    // A generic answer like "No." can belong to several earlier questions.
    // Do not attach a reminder to the later one on the strength of its words.
    if (repeat && (repeat.seq ?? 0) < (a.seq ?? 0)) { ambiguous++; continue; }
    const answer = a.clock.slice(0, 5) + " " + name + " said to you “" + a.text + "”";
    const asked = q.clock.slice(0, 5) + " you asked " + name + " “" + q.text + "”";
    const said = q.clock.slice(0, 5) + " you said “" + q.text + "”";
    const instances = [];
    for (const w of trace.sense) {
      if (w.agent !== agent || !w.promptRecorded || (w.seq ?? 0) <= (seen.seq ?? Infinity)
        || w.t - a.t < 60 || w.t - a.t > 3600 || (repeat && (w.seq ?? Infinity) >= (repeat.seq ?? 0)) || !w.text.includes(answer)) continue;
      const context = reminder(w.text, answer, asked, said);
      if (context) instances.push({ t: w.t, clock: w.clock, literal: w.text.includes("“" + q.text + "”"), ...context });
    }
    const first = instances[0], last = instances.at(-1);
    if (!first || !last) continue;
    const missing = instances.find(w => !w.attributed);
    rows.push({ agent, to, earlier: q.t, t: last.t, clock: q.clock, question: q.line, reply: a.line, words: a.words,
      first: first.clock, last: last.clock, firstWithout: missing?.clock ?? null, reminders: instances.length,
      withQuestion: instances.filter(w => w.attributed).length, literalQuestion: instances.filter(w => w.literal).length,
      adjacent: instances.filter(w => w.adjacent).length, withSecondAnswer: instances.filter(w => w.another).length,
      afterFiveMinutes: instances.filter(w => w.t - a.t >= 300).length });
  }
  return { eligible, ambiguous, reminders: rows.reduce((n, r) => n + r.reminders, 0),
    withQuestion: rows.reduce((n, r) => n + r.withQuestion, 0), literalQuestion: rows.reduce((n, r) => n + r.literalQuestion, 0),
    adjacent: rows.reduce((n, r) => n + r.adjacent, 0), withSecondAnswer: rows.reduce((n, r) => n + r.withSecondAnswer, 0), rows };
}
