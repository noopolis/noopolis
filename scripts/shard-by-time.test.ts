import assert from "node:assert/strict";
import { test } from "vitest";
import { dealByTime } from "./shard-by-time.ts";
import { timesOf } from "./shard-times.ts";

const names = Array.from({ length: 200 }, (_, i) => `packages/builder/src/file-${i}.test.ts`);
const times = Object.fromEntries(names.slice(0, 80).map((name, i) => [name, 10 + (i * 37) % 400]));

test("every file is in exactly one part, whatever order the files come in", () => {
  const parts = dealByTime(names, times, 16);
  assert.deepEqual(parts.flat().sort(), [...names].sort());
  assert.deepEqual(dealByTime([...names].reverse(), times, 16), parts);
});

test("the parts take about as long as each other, and no file is lost when there are more parts than files", () => {
  const total = dealByTime(names, times, 16).map((part) => part.reduce((sum, name) => sum + 1.5 + (times[name] ?? 1), 0));
  assert.ok(Math.max(...total) < Math.min(...total) * 1.05, total.join(" "));
  assert.deepEqual(dealByTime(["b", "a"], { a: 30 }, 4), [["a"], ["b"], [], []]);
});

test("the times are read from the reports of a run, by file, without the short ones", () => {
  const report = (name: string, ...durations: (number | null)[]) => ({ testResults: [{ name, assertionResults: durations.map((duration) => ({ duration })) }] });
  assert.deepEqual(timesOf([report("/home/runner/work/noopolis/noopolis/packages/builder/src/a.test.ts", 9000, 3400, null),
    report("/home/runner/work/noopolis/noopolis/packages/model/src/b.test.ts", 900), report("/x/noopolis/scripts/c.test.ts", 60_000)]),
  { "packages/builder/src/a.test.ts": 12, "scripts/c.test.ts": 60 });
});
