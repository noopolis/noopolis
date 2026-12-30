import type { SenseEvent, SpeechEvent } from "./behavior-types.ts";
import type { SpeechInterval } from "./conversation-timing.ts";
import { SPEECH_UNDERWAY } from "./shared-replies.ts";

type Interval = SpeechInterval & { words: number; end: number };

function counts() {
  return { starts: 0, long: 0, during: 0, briefDuring: 0, longDuring: 0, duringTwo: 0, longDuringTwo: 0 };
}
function add(total: ReturnType<typeof counts>, words: number, others: number) {
  total.starts++;
  if (words >= 8) total.long++;
  if (!others) return;
  total.during++;
  if (words <= 3) total.briefDuring++;
  if (words >= 8) total.longDuring++;
  if (others >= 2) {
    total.duringTwo++;
    if (words >= 8) total.longDuringTwo++;
  }
}

/** Same channel, strict interior of another person's interval. Multiple
 * simultaneous annotations of that person count as just one voice. Never
 * mix annotated ends and model estimates in a sample. */
export function overlappingStarts(lines: readonly Interval[]) {
  const active = new Map<string, Interval[]>(), totals = counts();
  for (const line of lines.toSorted((a, b) => a.start - b.start)) {
    if (!line.room || !line.speaker || !Number.isFinite(line.start) || !Number.isFinite(line.end)
      || line.end < line.start || !(line.words > 0)) throw Error("Invalid speech interval");
    const current = (active.get(line.room) ?? []).filter(p => p.end > line.start);
    const voices = new Set(current.filter(p => p.start < line.start && p.speaker !== line.speaker).map(p => p.speaker));
    add(totals, line.words, voices.size);
    current.push(line);
    active.set(line.room, current);
  }
  return totals;
}

function sample(lines: readonly SpeechEvent[], endOf: (line: SpeechEvent) => number | undefined) {
  const rows = lines.flatMap(s => {
    const end = endOf(s);
    return end !== undefined && s.room && s.place && s.words > 0 && Number.isFinite(end) && Number.isFinite(s.t) && end >= s.t
      ? [{ room: JSON.stringify([s.place, s.room]), speaker: s.agent, words: s.words, start: s.t, end }] : [];
  });
  // Missing ends can turn an overlap into a false negative. Require the
  // entire spoken sample, and expose missing coverage even on old runs.
  return { missing: lines.length - rows.length, totals: rows.length && rows.length === lines.length ? overlappingStarts(rows) : null };
}

/** A cue records what the listener could notice at decision time. It can
 * precede the action or come from a neighboring space. Count separately
 * from the room clock and do not infer it from later receipts. */
export function speechOverlap(spoken: readonly SpeechEvent[], wakes: ReadonlyMap<string, SenseEvent>) {
  const totals = counts(), references = new Map<string, SpeechEvent | null>();
  for (const s of spoken) if (s.line) references.set(s.line, references.has(s.line) ? null : s);
  const rows = [];
  let unknown = 0;
  for (const s of spoken) {
    const w = s.line && references.get(s.line) && wakes.get(s.line);
    if (!w || !w.speakingLines || w.t > s.t || w.agent !== s.agent || !(s.words > 0)
      || w.text.includes(SPEECH_UNDERWAY) !== !!w.speakingLines.length) { unknown++; continue; }
    const prior = w.speakingLines.map(id => references.get(id));
    const voices = new Set(prior.flatMap(p => p && p.agent !== s.agent && p.t < w.t
      && (p.endSec === undefined || w.t < p.endSec)
      && (p.estimatedSpeechSec === undefined || w.t < p.t + p.estimatedSpeechSec) ? [p.agent] : []));
    if (voices.size !== prior.length) { unknown++; continue; }
    add(totals, s.words, voices.size);
    if (voices.size) rows.push({ agent: s.agent, t: s.t, clock: s.clock, earlier: w.t, cue: w.clock, words: s.words, others: voices.size });
  }
  return { recorded: sample(spoken, s => s.endSec), modeled: sample(spoken,
    s => s.estimatedSpeechSec === undefined ? undefined : s.t + s.estimatedSpeechSec), cues: { unknown, totals, rows } };
}
