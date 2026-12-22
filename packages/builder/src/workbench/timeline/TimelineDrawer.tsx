// Variant 1C Scrubber-First Jump Deck + Now Card: expanded timeline drawer under the 3D world.
import * as React from "react";
import { ChipButton, Icon } from "@noopolis/ui/react";
import { useTechnicalDetails } from "../shared/index.ts";
import { sessionLength, type LiveFidelity, type SessionInput } from "../../simulation/live/index.ts";
import {
  TIME_JUMP_PRESETS,
  formatSpeedOption,
  formatSpeedShort,
  speedSegments,
  targetTickForTime,
} from "./live-speed.ts";
import { speedLabel } from "./live-speed-meter.ts";
import {
  absoluteMinuteForDisplay,
  bucketAtMinute,
  DAY_MINUTES,
  dayAtAbsMinute,
  estimateJumpSeconds,
  eventAbsMinute,
  fidelityAtMinute,
  formatTimeAt,
  nearestEventAt,
  weatherLabelAt,
  type TimelineCutoff,
  type TimelineSnapshot,
} from "./timeline-history.ts";
import { wrapMinute } from "./timeline-metrics.ts";
import { TimelineTracks, type TrackReadout, type TrackReadouts } from "./TimelineTracks.tsx";

/** Readout for the timeline's distilled Notable track: respects replay cutoffs, coarse skips, and scope vs Events. */
export function notableTrackReadout(
  snapshot: TimelineSnapshot,
  displayMinute: number,
  fidelity: LiveFidelity,
  replayMinute?: number,
  replayCutoff?: TimelineCutoff,
): TrackReadout {
  if (fidelity === "coarse") {
    return {
      icon: "alert",
      value: "Skipped",
      unit: "not recorded",
      detail: "Skipped intervals are not fully recorded; closures, rain shifts and encounters from full playback appear here",
    };
  }
  const nearEvent = nearestEventAt(snapshot, displayMinute, replayMinute, replayCutoff);
  if (nearEvent) {
    const displayAbs = replayCutoff !== undefined && replayMinute !== undefined && Math.abs(wrapMinute(displayMinute) - wrapMinute(replayMinute)) < 1e-6
      ? replayCutoff.absMinute
      : absoluteMinuteForDisplay(snapshot, displayMinute);
    return {
      icon: "alert",
      value: formatTimeAt(nearEvent.minute),
      unit: nearEvent.title,
      detail: `${nearEvent.title}: ${nearEvent.detail}`,
      active: Math.abs(eventAbsMinute(snapshot, nearEvent) - displayAbs) <= 15,
    };
  }
  if (replayMinute !== undefined) {
    return {
      icon: "alert",
      value: "None",
      unit: `by ${formatTimeAt(replayMinute)}`,
      detail: "No closures, rain shifts, encounters or notices recorded by this time; all recorded ticks live in Events",
    };
  }
  const hasSkipped = snapshot.spans.some((span) => span.level === "coarse");
  return {
    icon: "alert",
    value: "None",
    unit: "notable",
    detail: hasSkipped
      ? "No closures, rain shifts, encounters or notices recorded in full playback (skipped intervals are not fully recorded); all recorded ticks live in Events"
      : "Closures, rain shifts, encounters and notices appear here; all recorded ticks live in Events",
  };
}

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
  /** The exact recorded tick a replay shows, when replaying. */
  replayTick?: number | undefined;
  /** Explanation when a requested past moment lies in an unrecorded skipped interval. */
  unrecordedNote?: string | undefined;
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
  replayTick,
  unrecordedNote,
  onBackToLive,
  onCancelSeek,
  onCollapse,
}: TimelineDrawerProps): React.JSX.Element {
  const [inspectMinute, setInspectMinute] = React.useState<number | null>(null);
  const [jumpTarget, setJumpTarget] = React.useState<number | null>(null);
  const technical = useTechnicalDetails();
  // The map dock sits above the drawer in its own corner: it reads the drawer's height from the panel.
  const drawer = React.useRef<HTMLElement>(null);
  React.useLayoutEffect(() => {
    const el = drawer.current, panel = el?.closest<HTMLElement>(".map-panel");
    if (!el || !panel) return;
    const write = (): void => panel.style.setProperty("--timeline-drawer-height", el.offsetHeight + "px");
    write();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(write);
    observer?.observe(el);
    return () => { observer?.disconnect(); panel.style.removeProperty("--timeline-drawer-height"); };
  }, []);

  React.useEffect(() => {
    if (seeking) setInspectMinute(null);
  }, [seeking]);

  React.useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      if (event.target instanceof Element && event.target.closest("dialog, [data-escape-local]")) return;
      event.preventDefault();
      event.stopPropagation();
      onCollapse();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onCollapse]);

  const displayMinute = inspectMinute ?? replayMinute ?? snapshot.currentMinute;
  const replayCutoff: TimelineCutoff | undefined = React.useMemo(() => {
    if (replayMinute === undefined) return undefined;
    const wrapped = wrapMinute(replayMinute);
    if (replayTick !== undefined) {
      const tickAbs = input.settings.startMinute + replayTick * (input.minutesPerTick ?? 1);
      const absMinute = Math.round((tickAbs - wrapped) / DAY_MINUTES) * DAY_MINUTES + wrapped;
      return { absMinute, tick: replayTick };
    }
    return { absMinute: absoluteMinuteForDisplay(snapshot, wrapped) };
  }, [replayMinute, replayTick, input.settings.startMinute, input.minutesPerTick, snapshot]);

  const displayAbsMinute = inspectMinute !== null
    ? absoluteMinuteForDisplay(snapshot, inspectMinute)
    : replayCutoff?.absMinute
      ?? snapshot.currentAbsMinute
      ?? ((snapshot.day - 1) * DAY_MINUTES + wrapMinute(snapshot.currentMinute));
  const displayDay = dayAtAbsMinute(displayAbsMinute);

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
    maxTicks: sessionLength(input.settings) ?? Infinity,
  });
  const deltaTicks = jumpPlan.restart ? jumpPlan.tick : Math.max(0, jumpPlan.tick - currentTick);
  const jumpEstSec = estimateJumpSeconds(deltaTicks, supportsCoarseSeek);

  const bucket = bucketAtMinute(snapshot, displayMinute);
  const fidelity = seeking ? "coarse" : fidelityAtMinute(snapshot, displayMinute);
  const weatherInfo = weatherLabelAt(bucket?.weather);
  const people = bucket?.people ?? { walk: 0, bike: 0, transit: 0, car: 0, unclassified: 0, total: 0, hasProfileSplit: false };
  const vehicles = bucket?.vehicles ?? { transit: 0, cars: 0, total: 0 };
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
  // Letting go in the past replays it from the recording, so it is no target for Jump; ahead of now it stays one.
  const handleDrop = (minute: number): void => {
    if (minute > snapshot.horizonMinute) return;
    setJumpTarget(null);
    setInspectMinute(null);
    onSeekToMinute(minute);
  };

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

  // One value per track, beside it: one line each, so the column never jumps as the numbers change.
  const readouts: TrackReadouts = {
    at: { icon: "clock", value: formatTimeAt(displayMinute), unit: replayMinute !== undefined ? "replay" : inspectMinute !== null ? "inspecting" : "now", detail: "Values at the playhead" },
    events: notableTrackReadout(snapshot, displayMinute, fidelity, replayMinute, replayCutoff),
    weather: { icon: weatherInfo.icon, value: weatherInfo.temp ?? weatherInfo.label, unit: weatherInfo.temp ? weatherInfo.label : undefined, detail: weatherInfo.detail, active: weatherInfo.icon === "sun" },
    people: { icon: "footsteps", value: String(people.total), unit: "moving", detail: peopleSub, active: people.total > 0 },
    vehicles: { icon: vehicles.cars > vehicles.transit ? "car" : "bus", value: String(vehicles.total), unit: vehicles.cars > 0 ? `${vehicles.transit} transit · ${vehicles.cars} cars` : "transit", detail: vehiclesSub, active: vehicles.total > 0 },
  };

  return (
    <section ref={drawer} className="timeline-drawer" role="region" aria-label="Expanded timeline" data-fidelity={fidelity}>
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
                <ChipButton
                  key={rate}
                  role="radio"
                  aria-checked={active}
                  aria-label={active ? speedLabel(rate, runningSpeed) : formatSpeedOption(rate)}
                  selected={active}
                  className={limited ? "is-limited" : undefined}
                  onClick={() => onSpeedChange(rate)}
                >
                  {limited ? `${runningSpeed}×` : formatSpeedShort(rate)}
                </ChipButton>
              );
            })}
          </div>
          {(inspectMinute !== null || replayMinute !== undefined) && !seeking && (
            <ChipButton tone="green" onClick={() => { setInspectMinute(null); if (replayMinute !== undefined) onBackToLive?.(); }}>
              Back to live ({formatTimeAt(snapshot.currentMinute)})
            </ChipButton>
          )}
        </div>

        <div className="tl-jump-actions">
          {TIME_JUMP_PRESETS.map((preset) => (
            <ChipButton
              key={preset.label}
              selected={activeTarget === preset.minute}
              title={preset.title}
              disabled={seeking}
              onClick={() => triggerJump(preset.minute)}
            >
              {preset.label}
            </ChipButton>
          ))}
          {seeking ? (
            <ChipButton tone="gold" className="is-jumping" onClick={onCancelSeek}>
              {seekingLabel || "Jumping…"} · Stop here
            </ChipButton>
          ) : (
            // A time picked on the rail, not one of the chips, jumps from here.
            jumpTarget !== null && !TIME_JUMP_PRESETS.some((preset) => preset.minute === jumpTarget) && (
              <ChipButton tone="gold" title={"Takes about " + Math.max(1, Math.round(jumpEstSec)) + " s"} onClick={() => triggerJump(activeTarget)}>
                Jump to {formatTimeAt(activeTarget)}{technical ? ` (${supportsCoarseSeek ? "coarse" : "step"} · ~${jumpEstSec.toFixed(1)}s)` : ""}
              </ChipButton>
            )
          )}
          <button
            type="button"
            className="tl-btn-collapse"
            aria-label="Collapse timeline"
            title="Collapse timeline"
            onClick={onCollapse}
          >
            <Icon name="collapse" />
          </button>
        </div>
      </div>

      {unrecordedNote && !seeking && (
        <p className="tl-unrecorded-note activity-seeking-status" role="status">
          {unrecordedNote}
        </p>
      )}

      <TimelineTracks
        snapshot={snapshot}
        displayMinute={displayMinute}
        displayDay={displayDay}
        replayMinute={replayMinute}
        replayCutoff={replayCutoff}
        jumpTargetMinute={activeTarget}
        seeking={seeking}
        onScrub={handleScrub}
        onDrop={handleDrop}
        readouts={readouts}
      />
    </section>
  );
}
