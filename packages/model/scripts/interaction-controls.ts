// Public annotations are read in memory. Emit numerical summaries, never transcript text.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { speakerSwitches, startTimeControl, summarizeTiming, switchLoad, timingDistance } from "../src/measure/conversation-timing.ts";
import { activityChecks } from "./interaction-controls/activity.ts";
import { sessions, type Session, type Interval } from "./interaction-controls/sources.ts";

const { values } = parseArgs({ options: { reserved: { type: "boolean" }, "skip-activity": { type: "boolean" } } });
const { development, holdout } = sessions(Boolean(values.reserved));

/** Insert pauses without altering durations, actor sequence, rooms or annotation order. */
function delay(intervals: Interval[], pause: number, every = 1) {
  const prior = new Map<string, Interval>();
  let shift = 0,
    switches = 0;
  return intervals.map((x) => {
    const p = prior.get(x.room);
    if (p && p.speaker !== x.speaker && ++switches % every === 0) shift = Math.max(shift, p.end + pause - x.start);
    const moved = { ...x, start: x.start + shift, end: x.end + shift };
    prior.set(x.room, moved);
    return moved;
  });
}

function sorted(s: Session) {
  assert(
    s.intervals.length > 10 &&
      s.intervals.every((x) => x.end > x.start && Number.isSafeInteger(x.start) && Number.isSafeInteger(x.end)),
    s.id,
  );
  return s.intervals.toSorted((x, y) => x.start - y.start);
}

const signed = (rows: Interval[]) => speakerSwitches(rows).flatMap((x) => (x.gap === undefined ? [] : [x.gap]));
const onset = (rows: Interval[], grid: number) =>
  speakerSwitches(
    rows.map((x) => ({
      speaker: x.speaker,
      room: x.room,
      start: Math.floor(x.start / grid) * grid,
    })),
  ).map((x) => x.onset);

function compare(s: Session) {
  const rows = sorted(s),
    first = rows[0];
  assert(first);
  const others = development.filter((r) => r.source === s.source && r.id !== s.id);
  const reference = others.flatMap((r) => signed(sorted(r)));
  assert(reference.length);
  const variants = {
    original: rows,
    pause750ms: delay(rows, 750),
    pause2s: delay(rows, 2000),
    pause15s: delay(rows, 15000),
    stalls: delay(rows, 180000, 5),
    compressed: rows.map((r) => ({ ...r, start: first.start + (r.start - first.start) / 4, end: first.start + (r.end - first.start) / 4 })),
  };
  const pairs = Object.entries(variants);
  const distances = (limit: number) =>
    Object.fromEntries(
      pairs.map(([key, list]) => {
        const sample = signed(list.filter((x) => x.start < first.start + limit));
        return [key, { n: sample.length, distance: timingDistance(reference, sample) }];
      }),
    );
  const full = distances(Infinity),
    short = distances(720000);
  const switches = signed(rows);
  assert(switches.length);
  const original = full.original?.distance;
  assert(original !== null && original !== undefined);
  assert(pairs.every(([key]) => full[key]?.n === switches.length));
  // Use the exact observation grid for discrete starts, never mistake a tie for an overlap.
  const discrete = [1000, 5000].map((grid) => {
    const ref = others.flatMap((r) => onset(sorted(r), grid));
    const starts = onset(rows, grid);
    const byLength = (list: Interval[]) => switchLoad(speakerSwitches(list.map(r => ({
      room: r.room, speaker: r.speaker, start: Math.floor(r.start / grid) * grid / 1000,
      ...(r.words !== undefined && { words: r.words }),
    }))));
    // For a paired short trial, transform exactly the same original events, including long gaps.
    const paired = (n: number) => Object.fromEntries(pairs.map(([name, list]) => {
      const sample = onset(list.slice(0, n), grid);
      return [name, { n: sample.length, distance: timingDistance(ref, sample) }];
    }));
    const shortCount = rows.filter(row => row.start < first.start + 720000).length;
    return {
      grid,
      ...summarizeTiming(starts),
      distance: timingDistance(ref, starts),
      ...(s.source === "CHiME-6" && { byLength: byLength(rows), compressedByLength: byLength(variants.compressed),
        startTimeControl: startTimeControl(rows, grid) }),
      matchedFull: paired(rows.length),
      matchedFirst12: paired(shortCount),
      slowed: timingDistance(ref, onset(variants.pause15s, grid)),
      stalled: timingDistance(ref, onset(variants.stalls, grid)),
    };
  });
  return {
    source: s.source,
    id: s.id,
    excluded: s.excluded,
    intervals: rows.length,
    spanSec: (rows.reduce((max, x) => Math.max(max, x.end), 0) - first.start) / 1000,
    sha256: createHash("sha256").update(JSON.stringify(rows.map(({ speaker, room, start, end }) => ({ speaker, room, start, end })))).digest("hex"),
    ...(s.source === "CHiME-6" && {
      articulation: summarizeTiming(rows.flatMap(r => r.words && r.words >= 8 ? [1000 * r.words / (r.end - r.start)] : [])),
      wordCountsSha256: createHash("sha256").update(JSON.stringify(rows.map(r => r.words))).digest("hex"),
    }),
    referenceCount: others.length,
    signedMs: summarizeTiming(switches),
    full,
    short,
    discrete,
  };
}

function summarize(input: Session[]) {
  const results = input.map(compare);
  const count = (window: "full" | "short") =>
    Object.fromEntries(
      Object.keys(results[0]?.full ?? {})
        .filter((k) => k !== "original")
        .map((k) => {
          const wins: string[] = [],
            misses: string[] = [],
            unavailable: string[] = [];
          for (const r of results) {
            const a = r[window].original?.distance,
              b = r[window][k]?.distance;
            if (a == null || b == null) unavailable.push(r.id);
            else if (a < b) wins.push(r.id);
            else misses.push(r.id);
          }
          return [k, { closer: wins.length, misses, unavailable }];
        }),
    );
  return { recordings: results.length, full: count("full"), first12Minutes: count("short"), results };
}

// Release only aggregate onset counts at the observation grids, separately by corpus.
function references() {
  return [...new Set(development.map((r) => r.source))].flatMap((source) =>
    [1, 5].map((stepSec) => {
      const recordings = development.filter((s) => s.source === source);
      const counts = new Map<number, number>();
      for (const s of recordings) {
        for (const ms of onset(sorted(s), stepSec * 1000)) counts.set(ms / 1000, (counts.get(ms / 1000) ?? 0) + 1);
      }
      return { source, stepSec, recordings: recordings.length, counts: Object.fromEntries(counts) };
    }),
  );
}

const report = {
  references: references(),
  method: "adjacent same-channel different speakers, KS distance to other development recordings in same corpus",
  development: summarize(development),
  ...(values.reserved && { reserved: summarize(holdout) }),
  ...(!values["skip-activity"] && { activity: activityChecks() }),
};
process.stdout.write(JSON.stringify(report, null, 2) + "\n");
