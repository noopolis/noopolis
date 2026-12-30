import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";

type Cell = { lines: number; actors: Set<string>; opportunities: number; hits: number };
type Table = Map<string | null, Cell>;
const entries = (table: Table) => [...table].map(([place, cell]) => ({
  place, lines: cell.lines, speakers: cell.actors.size, opportunities: cell.opportunities, hits: cell.hits,
})).sort((a, b) => b.lines - a.lines);

/** Attribute an opportunity and a hit to the later line, without resetting
 * the speaker's history at a move or minute boundary. A place is the source
 * of a line. It says nothing about who lives there, or who could hear it. */
export function speechPlaces(trace: BehaviorTrace, speech: readonly SpeechEvent[],
  possible: ReadonlySet<SpeechEvent>, hits: ReadonlySet<SpeechEvent>) {
  const start = traceStart(trace);
  const all: Table = new Map();
  const bins = Array.from({ length: Math.max(1, Math.ceil(trace.durationSec / 60)) }, (): Table => new Map());
  let outside = 0;
  for (const line of speech) {
    const offset = line.t - start, bin = bins[Math.floor(offset / 60)];
    if (!bin || offset < 0 || offset >= trace.durationSec) {
      outside++;
      continue;
    }
    for (const table of [all, bin]) {
      const key = line.place.trim() ? line.place : null;
      const cell = table.get(key) ?? { lines: 0, actors: new Set<string>(), opportunities: 0, hits: 0 };
      cell.lines++;
      if (line.agent) cell.actors.add(line.agent);
      if (possible.has(line)) cell.opportunities++;
      if (hits.has(line)) cell.hits++;
      table.set(key, cell);
    }
  }
  const places = entries(all), minutes = bins.map(entries);
  const known = places.filter(p => p.place !== null);
  const unknown = all.get(null)?.lines ?? 0;
  const summary = { placed: speech.length - outside - unknown, unknown, outside, places: known.length,
    peak: known[0]?.lines ?? 0, minutes: 0, single: 0, singleLines: 0, singleOpportunities: 0, singleHits: 0 };
  // Even one unclocked line may belong to any minute. A lone line
  // necessarily comes from a single place, so count only 2+ starts.
  if (speech.every(s => Number.isFinite(s.t))) minutes.forEach((rows, i) => {
    if ((i + 1) * 60 > trace.durationSec || rows.some(r => r.place === null) || rows.reduce((n, r) => n + r.lines, 0) < 2) return;
    summary.minutes++;
    const [first] = rows;
    if (rows.length !== 1 || !first) return;
    summary.single++;
    summary.singleLines += first.lines;
    summary.singleOpportunities += first.opportunities;
    summary.singleHits += first.hits;
  });
  return { places, minutes, summary };
}
