// In-memory control for the duration and intersection of meal labels. No person,
// address, transcript, sensor value or individual day is emitted. See docs/interaction-calibration.md.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { unzipSync } from "fflate";
import { householdPairs } from "../../src/measure/household-presence.ts";
import { checkPeriods, followPeriods } from "./work-periods.ts";
import { checkRoutines } from "./routines.ts";
import { sharedMeals } from "../../src/measure/shared-meals.ts";
import type { BodySpan } from "../../src/measure/behavior-types.ts";
import { buildBehaviorTrace } from "../../src/measure/behavior-trace.ts";
import { load } from "./sources.ts";

const version = "d54bcc8c065ca12222d53e3805751cdd15de8409";
const archive = load(`https://codeload.github.com/funzi-son/mdm/zip/${version}`, 6_000_000);
const sha256 = createHash("sha256").update(archive).digest("hex");
assert.equal(sha256, "2c6a76463ea6d35bc9d39b1fa174939134469c380773cf7d701fd5f073c19bea");
const day = 86400;
const names = [4, 6, 8] as const;
function labels(contents: Uint8Array) {
  const first = new Uint8Array(day), second = new Uint8Array(day);
  let i = 0;
  for (const [line] of Buffer.from(contents).toString("utf8").matchAll(/[^\r\n]+/g)) {
    const parts = line.trim().split(/\s+/u);
    const a = Number(parts[20]), b = Number(parts[21]);
    assert(parts.length === 22 && [a, b].every(v => Number.isInteger(v) && v >= 1 && v <= 27));
    first[i] = a;
    second[i++] = b;
  }
  assert.equal(i, day);
  return [first, second] as const;
}

const meal = (v: number) => v === 4 || v === 6 || v === 8;
function durations(values: Uint8Array, target: number) {
  const closed: number[] = [];
  let boundary = 0, start = -1;
  for (let i = 0; i <= day; i++) {
    if (values[i] === target) { if (start === -1) start = i; continue; }
    if (start !== -1) {
      if (start === 0 || i === day) boundary++;
      else closed.push(i - start);
      start = -1;
    }
  }
  return { closed, boundary };
}

function summarize(durations: number[]) {
  const sorted = durations.toSorted((a, b) => a - b);
  const at = (q: number) => sorted[Math.ceil(sorted.length * q) - 1] ?? null;
  return { n: sorted.length, seconds: { p25: at(0.25), p50: at(0.5), p75: at(0.75), p90: at(0.9) },
    atMost180: sorted.filter(n => n <= 180).length, exactly180: sorted.filter(n => n === 180).length };
}

// No room annotations. Assign artificial common or distinct rooms for controlled tests only.
function spans(values: Uint8Array, agent: string, step: number, room: string) {
  const result: BodySpan[] = [];
  for (let i = 0; i < day; i += step) {
    const tag = values[i];
    if (!tag || !meal(tag)) continue;
    const tick = i / step, prev = result.at(-1), activity = "eat " + tag;
    if (prev?.activity === activity && prev.end === tick) prev.end++;
    else result.push({ agent, activity, taskId: "", place: "test", room, sleeping: false, begin: tick, end: tick + 1 });
  }
  return result;
}

// A separate control supplies observed non-eating boundaries. Recover the
// original onset differences directly from the two label channels.
function mealGaps(a: Uint8Array, b: Uint8Array, step: number) {
  const complete = (data: Uint8Array, agent: string) => {
    const meals = spans(data, agent, step, "test"), result: BodySpan[] = [];
    let after = 0;
    for (const m of meals) {
      if (m.begin > after) result.push({ ...m, begin: after, end: m.begin, activity: "other" });
      result.push(m);
      after = m.end;
    }
    return result;
  };
  const trace = buildBehaviorTrace({ worldEvents: [], simSecondsPerTick: step, durationSec: day,
    body: { frames: day / step, spans: [...complete(a, "p"), ...complete(b, "q")] } });
  const rows = sharedMeals(trace).starts;
  const gaps = [];
  let first = -1, second = -1;
  for (let i = 0; i < day; i += step) {
    const bothBefore = first >= 0 && second >= 0;
    first = meal(a[i] ?? 0) ? first < 0 ? i : first : -1;
    second = meal(b[i] ?? 0) ? second < 0 ? i : second : -1;
    if (!bothBefore && first >= 0 && second >= 0) gaps.push(first && second ? Math.abs(first - second) : null);
  }
  assert.deepEqual(rows.map(r => r.gapSec), gaps);
  return gaps;
}

function check(a: Uint8Array, b: Uint8Array, step: number) {
  let overlap = 0, union = 0, same = 0, omit = -1, lost = 0, run = 0, longest = 0;
  for (let i = 0; i < day; i += step) {
    const first = meal(a[i] ?? 0), second = meal(b[i] ?? 0);
    if (first || second) union += step;
    if (first && second) {
      if (omit === -1) omit = i;
      if (i < omit + 60) lost += step;
      run += step;
      longest = Math.max(longest, run);
      overlap += step;
      if (a[i] === b[i]) same += step;
    } else run = 0;
  }
  const first = spans(a, "p", step, "test");
  const read = (other: BodySpan[], expected: number, distinct = false) => {
    const trace = buildBehaviorTrace({
      worldEvents: [], simSecondsPerTick: step, durationSec: day, body: { frames: day / step, spans: [...first, ...other] },
    });
    const pair = householdPairs({ ...trace, households: [{ home: "test", members: ["p", "q"], children: [] }] })[0];
    assert(pair);
    // Only the meal labels are supplied. Everything else must remain missing.
    assert.equal(pair.seconds.missing, day - expected);
    assert.equal(pair.seconds.differentRooms, distinct ? expected : 0);
    assert.equal(pair.seconds.sameRoom, distinct ? 0 : expected);
    assert.equal(pair.sameRoom.bothActive, pair.seconds.sameRoom);
    if (expected === overlap) assert.equal(pair.longestTogether?.seconds ?? 0, distinct ? 0 : longest);
    return sharedMeals(trace);
  };
  const together = read(spans(b, "q", step, "test"), overlap);
  assert.equal(together.sharedSec, overlap);
  assert.equal(together.pairs[0]?.seconds ?? 0, overlap);
  assert.equal(together.intervals.reduce((s, r) => s + r.seconds, 0), union);
  assert.equal(read(spans(b, "q", step, "other"), overlap, true).sharedSec, 0);
  if (omit !== -1) {
    const clipped = b.slice();
    clipped.fill(0, omit, omit + 60);
    assert.equal(read(spans(clipped, "q", step, "test"), overlap - lost).sharedSec, overlap - lost);
  }
  return { overlap, union, same, lost, longest };
}

function report(house: string) {
  const dir = `mdm-${version}/examples/aras/House_${house}/`;
  const readme = dir + "README";
  const dictionary = unzipSync(archive, { filter: f => f.name === readme })[readme];
  assert(dictionary);
  const codebook = Buffer.from(dictionary).toString("utf8");
  assert(/^14\s+Having Shower\s*$/mu.test(codebook) && /^21\s+Brushing Teeth\s*$/mu.test(codebook));
  assert(/^12\s+Watching TV\s*$/mu.test(codebook) && /^18\s+Reading Book\s*$/mu.test(codebook));
  const files = unzipSync(archive, { filter: f => f.name.startsWith(dir) && /^DAY_\d+\.txt$/u.test(f.name.slice(dir.length))
    && f.originalSize < 5_000_000 });
  assert.equal(Object.keys(files).length, 30);
  const days = Array.from({ length: 30 }, (_, i) => {
    const data = files[dir + "DAY_" + (i + 1) + ".txt"];
    assert(data);
    return labels(data);
  });
  const periods = ([["read", 18], ["watch", 12]] as const).map(([action, code]) => {
    const windows = days.flatMap(pair => pair.map(person => durations(person, code)));
    const closed = windows.flatMap(r => r.closed);
    return { action, ...summarize(closed), boundary: windows.reduce((n, r) => n + r.boundary, 0),
      check: checkPeriods(closed, action), windows: followPeriods(days.flat(), code) };
  });
  const types = names.map(id => {
    const outcomes = days.flatMap(pair => pair.map(person => durations(person, id)));
    return { id, touchesBoundary: outcomes.reduce((s, r) => s + r.boundary, 0), ...summarize(outcomes.flatMap(r => r.closed)) };
  });
  const tests = [1, 5].map(step => {
    const observations = days.map(([a, b]) => check(a, b, step));
    const gaps = days.flatMap(([a, b]) => mealGaps(a, b, step));
    const known = gaps.filter(x => x !== null);
    const startGaps = { known: known.length, missing: gaps.length - known.length, simultaneous: known.filter(x => x === 0).length,
      within3: known.filter(x => x <= 3).length, within15: known.filter(x => x <= 15).length, over60: known.filter(x => x > 60).length };
    return { step, startGaps, days: observations.length, daysWithOverlap: observations.filter(d => d.overlap > 0).length,
      observedUnionSec: observations.reduce((s, d) => s + d.union, 0), simultaneousSec: observations.reduce((s, d) => s + d.overlap, 0),
      longestContinuousSec: Math.max(...observations.map(r => r.longest)),
      sameMealCodeSec: observations.reduce((s, d) => s + d.same, 0), maskedSec: observations.reduce((s, d) => s + d.lost, 0) };
  });
  return { split: house === "A" ? "development" : "check", types, tests, periods, routines: checkRoutines(days.flat()) };
}

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const reports = [report("A")];
if (values.reserved) reports.push(report("B"));
process.stdout.write(JSON.stringify({ source: "ARAS", version, sha256, reports }, null, 2) + "\n");
