// The jump rail's segments: recorded spans by fidelity, the jump preview and the day still ahead.
import { DAY_MINUTES, formatTimeAt, type FidelitySpan } from "./timeline-history.ts";

export interface RailSegment {
  key: string;
  leftPct: number;
  widthPct: number;
  kind: "summary" | "coarse" | "full" | "jump-preview" | "future";
  label: string;
}

export function buildRailSegments(
  spans: readonly FidelitySpan[],
  startMinute: number,
  horizonMinute: number,
  jumpTargetMinute: number | null,
  jumpEstimateSec: number | null,
  seeking: boolean,
): RailSegment[] {
  const segs: RailSegment[] = [];
  const sorted = [...spans].sort((a, b) => a.fromMinute - b.fromMinute);
  if (sorted.length > 0 && sorted[0]!.fromMinute > 2) {
    const end = sorted[0]!.fromMinute;
    segs.push({
      key: "pre",
      leftPct: 0,
      widthPct: (end / DAY_MINUTES) * 100,
      kind: "future",
      label: end >= 180 ? `00:00-${formatTimeAt(end)}` : "",
    });
  } else if (sorted.length === 0 && startMinute > 2) {
    segs.push({
      key: "pre-empty",
      leftPct: 0,
      widthPct: (startMinute / DAY_MINUTES) * 100,
      kind: "future",
      label: "",
    });
  }

  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i]!;
    const wMin = Math.max(4, s.toMinute - s.fromMinute);
    const widthPct = (wMin / DAY_MINUTES) * 100;
    const label = widthPct >= 14
      ? `${formatTimeAt(s.fromMinute)}-${formatTimeAt(s.toMinute)} ${s.level === "coarse" ? "Coarse" : s.level === "summary" ? "Summary" : "Full"}`
      : widthPct >= 5
        ? (s.level === "coarse" ? "Coarse" : s.level === "summary" ? "Sum" : "Full")
        : "";
    segs.push({
      key: `span-${i}-${s.level}`,
      leftPct: (s.fromMinute / DAY_MINUTES) * 100,
      widthPct,
      kind: s.level,
      label,
    });
  }

  const endOfRecorded = Math.max(horizonMinute, sorted.at(-1)?.toMinute ?? startMinute);
  if (jumpTargetMinute !== null && jumpTargetMinute > endOfRecorded + 4) {
    const wPct = ((jumpTargetMinute - endOfRecorded) / DAY_MINUTES) * 100;
    const est = jumpEstimateSec !== null ? ` (~${jumpEstimateSec.toFixed(1)}s)` : "";
    segs.push({
      key: "jump-preview",
      leftPct: (endOfRecorded / DAY_MINUTES) * 100,
      widthPct: wPct,
      kind: "jump-preview",
      label: wPct >= 9 ? `${seeking ? "Jumping" : "Jump"}${est}` : "",
    });
    if (jumpTargetMinute < DAY_MINUTES - 4) {
      const remPct = ((DAY_MINUTES - jumpTargetMinute) / DAY_MINUTES) * 100;
      segs.push({
        key: "future-tail",
        leftPct: (jumpTargetMinute / DAY_MINUTES) * 100,
        widthPct: remPct,
        kind: "future",
        label: remPct >= 14 ? `${formatTimeAt(jumpTargetMinute)}-24:00 Ahead` : "",
      });
    }
  } else if (endOfRecorded < DAY_MINUTES - 4) {
    const remPct = ((DAY_MINUTES - endOfRecorded) / DAY_MINUTES) * 100;
    segs.push({
      key: "future",
      leftPct: (endOfRecorded / DAY_MINUTES) * 100,
      widthPct: remPct,
      kind: "future",
      label: remPct >= 14 ? `${formatTimeAt(endOfRecorded)}-24:00 Ahead` : "",
    });
  }
  return segs;
}
