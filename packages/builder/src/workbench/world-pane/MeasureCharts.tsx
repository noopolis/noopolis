// The Measure panel's charts: a small preview for tiles and cards and the large one for settings, drawn from real readings only.
import * as React from "react";
import type { InstrumentOptions } from "./instrument-vitals.ts";
import { sampledWindow, seriesOf, sparkPoints, type Reading, type PlaceReadings, type InstrumentKind, type Sampling } from "./instrument-readings.ts";

const runs = (points: readonly { x: number; y: number; joined: boolean }[]): { x: number; y: number }[][] => {
  const out: { x: number; y: number }[][] = [];
  for (const p of points) {
    if (p.joined && out.length) out[out.length - 1]!.push(p);
    else out.push([p]);
  }
  return out;
};

/** A running total as chart points: x over the span of its ticks, y from zero to the total, so the line never looks flat when it is not. */
function totalPoints(series: readonly Reading[], width: number, height: number, pad: number): { x: number; y: number; joined: boolean }[] {
  const first = series[0]?.tick ?? 0;
  const span = Math.max(1, (series.at(-1)?.tick ?? 0) - first);
  const top = Math.max(1, ...series.map((r) => r.value));
  return series.map((r, i) => ({ x: pad + ((r.tick - first) / span) * (width - pad * 2), y: height - pad - (r.value / top) * (height - pad * 2), joined: i > 0 }));
}

export interface ChartProps {
  series: PlaceReadings | undefined;
  kind: InstrumentKind | null;
  sampling: Sampling;
  label: string;
  /** The large chart of the settings view: guides, a drawn end point. */
  large?: boolean;
  tint?: InstrumentKind;
  options?: InstrumentOptions;
  /** Spending only: the running total at each payment, drawn from zero over the payments' own span. */
  payments?: readonly Reading[];
}

/** A line over the last 60 ticks, filled below, broken where ticks were not measured. No readings, no line. */
export function Chart({ series, kind, sampling, label, large, tint, options, payments }: ChartProps): React.JSX.Element {
  const [w, h] = large ? [340, 110] : [120, 36];
  const list = series && kind ? sampledWindow(seriesOf(series, kind, options), sampling) : [];
  const pad = large ? 8 : 2;
  const points = payments ? totalPoints(payments, w, h, pad) : sparkPoints(list, sampling, w, h, pad);
  const end = points[points.length - 1];
  return (
    <svg className={"v33-spark" + (large ? " is-large" : "")} data-tint={tint ?? kind ?? undefined} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} preserveAspectRatio="none">
      {large ? <><line className="v33-spark-guide" x1="0" x2={w} y1={h * 0.25} y2={h * 0.25} /><line className="v33-spark-guide" x1="0" x2={w} y1={h * 0.75} y2={h * 0.75} /></> : null}
      {runs(points).map((run, i) => (
        <React.Fragment key={i}>
          {run.length > 1 ? <path className="v33-spark-area" d={`M${run[0]!.x} ${h} ` + run.map((p) => `L${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") + ` L${run.at(-1)!.x} ${h} Z`} /> : null}
          <path className="v33-spark-line" d={run.map((p, j) => `${j ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ")} />
        </React.Fragment>
      ))}
      {large && end ? <circle className="v33-spark-end" cx={end.x} cy={end.y} r="4" /> : null}
    </svg>
  );
}
