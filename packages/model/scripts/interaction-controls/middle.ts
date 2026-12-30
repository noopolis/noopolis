// Aggregate counts only. Sensor annotations do not establish who was listening.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { middleSensitivity } from "../../src/measure/middle-sensitivity.ts";
import { middleTurns } from "../../src/measure/middle-turns.ts";
import { chime, type Session } from "./sources.ts";

function measure(s: Session, join: number | null, round: boolean) {
  const time = (value: number) => round ? Math.floor(value / 1000) : value / 1000;
  const lines = s.intervals.toSorted((a, b) => a.start - b.start).map((e, i) => ({
    id: String(i), speaker: e.speaker, start: time(e.start), end: time(e.end), room: e.room, words: e.words ?? 0,
  }));
  const { recorded, all, rows } = middleTurns(lines, join);
  const probes = { extended: 0, oneWord: 0, eightWords: 0 };
  // Isolate the original three segments and vary only the middle one's end or word count.
  if (!round && join === null) {
    const channels = new Map<string, typeof lines>();
    for (const line of lines) {
      const group = channels.get(line.room) ?? [];
      group.push(line);
      channels.set(line.room, group);
    }
    const eligible = new Set(rows.filter(r => ["separate", "margin"].includes(r.recorded)).map(r => r.id));
    for (const channel of channels.values()) for (const [i, b] of channel.entries()) {
      if (!eligible.has(b.id)) continue;
      const a = channel[i - 1], c = channel[i + 1];
      assert(a && c);
      const trial = (edit: Partial<typeof b>) => middleTurns([a, { ...b, ...edit }, c], null).recorded;
      probes.extended += trial({ end: c.start + 1 }).overlap.n;
      probes.oneWord += trial({ words: 1 }).separate.brief;
      const long = trial({ words: 8 }).separate;
      probes.eightWords += long.n - long.brief;
    }
  }
  if (!round && join === null) for (const n of Object.values(probes)) assert.equal(n, recorded.separate.n);
  return { id: s.id, join, resolution: round ? "seconds" : "original", all, ...recorded,
    ...(!round && join === null && { probes, sensitivity: middleSensitivity(lines, "recorded") }) };
}

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const results = [];
for (const pooled of [false, true]) {
  const sessions = chime(!!values.reserved, pooled);
  const n = pooled ? 8 : 2;
  assert.equal(sessions.length, n * (values.reserved ? 2 : 1));
  for (const [i, s] of sessions.entries()) for (const join of [null, 6]) for (const round of [false, true]) {
    results.push({ development: i < n, pooled, ...measure(s, join, round) });
  }
}
process.stdout.write(JSON.stringify({ source: "CHiME-6", results }, null, 2) + "\n");
