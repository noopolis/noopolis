import type { SpeechInterval } from "./conversation-timing.ts";

interface Line extends SpeechInterval {
  estimatedSpeechSec?: number;
}
export interface RhythmMoment {
  room: string; earlier: number; t: number; speakers: number; words: number | null;
  measuredOverlap: boolean | null; estimatedOverlap: boolean | null;
}

type Boundary = {
  alternating: number; known: number; oneSecondOrMore: number; nonOverlapping: number;
  aligned: { earlier: number; t: number; room: string; speakers: string[]; linked: number | null }[];
};
const empty = (): Boundary => ({ alternating: 0, known: 0, oneSecondOrMore: 0, nonOverlapping: 0, aligned: [] });

/** Five strictly alternating lines, same two voices. Estimate and annotation
 * are separate samples. Endpoints may be rounded. Require each of the four
 * prior lines to occupy at least one tick before comparing non-overlap. */
function boundaries(group: Line[], tally: Boundary, endpoint: (e: Line) => number | undefined,
  linked?: ReadonlyMap<string, readonly string[]>) {
  const first = group[0], second = group[1], last = group[4];
  if (!first || !second || !last || first.speaker === second.speaker ||
    !group.every((e, i) => e.speaker === (i % 2 ? second : first).speaker)) return;
  tally.alternating++;
  const edges = group.slice(0, 4).map((a, i) => ({ a, b: group[i + 1], end: endpoint(a) }));
  if (edges.some(({ a, end }) => end === undefined || !Number.isFinite(end) || end < a.start)) return;
  tally.known++;
  if (edges.some(({ a, end }) => (end ?? 0) - a.start < 1)) return;
  tally.oneSecondOrMore++;
  if (edges.some(({ b, end }) => !b || (end ?? 0) > b.start)) return;
  tally.nonOverlapping++;
  if (!edges.every(({ b, end }) => b?.start === end)) return;
  const coverage = edges.map(({ a, b }) => a.id && b?.id ? linked?.get(b.id)?.includes(a.id) : undefined);
  tally.aligned.push({ earlier: first.start, t: last.start, room: first.room, speakers: [first.speaker, second.speaker],
    linked: coverage.includes(undefined) ? null : coverage.filter(Boolean).length });
}

/** Every five consecutive starts with at least two speakers in one channel,
 * no gap over 30 seconds. Windows can overlap. Times are in seconds.
 * A dense passage is a place to watch, never a failure by itself. */
export function speechRhythm(lines: readonly Line[], resolution: number | null, linked?: ReadonlyMap<string, readonly string[]>) {
  const channels = new Map<string, Line[]>();
  const dense: RhythmMoment[] = [], regular: RhythmMoment[] = [];
  const measured = empty(), estimated = empty();
  if (resolution !== 1) return { available: false, windows: 0, dense, regular, measured, estimated };
  let windows = 0;
  for (const row of [...lines].sort((a, b) => a.start - b.start)) {
    if (!row.room || !row.speaker || !Number.isFinite(row.start)) continue;
    const group = channels.get(row.room) ?? [];
    const previous = group.at(-1);
    if (previous && row.start - previous.start > 30) group.length = 0;
    group.push(row);
    channels.set(row.room, group);
    if (group.length > 5) group.shift();
    const first = group[0];
    if (!first || group.length < 5) continue;
    const speakers = new Set(group.map(l => l.speaker)).size;
    if (speakers < 2) continue;
    windows++;
    if (speakers === 2) {
      boundaries(group, measured, e => e.end, linked);
      boundaries(group, estimated, e => e.estimatedSpeechSec === undefined ? undefined : e.start + e.estimatedSpeechSec, linked);
    }
    const span = row.start - first.start;
    const fixed = span > 0 && group.every((l, i) => l.start === first.start + i * span / 4);
    if (span > 6 && !fixed) continue;
    const overlap = (end: (line: Line) => number | undefined) => {
      let unknown = false;
      for (let i = 0; i < group.length - 1; i++) {
        const line = group[i];
        if (!line) continue;
        const next = group.slice(i + 1).find(n => n.speaker !== line.speaker);
        if (!next) continue;
        const value = end(line);
        if (value === undefined) unknown = true;
        else if (value > next.start) return true;
      }
      return unknown ? null : false;
    };
    const moment = { room: row.room, earlier: first.start, t: row.start, speakers,
      words: group.every(l => l.words !== undefined) ? group.reduce((n, l) => n + (l.words ?? 0), 0) : null,
      measuredOverlap: overlap(l => l.end), estimatedOverlap: overlap(l => l.estimatedSpeechSec === undefined ? undefined : l.start + l.estimatedSpeechSec) };
    if (span <= 6) dense.push(moment);
    if (fixed) regular.push(moment);
  }
  return { available: true, windows, dense, regular, measured, estimated };
}
