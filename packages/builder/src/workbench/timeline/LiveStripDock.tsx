// The V33 bottom playback bar (.live-dock): the transport (round play, the time and run state, one speed control), the
// activity waveform up to now with the day still ahead dashed (a click opens the timeline, hover gives What if), and the
// Events and Run setup panels, which open upward from their own buttons. In build mode the bar holds the run "Paused
// while building" behind a lock (Design-Board v31 bar, v33 buildbridge) and plays it again on Done if it was playing.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LiveWeather } from "../../simulation/live/index.ts";
import { Icon, SkyDial } from "@noopolis/ui/react";
import { LoadProgress, publishPlayback, useBuilding, useBuildSurface } from "../shared/index.ts";
import { timeText, type FrameReply } from "./live-log.ts";
import { buildWaveformData } from "./live-waveform.ts";
import { LiveSpeedMenu } from "./LiveSpeedMenu.tsx";
import type { TimelineSnapshot } from "./timeline-history.ts";
import { ModelNotice } from "./ModelNotice.tsx";
import { TinyModelNotice } from "./TinyModelNotice.tsx";
import { WaveformWhatIf } from "./WaveformWhatIf.tsx";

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
  minds: { phase: string; note: string; warning?: string; morning?: string | undefined };
  triggerRef: React.RefObject<HTMLButtonElement>;
  settingsTriggerRef: React.RefObject<HTMLButtonElement>;
  /** The open panel, drawn upward above the playback bar. */
  children?: React.ReactNode;
  onToggleRun(): void;
  /** Picks a playback speed from the speed popover. */
  onSpeedChange?(speed: number): void;
  onToggleView(next: ClockView): void;
  onExpandTimeline(): void;
  /** What if on the waveform seeks here: the recording behind the clock, the live clock ahead. */
  onSeekToMinute?: ((minute: number) => void) | undefined;
}

// The V33 bar's own glyphs: a solid play and pause, the events list and the run setup sliders.
const glyphs = {
  play: "M6 4.9a1.4 1.4 0 0 1 2.1-1.2l12 7.1a1.4 1.4 0 0 1 0 2.4l-12 7.1A1.4 1.4 0 0 1 6 19.1Z",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
  events: "M9 5h12M9 12h12M9 19h12M3 5h.75M3 12h.75M3 19h.75",
  setup: "M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0M18 17a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0",
} as const;

/** Pauses a playing run while build mode lasts and plays it again when the mode ends; true while it is held. */
function useBuildLock(running: boolean, toggle: () => void): boolean {
  const building = !!useBuilding();
  const latest = React.useRef({ running, toggle });
  latest.current = { running, toggle };
  const resume = React.useRef(false);
  React.useEffect(() => {
    if (building && latest.current.running) { resume.current = true; latest.current.toggle(); }
    else if (!building && resume.current) { resume.current = false; if (!latest.current.running) latest.current.toggle(); }
  }, [building]);
  return building;
}

const LOCK = "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2";

export function BarGlyph({ name }: { name: keyof typeof glyphs }): React.JSX.Element {
  const solid = name === "play" || name === "pause";
  return (
    <svg viewBox="0 0 24 24" className={"v33-bar-glyph v33-bar-glyph-" + name} aria-hidden="true" fill={solid ? "currentColor" : "none"}
      stroke={solid ? "none" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={glyphs[name]} />
    </svg>
  );
}

export function LiveStripDock({
  project, output, failure, stepping, compiling, running, speed, runningSpeed, stepMs, minute, sky, weather, face, view,
  timelineOpen, timeline, minds, triggerRef, settingsTriggerRef, children, onToggleRun, onSpeedChange, onToggleView, onExpandTimeline, onSeekToMinute,
}: LiveStripDockProps): React.JSX.Element {
  const wave = React.useMemo(() => buildWaveformData(timeline, 48), [timeline]);
  const locked = useBuildLock(running, onToggleRun) && !failure;
  // The session panel a Weather card opens is a sheet of build mode, so Done closes it.
  useBuildSurface(locked && !!view, () => { if (view) onToggleView(view); });
  // The clock as this dock shows it, for features that act on a paused, settled clock (a place's What if).
  const tick = output?.frame.tick, busy = stepping || compiling;
  React.useEffect(() => { publishPlayback(project.id, { running, busy, tick }); }, [project.id, running, busy, tick]);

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
      data-building={locked || undefined}
    >
      {view && children}
      {!view && !timelineOpen && !failure && <ModelNotice project={project} running={running} />}
      {!view && !timelineOpen && !failure && <TinyModelNotice project={project} />}
      <div className="live-strip v33-live-strip" hidden={timelineOpen}>
        <div className="v33-transport">
          {locked && (
            <span className="v33-build-lock" role="img" aria-label="Run locked while building">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={LOCK} /></svg>
            </span>
          )}
          {!failure && !locked && (
            <button
              type="button"
              className="live-play"
              aria-label={running ? "Pause live simulation" : "Play live simulation"}
              title={running ? "Pause" : "Play"}
              onClick={onToggleRun}
            >
              <BarGlyph name={running ? "pause" : "play"} />
            </button>
          )}
          {/* The clock reads as the bar's time; it opens the session activity it always did. */}
          <button
            type="button"
            className="live-clock"
            ref={triggerRef}
            aria-label="Show session activity"
            aria-expanded={view === "activity"}
            title={minds.morning ? "People live their morning before the scene begins" : sky || undefined}
            onClick={() => onToggleView("activity")}
          >
            {minute !== undefined && !failure && (
              <SkyDial face={face} state={{ minute, cloud: weather?.cloud ?? 0, rain: weather?.rain ?? 0, wind: weather?.wind ?? 0 }} />
            )}
            <span className="live-clock-readout">
              <b className="live-time">
                <span className={"live-dot" + (running && !failure ? " on" : "")} />
                {failure ? "Issue" : minds.morning ? minds.morning : minute !== undefined ? timeText(minute) : "--:--"}
              </b>
              <span className="live-run-state">{failure ? "Session" : locked ? "Paused while building" : !output ? "Opening" : minds.morning ? "Morning" : running ? "Running" : "Paused"}</span>
              {sky && <span className="live-sky">{sky}</span>}
            </span>
          </button>
          {!failure && !locked && onSpeedChange && (
            <LiveSpeedMenu speed={speed} runningSpeed={runningSpeed} onSpeedChange={onSpeedChange} />
          )}
        </div>
        {!failure && (
          <WaveformWhatIf wave={wave} timeline={timeline} timelineOpen={timelineOpen} onExpandTimeline={onExpandTimeline} onSeekToMinute={onSeekToMinute} />
        )}
        <div className="v33-live-utilities" hidden={locked}>
          {project.civics && (
            <button
              type="button"
              className="live-laws"
              aria-label="Show law history"
              aria-expanded={view === "laws"}
              onClick={() => onToggleView("laws")}
            >
              <Icon name="book" />
              <span>Laws</span>
            </button>
          )}
          {!failure && (
            <button
              type="button"
              className="live-events"
              aria-label="Show events console"
              title="Events"
              aria-expanded={view === "events"}
              onClick={() => onToggleView("events")}
            >
              <BarGlyph name="events" />
              <span>Events</span>
            </button>
          )}
          <button
            type="button"
            className="v33-session-btn"
            ref={settingsTriggerRef}
            aria-label="Edit live session"
            title="Run setup"
            aria-expanded={view === "settings"}
            onClick={() => onToggleView("settings")}
          >
            <BarGlyph name="setup" />
            <span className="v33-setup-long">Run setup</span>
            <span className="v33-setup-short" aria-hidden="true">Setup</span>
          </button>
        </div>
      </div>
      {!view && !timelineOpen && <LoadProgress />}
    </div>
  );
}
