// The clock over the world (.live-dock): play or pause, the sky dial and time, the full timeline and session settings.
// Opening it grows its panel (session activity, settings or the law history) upward from the clock, inside the dock.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LiveWeather } from "../../simulation/live/index.ts";
import { Icon, SkyDial } from "@noopolis/ui/react";
import { LoadProgress } from "../shared/index.ts";
import { timeText, type FrameReply } from "./live-log.ts";
import { formatSpeedOption, formatSpeedShort, speedSegments } from "./live-speed.ts";
import { ModelNotice } from "./ModelNotice.tsx";
import { TinyModelNotice } from "./TinyModelNotice.tsx";

export type ClockView = "activity" | "settings" | "laws" | "events";

export interface LiveStripDockProps {
  project: Society;
  output: FrameReply | null;
  failure: string;
  stepping: boolean;
  compiling: boolean;
  running: boolean;
  speed: number;
  /** The speed the clock really runs at, when slower than `speed`. */
  runningSpeed?: number | undefined;
  stepMs: number;
  minute: number | undefined;
  sky: string;
  weather: LiveWeather | undefined;
  face: "dial" | "sundial";
  view: ClockView | "";
  timelineOpen: boolean;
  /** The minds' run state and its last note, for scripts and tests. */
  minds: { phase: string; note: string; warning?: string };
  triggerRef: React.RefObject<HTMLButtonElement>;
  settingsTriggerRef: React.RefObject<HTMLButtonElement>;
  /** The open panel, drawn above the clock. */
  children?: React.ReactNode;
  onToggleRun(): void;
  /** Picks a playback speed from the pills on the clock row. */
  onSpeedChange?(speed: number): void;
  onToggleView(next: ClockView): void;
  onExpandTimeline(): void;
}

export function LiveStripDock({
  project, output, failure, stepping, compiling, running, speed, runningSpeed, stepMs, minute, sky, weather, face, view,
  timelineOpen, minds, triggerRef, settingsTriggerRef, children, onToggleRun, onSpeedChange, onToggleView, onExpandTimeline,
}: LiveStripDockProps): React.JSX.Element {
  return (
    <div
      className="live-dock"
      aria-label="Live simulation"
      aria-busy={stepping || compiling}
      data-open={view || undefined}
      data-live-tick={output?.frame.tick}
      data-live-loop={output?.frame.loop}
      data-live-speed={speed}
      data-live-speed-running={runningSpeed ?? speed}
      data-live-step-ms={Math.round(stepMs)}
      data-mind-status={minds.phase || undefined}
      data-mind-note={minds.phase ? minds.warning || minds.note : undefined}
    >
      {view && children}
      {!view && !timelineOpen && !failure && <ModelNotice project={project} running={running} />}
      {!view && !timelineOpen && !failure && <TinyModelNotice project={project} />}
      <div className="live-strip" hidden={timelineOpen}>
        {!failure && (
          <button
            type="button"
            className="live-play"
            aria-label={running ? "Pause live simulation" : "Play live simulation"}
            title={running ? "Pause" : "Play"}
            onClick={onToggleRun}
          >
            <span aria-hidden="true">{running ? "Ⅱ" : "▶"}</span>
          </button>
        )}
        <button
          type="button"
          className="live-clock"
          ref={triggerRef}
          aria-label="Show session activity"
          aria-expanded={view === "activity"}
          onClick={() => onToggleView("activity")}
        >
          {minute !== undefined && !failure ? (
            <SkyDial face={face} state={{ minute, cloud: weather?.cloud ?? 0, rain: weather?.rain ?? 0, wind: weather?.wind ?? 0 }} />
          ) : (
            !output && !failure && <span className="sky-dial sky-dial-pending" aria-hidden="true" />
          )}
          <span className="live-clock-readout">
            <span className="live-time">
              <span className={"live-dot" + (running && !failure ? " on" : "")} />
              {failure ? "Session issue" : minute !== undefined ? timeText(minute) : "Opening"}
            </span>
            {(sky || (!output && !failure)) && <span className="live-sky">{sky || " "}</span>}
          </span>
        </button>
        {!failure && onSpeedChange && (
          <span className="live-speeds" role="radiogroup" aria-label="Playback speed">
            {speedSegments(speed).map((rate) => (
              <button key={rate} type="button" role="radio" aria-checked={rate === speed} title={formatSpeedOption(rate)}
                aria-label={formatSpeedOption(rate)} onClick={() => onSpeedChange(rate)}>{formatSpeedShort(rate)}</button>
            ))}
          </span>
        )}
        {!failure && (
          <button
            type="button"
            className="live-timeline-toggle"
            aria-label="Show full timeline"
            title="Show full timeline"
            aria-expanded={timelineOpen}
            onClick={onExpandTimeline}
          >
            <Icon name="expand" />
          </button>
        )}
        {project.civics && (
          <button
            type="button"
            className="live-laws"
            aria-label="Show law history"
            aria-expanded={view === "laws"}
            onClick={() => onToggleView("laws")}
          >
            Laws
          </button>
        )}
        {!failure && (
          <button type="button" className="live-events" aria-label="Show events console" title="Events console" aria-expanded={view === "events"}
            onClick={() => onToggleView("events")}>
            Events
          </button>
        )}
        <button
          type="button"
          ref={settingsTriggerRef}
          aria-label="Edit live session"
          title="Session settings"
          aria-expanded={view === "settings"}
          onClick={() => onToggleView("settings")}
        >
          Session
        </button>
      </div>
      {!view && !timelineOpen && <LoadProgress />}
    </div>
  );
}
