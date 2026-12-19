// The V33 bottom playback bar (.live-dock): circular play/pause, live clock and weather pill,
// single speed popover, collapsible waveform/timeline trigger, and upward-docked Events/Session drawers.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LiveWeather } from "../../simulation/live/index.ts";
import { Icon, SkyDial } from "@noopolis/ui/react";
import { LoadProgress } from "../shared/index.ts";
import { timeText, type FrameReply } from "./live-log.ts";
import { buildWaveformData } from "./live-waveform.ts";
import { LiveSpeedMenu } from "./LiveSpeedMenu.tsx";
import type { TimelineSnapshot } from "./timeline-history.ts";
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
  timeline?: TimelineSnapshot | undefined;
  /** The minds' run state and its last note, for scripts and tests. */
  minds: { phase: string; note: string; warning?: string };
  triggerRef: React.RefObject<HTMLButtonElement>;
  settingsTriggerRef: React.RefObject<HTMLButtonElement>;
  /** The open panel, drawn upward above the playback bar. */
  children?: React.ReactNode;
  onToggleRun(): void;
  /** Picks a playback speed from the speed popover. */
  onSpeedChange?(speed: number): void;
  onToggleView(next: ClockView): void;
  onExpandTimeline(): void;
}

function PlayGlyph({ running }: { running: boolean }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className="v33-play-glyph" aria-hidden="true" fill="currentColor">
      {running ? (
        <path d="M6.5 4.5h3.8v15H6.5zM13.7 4.5h3.8v15h-3.8z" />
      ) : (
        <path d="M7.2 4.9a1.4 1.4 0 0 1 2.1-1.2l11.2 7.1a1.4 1.4 0 0 1 0 2.4l-11.2 7.1a1.4 1.4 0 0 1-2.1-1.2Z" />
      )}
    </svg>
  );
}

export function LiveStripDock({
  project, output, failure, stepping, compiling, running, speed, runningSpeed, stepMs, minute, sky, weather, face, view,
  timelineOpen, timeline, minds, triggerRef, settingsTriggerRef, children, onToggleRun, onSpeedChange, onToggleView, onExpandTimeline,
}: LiveStripDockProps): React.JSX.Element {
  const wave = React.useMemo(() => buildWaveformData(timeline, 22), [timeline]);
  const playedBars = Math.max(2, Math.round(wave.bars.length * wave.progress));

  return (
    <div
      className="live-dock v33-live-dock"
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
      <div className="live-strip v33-live-strip" hidden={timelineOpen}>
        {!failure && (
          <button
            type="button"
            className="live-play"
            aria-label={running ? "Pause live simulation" : "Play live simulation"}
            title={running ? "Pause" : "Play"}
            onClick={onToggleRun}
          >
            <PlayGlyph running={running} />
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
          <LiveSpeedMenu speed={speed} runningSpeed={runningSpeed} onSpeedChange={onSpeedChange} />
        )}
        {!failure && (
          <button
            type="button"
            className="live-timeline-toggle v33-wave-toggle"
            aria-label="Show full timeline"
            title="Expand timeline"
            aria-expanded={timelineOpen}
            onClick={onExpandTimeline}
          >
            <span className="v33-wave-track" aria-hidden="true">
              <span className="v33-wave-bars">
                {wave.bars.map((height, index) => (
                  <i
                    key={index}
                    className={index < playedBars ? "is-past" : "is-future"}
                    style={{ height: Math.round(height * 16) + "px" }}
                  />
                ))}
              </span>
            </span>
            <span className="v33-wave-label">Timeline</span>
            <Icon name="down" />
          </button>
        )}
        <div className="v33-live-utilities">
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
            <button
              type="button"
              className="live-events"
              aria-label="Show events console"
              title="Events console"
              aria-expanded={view === "events"}
              onClick={() => onToggleView("events")}
            >
              <Icon name="timeline" />
              <span>Events</span>
            </button>
          )}
          <button
            type="button"
            className="v33-session-btn"
            ref={settingsTriggerRef}
            aria-label="Edit live session"
            title="Session settings"
            aria-expanded={view === "settings"}
            onClick={() => onToggleView("settings")}
          >
            <Icon name="settings" />
            <span>Session</span>
          </button>
        </div>
      </div>
      {!view && !timelineOpen && <LoadProgress />}
    </div>
  );
}
