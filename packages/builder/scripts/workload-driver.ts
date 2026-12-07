// A fixed reference workload timed in the page, so a test's time budget means the same on a fast Mac, a throttled CPU
// and a slow CI runner: building, serialising, parsing, sorting and indexing records, the kind of work a session
// compile does (about 22 ms on an M-series Mac, 90 ms at a 4x throttle). The median of seven runs, in milliseconds;
// it runs in the page (`page.evaluate(referenceWorkload)`), so it is self-contained.
export function referenceWorkload(): number {
  const times: number[] = [];
  for (let run = 0; run < 7; run++) {
    const start = performance.now();
    const records = Array.from({ length: 60_000 }, (_, i) => ({ id: "r" + i, value: (i * 7919) % 10_007, tags: [i % 3, i % 5, i % 7] }));
    const copy: typeof records = JSON.parse(JSON.stringify(records));
    copy.sort((a, b) => a.value - b.value || a.id.localeCompare(b.id));
    if (new Map(copy.map((record) => [record.id, record])).size !== records.length) throw Error("The reference workload lost records.");
    times.push(performance.now() - start);
  }
  return times.sort((a, b) => a - b)[3] ?? 0;
}

// How long a test may wait for a mark that must arrive within `runs` of the reference workload.
export const budgetTimeout = (runs: number, referenceMs: number): number => Math.max(1, Math.ceil(runs * referenceMs));

// The browser reports every task over 50ms, including a short slice the OS paused while other
// Chromes ran. Measured beside a 30.5ms reference, that pause showed up as one 62ms task.
// A freeze is a task longer than two reference runs plus the browser's own 50ms.
export function mainThreadStalls(tasks: readonly (readonly [number, number])[], referenceMs: number): [number, number][] {
  const limit = referenceMs * 2 + 50;
  return tasks.filter((task) => task[1] > limit).map((task) => [task[0], task[1]]);
}
