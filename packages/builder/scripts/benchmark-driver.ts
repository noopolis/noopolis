// Mixed suites always test the result. Only explicit benchmark runs read the clock.
export const benchmarksEnabled = (): boolean => process.env.NOOPOLIS_BENCHMARKS === "1";

export function benchmarkTimer(now: () => number = () => performance.now()): (() => number) | undefined {
  if (!benchmarksEnabled()) return;
  const start = now();
  return () => now() - start;
}
