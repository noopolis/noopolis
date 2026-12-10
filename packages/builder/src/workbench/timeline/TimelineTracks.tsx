// Aligned scrubber-first Jump rail + 4 SVG trend tracks (Events, Weather, People, Vehicles) for Timeline Variant 1C.
import * as React from "react";
import {
  DAY_MINUTES,
  formatTimeAt,
  type FidelitySpan,
  type TimelineBucket,
  type TimelineSnapshot,
} from "./timeline-history.ts";

export interface TimelineTracksProps {
  snapshot: TimelineSnapshot;
  displayMinute: number;
  jumpTargetMinute: number | null;
  jumpEstimateSec: number | null;
  seeking: boolean;
  onScrub(minute: number, setTarget: boolean): void;
  /** Where a drag or click on the timeline let go. */
  onDrop?(minute: number): void;
}

const SVG_W = 1000;
const xOf = (minute: number): number => Math.max(0, Math.min(SVG_W, (minute / DAY_MINUTES) * SVG_W));
const pctOf = (minute: number): string => `${Math.max(0, Math.min(100, (minute / DAY_MINUTES) * 100)).toFixed(2)}%`;

const TICKS = ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00", "24:00"] as const;

interface RailSegment {
  key: string;
  leftPct: number;
  widthPct: number;
  kind: "summary" | "coarse" | "full" | "jump-preview" | "future";
  label: string;
}

function buildRailSegments(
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

function weatherBandClass(b: TimelineBucket): string {
  const w = b.weather;
  if (!w) return "tl-w-night";
  if (w.rain >= 0.25) return "tl-w-rain";
  if (w.phase === "night") return "tl-w-night";
  if (w.phase === "dawn") return "tl-w-dawn";
  if (w.phase === "dusk") return "tl-w-dusk";
  return "tl-w-clear";
}

function polylinePoints(pairs: readonly [number, number][]): string {
  if (pairs.length === 0) return "";
  if (pairs.length === 1) {
    const [x, y] = pairs[0]!;
    return `${Math.max(0, x - 3).toFixed(1)},${y.toFixed(1)} ${Math.min(SVG_W, x + 3).toFixed(1)},${y.toFixed(1)}`;
  }
  return pairs.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
}

function areaPolygon(pairs: readonly [number, number][], baseY: number): string {
  if (pairs.length === 0) return "";
  const firstX = pairs[0]![0];
  const lastX = pairs.at(-1)![0];
  return `${firstX.toFixed(1)},${baseY} ${polylinePoints(pairs)} ${lastX.toFixed(1)},${baseY}`;
}

export function TimelineTracks({
  snapshot,
  displayMinute,
  jumpTargetMinute,
  jumpEstimateSec,
  seeking,
  onScrub,
  onDrop,
}: TimelineTracksProps): React.JSX.Element {
  const areaRef = React.useRef<HTMLDivElement>(null);
  const railRef = React.useRef<HTMLDivElement>(null);
  const dragging = React.useRef<{ active: boolean; isRail: boolean }>({ active: false, isRail: false });

  const minuteFromClientX = (clientX: number, refEl: HTMLElement | null): number | null => {
    if (!refEl) return null;
    const rect = refEl.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(ratio * (DAY_MINUTES - 1));
  };

  React.useEffect(() => {
    const onMove = (event: PointerEvent): void => {
      if (!dragging.current.active) return;
      const m = minuteFromClientX(event.clientX, dragging.current.isRail ? railRef.current : areaRef.current);
      if (m !== null) onScrub(m, dragging.current.isRail || m > snapshot.horizonMinute);
    };
    const onUp = (event: PointerEvent): void => {
      if (!dragging.current.active) return;
      dragging.current.active = false;
      const m = minuteFromClientX(event.clientX, dragging.current.isRail ? railRef.current : areaRef.current);
      if (m !== null) onDrop?.(m);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [onScrub, onDrop, snapshot.horizonMinute]);

  const startScrub = (event: React.PointerEvent, isRail: boolean): void => {
    const refEl = isRail ? railRef.current : areaRef.current;
    if (!refEl) return;
    const rect = refEl.getBoundingClientRect();
    if (event.clientX < rect.left) return;
    dragging.current = { active: true, isRail };
    const m = minuteFromClientX(event.clientX, refEl);
    if (m !== null) onScrub(m, isRail || m > snapshot.horizonMinute);
  };

  const buckets = snapshot.buckets;
  const horizonX = xOf(snapshot.horizonMinute);
  const railSegments = buildRailSegments(
    snapshot.spans,
    snapshot.startMinute,
    snapshot.horizonMinute,
    jumpTargetMinute,
    jumpEstimateSec,
    seeking,
  );

  // People stacked series when profile split is reported, otherwise total moving only.
  const maxPeople = Math.max(10, ...buckets.map((b) => b.people.total));
  const yPeople = (val: number): number => 42 - (val / maxPeople) * 38;
  const totalPeoplePts: [number, number][] = buckets.map((b) => [xOf(b.minute), yPeople(b.people.total)]);
  const walkPts: [number, number][] = buckets.map((b) => [xOf(b.minute), yPeople(b.people.walk)]);
  const bikePts: [number, number][] = buckets.map((b) => [xOf(b.minute), yPeople(b.people.walk + b.people.bike)]);
  const transitPts: [number, number][] = buckets.map((b) => [xOf(b.minute), yPeople(b.people.walk + b.people.bike + b.people.transit)]);
  const carPts: [number, number][] = buckets.map((b) => [xOf(b.minute), yPeople(b.people.total)]);

  // Vehicles: transit bars aggregated into distinct 20-minute visual bins + car polyline only when cars exist.
  const VEH_BIN_MINUTES = 20;
  const vehBins = new Map<number, { sum: number; count: number }>();
  for (const b of buckets) {
    const bin = Math.floor(b.minute / VEH_BIN_MINUTES);
    const cur = vehBins.get(bin);
    if (cur) { cur.sum += b.vehicles.transit; cur.count += 1; }
    else vehBins.set(bin, { sum: b.vehicles.transit, count: 1 });
  }
  const transitBars = [...vehBins.entries()]
    .sort(([a], [b]) => a - b)
    .map(([bin, acc]) => ({ bin, minute: bin * VEH_BIN_MINUTES, transit: acc.sum / acc.count }));
  const maxTransitVeh = Math.max(4, ...transitBars.map((b) => b.transit));
  const hasCars = buckets.some((b) => b.vehicles.cars > 0);
  const maxCarVeh = Math.max(6, ...buckets.map((b) => b.vehicles.cars));
  const carLinePts: [number, number][] = hasCars
    ? buckets.map((b) => [xOf(b.minute), 32 - (b.vehicles.cars / maxCarVeh) * 26])
    : [];

  // Weather: sky bands + rain bars + temperature polyline only when the engine reports temperature.
  const weatherBuckets = buckets.filter((b) => b.weather !== undefined);
  const tempPts: [number, number][] = weatherBuckets
    .filter((b) => b.weather?.tempC !== undefined)
    .map((b) => {
      const temp = b.weather!.tempC!;
      const y = Math.max(5, Math.min(31, 30 - ((temp - 2) / 24) * 22));
      return [xOf(b.minute), y];
    });

  return (
    <div className="tl-tracks-col" onPointerDown={(event) => startScrub(event, false)}>
      <div className="tl-playhead-area" ref={areaRef} aria-hidden="true">
        <div className={"tl-playhead" + (seeking ? " is-coarse" : "")} style={{ left: pctOf(displayMinute) }}>
          <span className="tl-scrub-pill">{formatTimeAt(displayMinute)}</span>
        </div>
      </div>

      <div className="tl-hero-rail-row">
        <span className="tl-row-label"><span className="tl-dot tl-dot-amber" />Jump rail</span>
        <div
          className="tl-hero-rail-wrap"
          ref={railRef}
          role="slider"
          tabIndex={0}
          aria-label="Timeline scrubber"
          aria-valuemin={0}
          aria-valuemax={DAY_MINUTES - 1}
          aria-valuenow={Math.round(displayMinute)}
          aria-valuetext={formatTimeAt(displayMinute)}
          onPointerDown={(event) => {
            event.stopPropagation();
            startScrub(event, true);
          }}
          onKeyDown={(event) => {
            const step = event.shiftKey ? 60 : 15;
            if (event.key === "ArrowRight") { event.preventDefault(); onScrub(Math.min(DAY_MINUTES - 1, displayMinute + step), true); }
            else if (event.key === "ArrowLeft") { event.preventDefault(); onScrub(Math.max(0, displayMinute - step), true); }
          }}
        >
          <div className="tl-hero-rail">
            {railSegments.map((seg) => (
              <div
                key={seg.key}
                className={`tl-hr-seg tl-hr-${seg.kind}`}
                style={{ left: `${seg.leftPct.toFixed(2)}%`, width: `${seg.widthPct.toFixed(2)}%` }}
              >
                {seg.label}
              </div>
            ))}
          </div>
          {jumpTargetMinute !== null && (
            <div className="tl-target-pin" style={{ left: pctOf(jumpTargetMinute) }}>
              <span className="tl-target-pill">Target {formatTimeAt(jumpTargetMinute)}</span>
            </div>
          )}
        </div>
      </div>

      <div className="tl-track-row">
        <span className="tl-row-label"><span className="tl-dot tl-dot-coral" />Events</span>
        <svg className="tl-svg" viewBox="0 0 1000 30" height="30" preserveAspectRatio="none" aria-label="Events over the day">
          <line x1="0" y1="15" x2="1000" y2="15" className="tl-axis-line" />
          {snapshot.events.map((ev) => {
            const cx = xOf(ev.minute);
            const cy = ev.kind === "world" ? 8 : 22;
            const future = ev.minute > snapshot.horizonMinute;
            return (
              <g key={ev.id} className={ev.kind === "world" ? "tl-ev-world" : "tl-ev-agent"}>
                <line x1={cx} y1="15" x2={cx} y2={cy} className="tl-ev-stem" opacity={future ? 0.35 : 0.85} />
                <circle cx={cx} cy={cy} r="3.4" className={future ? "tl-ev-dot-future" : "tl-ev-dot"} />
              </g>
            );
          })}
          {horizonX < SVG_W && <rect x={horizonX} y="0" width={SVG_W - horizonX} height="30" className="tl-future-veil" />}
        </svg>
      </div>

      <div className="tl-track-row">
        <span className="tl-row-label"><span className="tl-dot tl-dot-blue" />Weather</span>
        {snapshot.hasWeather ? (
          <svg className="tl-svg" viewBox="0 0 1000 36" height="36" preserveAspectRatio="none" aria-label="Weather over the day">
            {weatherBuckets.map((b, i) => {
              const x0 = xOf(b.minute);
              const next = weatherBuckets[i + 1];
              const x1 = next ? Math.min(xOf(next.minute), x0 + 32) : Math.min(SVG_W, x0 + 18);
              const rainH = Math.max(0, (b.weather?.rain ?? 0) * 18);
              return (
                <g key={b.tick + "-" + i}>
                  <rect x={x0} y="2" width={Math.max(4, x1 - x0)} height="32" className={weatherBandClass(b)} />
                  {rainH > 0.8 && <rect x={x0} y={34 - rainH} width={Math.max(4, x1 - x0)} height={rainH} className="tl-rain-bar" />}
                </g>
              );
            })}
            {tempPts.length > 0 && <polyline points={polylinePoints(tempPts)} className="tl-temp-line" />}
            {horizonX < SVG_W && <rect x={horizonX} y="2" width={SVG_W - horizonX} height="32" className="tl-future-veil" />}
          </svg>
        ) : (
          <div className="tl-track-guard">Weather unavailable in this world</div>
        )}
      </div>

      <div className="tl-track-row">
        <span className="tl-row-label"><span className="tl-dot tl-dot-live" />People</span>
        <svg className="tl-svg" viewBox="0 0 1000 44" height="44" preserveAspectRatio="none" aria-label={snapshot.hasProfileSplit ? "People moving by mode" : "People moving"}>
          {snapshot.hasProfileSplit ? (
            carPts.length > 0 && (
              <>
                <polygon points={areaPolygon(carPts, 42)} className="tl-area-car" />
                <polyline points={polylinePoints(carPts)} className="tl-line-car" />
                <polygon points={areaPolygon(transitPts, 42)} className="tl-area-transit" />
                <polyline points={polylinePoints(transitPts)} className="tl-line-transit" />
                <polygon points={areaPolygon(bikePts, 42)} className="tl-area-bike" />
                <polyline points={polylinePoints(bikePts)} className="tl-line-bike" />
                <polygon points={areaPolygon(walkPts, 42)} className="tl-area-walk" />
                <polyline points={polylinePoints(walkPts)} className="tl-line-walk" />
              </>
            )
          ) : (
            totalPeoplePts.length > 0 && (
              <>
                <polygon points={areaPolygon(totalPeoplePts, 42)} className="tl-area-walk" />
                <polyline points={polylinePoints(totalPeoplePts)} className="tl-line-walk" />
              </>
            )
          )}
          {horizonX < SVG_W && <rect x={horizonX} y="0" width={SVG_W - horizonX} height="44" className="tl-future-veil" />}
        </svg>
      </div>

      <div className="tl-track-row">
        <span className="tl-row-label"><span className="tl-dot tl-dot-cyan" />Vehicles</span>
        <svg className="tl-svg" viewBox="0 0 1000 34" height="34" preserveAspectRatio="none" aria-label="Vehicles moving over the day">
          {transitBars.map((b) => {
            const h = (b.transit / maxTransitVeh) * 24;
            if (h <= 0.5) return null;
            return <rect key={b.bin} x={xOf(b.minute) + 2} y={32 - h} width="9.5" height={h} rx="1.5" className="tl-veh-transit-bar" />;
          })}
          {hasCars && carLinePts.length > 0 && <polyline points={polylinePoints(carLinePts)} className="tl-veh-car-line" />}
          {horizonX < SVG_W && <rect x={horizonX} y="0" width={SVG_W - horizonX} height="34" className="tl-future-veil" />}
        </svg>
      </div>

      <div className="tl-axis">
        <span>24h scale</span>
        <div className="tl-ticks">
          {TICKS.map((label) => <span key={label}>{label}</span>)}
        </div>
      </div>
    </div>
  );
}
