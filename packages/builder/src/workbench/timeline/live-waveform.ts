// Computes normalized activity waveform bars for the V33 collapsible playback strip.
import type { TimelineSnapshot } from "./timeline-history.ts";

export interface WaveformData {
  /** Normalized bar heights in [0.2, 1.0]. */
  bars: number[];
  /** Playhead progress fraction along the 24h day in [0.06, 0.96]. */
  progress: number;
}

const DEFAULT_PATTERN = [0.24, 0.3, 0.42, 0.34, 0.56, 0.48, 0.62, 0.4, 0.32, 0.46, 0.58, 0.36, 0.28, 0.44, 0.52, 0.3];

/** Builds compact waveform bars from recorded timeline buckets, with a calm baseline before samples arrive. */
export function buildWaveformData(snapshot: TimelineSnapshot | undefined, count: number): WaveformData {
  const safeCount = Math.max(6, Math.min(48, Math.floor(count)));
  const currentMinute = snapshot?.currentMinute ?? 0;
  const normalizedMin = ((currentMinute % 1440) + 1440) % 1440;
  const progress = Math.max(0.08, Math.min(0.94, normalizedMin / 1440));
  const buckets = snapshot?.buckets ?? [];

  if (buckets.length === 0) {
    const bars = Array.from({ length: safeCount }, (_, i) => DEFAULT_PATTERN[i % DEFAULT_PATTERN.length] ?? 0.3);
    return { bars, progress };
  }

  const raw = Array.from({ length: safeCount }, () => 0);
  const start = snapshot?.startMinute ?? 0;
  const end = Math.max(start + 60, snapshot?.horizonMinute ?? start + 60);
  const span = Math.max(1, end - start);

  for (const bucket of buckets) {
    const t = Math.max(0, Math.min(0.999, (bucket.minute - start) / span));
    const idx = Math.floor(t * safeCount);
    const activity = bucket.people.total + bucket.vehicles.total * 0.7;
    raw[idx] = Math.max(raw[idx] ?? 0, activity);
  }
  for (const mark of snapshot?.events ?? []) {
    const t = Math.max(0, Math.min(0.999, (mark.minute - start) / span));
    const idx = Math.floor(t * safeCount);
    raw[idx] = (raw[idx] ?? 0) + 3;
  }

  const peak = Math.max(1, ...raw);
  const bars = raw.map((val, i) => {
    if (val <= 0) return 0.2 + ((DEFAULT_PATTERN[i % DEFAULT_PATTERN.length] ?? 0.25) - 0.2) * 0.35;
    return Number((0.24 + (val / peak) * 0.76).toFixed(3));
  });

  return { bars, progress };
}
