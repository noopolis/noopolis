import { normalSpeechHearing, observableRows, type BehaviorTrace } from "@noopolis/model";
import { spokenLine } from "../server/blind-review.ts";

type Row = { t: number; seq: number; text: string; label?: string };
type Speech = BehaviorTrace["speech"][number];
const clean = (s: string) => s.replace(/\s+/gu, " ").trim();
function heard(line: Speech) {
  if (!line.line) return "unknown";
  return Object.entries(line.heardBy ?? {}).map(([who, band]) =>
    clean(who) + " " + clean(band) + (band === "partial" ? " “" + clean(line.receipts?.[who]?.words ?? "") + "”" : ""))
    .join(", ") || "none recorded";
}

/** Keep the same local rows regardless of who heard the words. In particular,
 * a voice-only case must never get selected context from its hearing labels. */
export function audienceOptions(trace: BehaviorTrace, source: string, model: string, lookbackSec = 15) {
  if (!Number.isSafeInteger(lookbackSec) || lookbackSec < 0) throw Error("Expected a nonnegative number of whole seconds");
  const speech = trace.speech.filter(s => s.kind === "say");
  const activity = observableRows({ ...trace, speech: [], drafts: [], textPresentations: [],
    action: trace.action.filter(a => !["read", "say", "wait", "phone", "post"].includes(a.verb)) });
  return speech.flatMap(s => {
    const band = normalSpeechHearing(s);
    if (!s.place || s.seq === undefined || !s.line || !s.words || !band || band === "unfinished" || band === "unknown") return [];
    const relevant = (id: string) => !!id && (s.agent === id || s.to === id);
    const close = (t: number) => t >= s.t - lookbackSec && t <= s.t + 15;
    const rows: Row[] = activity.filter(e => close(e.t) && (e.place === s.place || e.participants.some(relevant)))
      .map(e => ({ t: e.t, seq: e.seq, text: clean(e.text) }));
    for (const line of speech) {
      if (!close(line.t) || !(line.place === s.place || relevant(line.agent) || (line.to && relevant(line.to)))) continue;
      const spot = line.spot && line.spot !== line.room ? " · " + clean(line.spot) : "";
      rows.push({ t: line.t, seq: line.seq ?? 0, text: (line === s ? ">> " : "   ") + spokenLine(line) + spot, label: heard(line) });
    }
    rows.sort((a, b) => a.t - b.t || a.seq - b.seq);
    return [{ source, model, agent: s.agent, place: s.place, clock: s.clock, id: s.line, seq: s.seq,
      directed: !!s.to, words: s.words, band, rows, lookbackSec }];
  });
}

type Sample = ReturnType<typeof audienceOptions>[number];
export function audienceSheets(pool: Sample[], next: (n: number) => number) {
  const targets = pool.filter(v => v.band === "voiceOnly" || v.band === "unheard");
  const used = new Set<Sample>(), selected: { sample: Sample; group: number }[] = [];
  for (const [index, target] of targets.entries()) {
    const group = index + 1;
    selected.push({ sample: target, group });
    for (const band of ["clear", "partialOnly"]) {
      const cases = pool.filter(v => v.agent === target.agent && v.model === target.model && v.place === target.place
        && v.band === band && !used.has(v));
      const [match] = cases.sort((a, b) => Number(a.source !== target.source) - Number(b.source !== target.source)
        || Number(a.directed !== target.directed) - Number(b.directed !== target.directed)
        || Math.abs(a.words - target.words) - Math.abs(b.words - target.words));
      if (match) { used.add(match); selected.push({ sample: match, group }); }
    }
  }
  const shuffled: typeof selected = [];
  while (selected.length) {
    const [picked] = selected.splice(next(selected.length), 1);
    if (!picked) throw Error("Invalid random index");
    shuffled.push(picked);
  }
  const key = shuffled.map(({ sample: s, group }, index) => ({ n: index + 1, group, source: s.source, id: s.id,
    clock: s.clock, agent: s.agent, place: s.place, band: s.band, directed: s.directed, words: s.words, lookbackSec: s.lookbackSec }));
  function sheet(reverse: boolean, hearing: boolean) {
    const blocks = shuffled.map(({ sample }, i) => ["#" + (i + 1), ...sample.rows.map(r =>
      r.text + (hearing && r.label ? "\n      Hearing · " + r.label : ""))].join("\n"));
    return (reverse ? blocks.reverse() : blocks).join("\n\n") + "\n";
  }
  return { key, sheet };
}

/** Codes follow numbered cases, even for the reader who saw them in reverse. */
export function scoreAudience(key: unknown, first: string, second: string) {
  if (!Array.isArray(key) || !key.length) throw Error("Expected nonempty key");
  const votes = [first, second].map(s => s.toUpperCase().replace(/\s/gu, ""));
  if (votes.some(s => s.length !== key.length || !/^[PSU]+$/u.test(s))) throw Error("Expected one P/S/U per case");
  const byBand: Record<string, { count: number; plausible: number[]; strange: number[]; unclear: number[]; split: number[] }> = {};
  for (const [i, entry] of (key as unknown[]).entries()) {
    if (!entry || typeof entry !== "object" || !("n" in entry) || entry.n !== i + 1 || !("band" in entry)
      || typeof entry.band !== "string" || !["voiceOnly", "unheard", "clear", "partialOnly"].includes(entry.band))
      throw Error("Invalid or unordered audience key");
    const row = byBand[entry.band] ??= { count: 0, plausible: [], strange: [], unclear: [], split: [] };
    row.count++;
    const [a, b] = votes.map(s => s.charAt(i));
    const k = a !== b ? "split" : a === "P" ? "plausible" : a === "S" ? "strange" : "unclear";
    row[k].push(i + 1);
  }
  return byBand;
}
