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

// Quiet M-series baseline for this same seven-run median. Measured when the driver was added:
// about 22 ms idle, about 90 ms at a 4x CPU throttle. This host was not idle while the stall
// limit was revised (load averages 17.7, 30.2, 38.2; nine Node medians from 52.7 ms to 63.2 ms),
// so those samples are not the quiet constant.
export const QUIET_REFERENCE_MS = 22;

// A long task is anything over 50 ms of wall time. On a quiet machine the limit stays 50 ms.
// When the measured reference is slower than that baseline, the limit scales with the slowdown.
export function mainThreadStalls(tasks: readonly (readonly [number, number])[], referenceMs: number): [number, number][] {
  const limit = 50 * Math.max(1, referenceMs / QUIET_REFERENCE_MS);
  return tasks.filter((task) => task[1] > limit).map((task) => [task[0], task[1]]);
}

/** Waits until the page has its whole session (the dock no longer busy compiling it, or taking it over from one played
 *  without its crowd), so a second visit opens the session the page kept. */
export const sessionKept = (page: { locator(selector: string): { waitFor(options: { state: "attached"; timeout: number }): Promise<void> } }): Promise<void> =>
  page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 45000 });
