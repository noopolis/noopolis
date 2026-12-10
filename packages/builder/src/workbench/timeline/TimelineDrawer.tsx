// Variant 1C Scrubber-First Jump Deck + Now Card: expanded timeline drawer under the 3D world.
import * as React from "react";
import type { SessionInput } from "../../simulation/live/index.ts";
import {
  TIME_JUMP_PRESETS,
  formatSpeedOption,
  formatSpeedShort,
  speedSegments,
  targetTickForTime,
} from "./live-speed.ts";
import { speedLabel } from "./live-speed-meter.ts";
import {
  bucketAtMinute,
  estimateJumpSeconds,
  fidelityBadgeLabel,
  formatTimeAt,
  nearestEventAt,
  weatherLabelAt,
  type TimelineSnapshot,
} from "./timeline-history.ts";
import { TimelineTracks } from "./TimelineTracks.tsx";

export interface TimelineDrawerProps {
  snapshot: TimelineSnapshot;
  input: SessionInput;
  currentTick: number;
  running: boolean;
  speed: number;
  /** The speed the clock really runs at, when slower than `speed`. */
  runningSpeed?: number | undefined;
  seeking: boolean;
  seekingLabel: string;
  supportsCoarseSeek: boolean;
  onToggleRun(): void;
  onSpeedChange(next: number): void;
  onSeekToMinute(targetMinute: number): void;
  /** The recorded moment a replay shows, while one does. */
  replayMinute?: number | undefined;
  onBackToLive?(): void;
  onCancelSeek(): void;
  onCollapse(): void;
}

export function TimelineDrawer({
  snapshot,
  input,
  currentTick,
  running,
  speed,
  runningSpeed,
  seeking,
  seekingLabel,
  supportsCoarseSeek,
  onToggleRun,
  onSpeedChange,
  onSeekToMinute,
  replayMinute,
  onBackToLive,
  onCancelSeek,
  onCollapse,
}: TimelineDrawerProps): React.JSX.Element {
  const [inspectMinute, setInspectMinute] = React.useState<number | null>(null);
  const [jumpTarget, setJumpTarget] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (seeking) setInspectMinute(null);
  }, [seeking]);

  const displayMinute = inspectMinute ?? replayMinute ?? snapshot.currentMinute;
  const defaultTarget = React.useMemo(() => {
    const nextPreset = TIME_JUMP_PRESETS.find((p) => p.minute > snapshot.currentMinute + 20);
    return nextPreset ? nextPreset.minute : TIME_JUMP_PRESETS[2].minute;
  }, [snapshot.currentMinute]);

  const activeTarget = jumpTarget ?? defaultTarget;
  const jumpPlan = targetTickForTime({
    targetMinute: activeTarget,
    startMinute: input.settings.startMinute,
    currentTick,
    currentMinute: snapshot.currentMinute,
    minutesPerTick: input.minutesPerTick,
    maxTicks: input.settings.ticks,
  });
  const deltaTicks = jumpPlan.restart ? jumpPlan.tick : Math.max(0, jumpPlan.tick - currentTick);
  const jumpEstSec = estimateJumpSeconds(deltaTicks, supportsCoarseSeek);

  const bucket = bucketAtMinute(snapshot, displayMinute);
  const fidelity = seeking ? "coarse" : bucket?.fidelity ?? snapshot.currentFidelity;
  const weatherInfo = weatherLabelAt(bucket?.weather);
  const people = bucket?.people ?? { walk: 0, bike: 0, transit: 0, car: 0, unclassified: 0, total: 0, hasProfileSplit: false };
  const vehicles = bucket?.vehicles ?? { transit: 0, cars: 0, total: 0 };
  const nearEvent = nearestEventAt(snapshot, displayMinute);
  const segments = speedSegments(speed);

  const handleScrub = React.useCallback((minute: number, setTarget: boolean) => {
    setInspectMinute(minute);
    if (setTarget) setJumpTarget(minute);
  }, []);

  const triggerJump = (minute: number): void => {
    setJumpTarget(minute);
    setInspectMinute(null);
    onSeekToMinute(minute);
  };
  // Letting go in the past replays it from the recording; ahead of now it stays a target for Jump.
  const handleDrop = (minute: number): void => { if (minute <= snapshot.horizonMinute) triggerJump(minute); };

  const peopleParts: string[] = [];
  if (people.hasProfileSplit) {
    if (people.walk > 0) peopleParts.push(`Walk ${people.walk}`);
    if (people.bike > 0) peopleParts.push(`Bike ${people.bike}`);
    if (people.transit > 0) peopleParts.push(`Transit ${people.transit}`);
    if (people.car > 0) peopleParts.push(`Car ${people.car}`);
  }
  const peopleSub = people.hasProfileSplit
    ? (peopleParts.length > 0 ? peopleParts.join(" · ") : "No movers reported")
    : people.total === 0
      ? "No movers reported"
      : people.transit > 0
        ? `${people.transit} riding transit · mode split not reported`
        : "Mode split not reported";
  const vehiclesSub = vehicles.total === 0
    ? "No active vehicles"
    : vehicles.cars > 0
      ? `${vehicles.transit} transit · ${vehicles.cars} cars`
      : `${vehicles.transit} transit`;

  return (
    <section className="timeline-drawer" role="region" aria-label="Expanded timeline" data-fidelity={fidelity}>
      <div className="tl-jump-deck">
        <div className="tl-deck-left">
          <button
            type="button"
            className="tl-play-btn"
            aria-label={running ? "Pause live simulation" : "Play live simulation"}
            onClick={onToggleRun}
          >
            <span aria-hidden="true">{running ? "Ⅱ" : "▶"}</span>
          </button>
          <span className="tl-clock">{formatTimeAt(displayMinute)}</span>
          <div className="tl-speed-strip" role="radiogroup" aria-label="Playback speed">
            {segments.map((rate) => {
              const active = rate === speed, limited = active && runningSpeed !== undefined;
              return (
                <button
                  key={rate}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={active ? speedLabel(rate, runningSpeed) : formatSpeedOption(rate)}
                  className={"tl-speed-btn" + (active ? " is-active" : "") + (limited ? " is-limited" : "")}
                  onClick={() => onSpeedChange(rate)}
                >
                  {limited ? `${runningSpeed}×` : formatSpeedShort(rate)}
                </button>
              );
            })}
          </div>
          {(inspectMinute !== null || replayMinute !== undefined) && !seeking && (
            <button type="button" className="tl-live-return" onClick={() => { setInspectMinute(null); if (replayMinute !== undefined) onBackToLive?.(); }}>
              Back to live ({formatTimeAt(snapshot.currentMinute)})
            </button>
          )}
        </div>

        <div className="tl-jump-actions">
          {TIME_JUMP_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className={"tl-jump-preset" + (activeTarget === preset.minute ? " is-selected" : "")}
              title={preset.title}
              disabled={seeking}
              onClick={() => triggerJump(preset.minute)}
            >
              {preset.label}
            </button>
          ))}
          {seeking ? (
            <button type="button" className="tl-jump-cta is-jumping" onClick={onCancelSeek}>
              {seekingLabel || "Jumping…"} · Stop here
            </button>
          ) : (
            <button
              type="button"
              className="tl-jump-cta"
              onClick={() => triggerJump(activeTarget)}
            >
              Jump to {formatTimeAt(activeTarget)} ({supportsCoarseSeek ? "coarse" : "step"} · ~{jumpEstSec.toFixed(1)}s)
            </button>
          )}
          <button
            type="button"
            className="tl-btn-collapse"
            aria-label="Collapse timeline"
            onClick={onCollapse}
          >
            Collapse
          </button>
        </div>
      </div>

      <div className="tl-lower-grid">
        <TimelineTracks
          snapshot={snapshot}
          displayMinute={displayMinute}
          jumpTargetMinute={activeTarget}
          jumpEstimateSec={jumpEstSec}
          seeking={seeking}
          onScrub={handleScrub}
          onDrop={handleDrop}
        />

        <aside className="tl-now-card" aria-label="Readout at playhead">
          <div className="tl-now-head">
            <span className="tl-now-title">At {formatTimeAt(displayMinute)}</span>
            <span className={"tl-now-fid" + (fidelity !== "full" ? " is-coarse" : "")}>
              {fidelityBadgeLabel(fidelity)}
            </span>
          </div>

          <div className="tl-now-grid">
            <div className="tl-now-tile">
              <div className="tl-now-k">Weather</div>
              <div className="tl-now-v">{weatherInfo.headline}</div>
              <div className="tl-now-s">{weatherInfo.detail}</div>
            </div>
            <div className="tl-now-tile">
              <div className="tl-now-k">Vehicles</div>
              <div className="tl-now-v">{vehicles.total} moving</div>
              <div className="tl-now-s">{vehiclesSub}</div>
            </div>
            <div className="tl-now-tile tl-now-tile-wide">
              <div className="tl-now-k">People travelling</div>
              <div className="tl-now-v">{people.total} moving across city</div>
              <div className="tl-now-s">{peopleSub}</div>
            </div>
          </div>

          <div className="tl-now-event">
            {nearEvent ? (
              <>
                <strong>{formatTimeAt(nearEvent.minute)} · {nearEvent.title}</strong>
                <span>{nearEvent.detail}</span>
              </>
            ) : (
              <>
                <strong>No world events yet</strong>
                <span>Closures, weather shifts and encounters appear here</span>
              </>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
