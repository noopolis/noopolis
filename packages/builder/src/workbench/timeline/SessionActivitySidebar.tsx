// Right-hand frosted-glass sidebar for live Session Activity:
// matches the Agent Inspector geometry with a pinned compact header, pinned playback controls,
// an independently scrolling activity feed, and a pinned download footer.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LiveWeather, SessionInput } from "../../simulation/live/index.ts";
import { Icon } from "../../ui/components.ts";
import type { FrameReply, LogLine } from "./live-log.ts";
import { formatSpeedOption, speedOptions } from "./live-speed.ts";
import { LiveTransit, LiveVehicles } from "./LiveVehicles.tsx";

export interface SessionActivitySidebarProps {
  project: Society;
  input: SessionInput | undefined;
  output: FrameReply | null;
  target: HTMLElement;
  failure: string;
  running: boolean;
  speed: number;
  looping: boolean;
  recording: boolean;
  weather: LiveWeather | undefined;
  entries: readonly LogLine[];
  headingRef: React.RefObject<HTMLHeadingElement>;
  onSpeedChange(next: number): void;
  onLoopChange(next: boolean): void;
  onRestart(): void;
  onDownload(): void;
  close(): void;
}

export function SessionActivitySidebar({
  project,
  input,
  output,
  target,
  failure,
  running,
  speed,
  looping,
  recording,
  weather,
  entries,
  headingRef,
  onSpeedChange,
  onLoopChange,
  onRestart,
  onDownload,
  close,
}: SessionActivitySidebarProps): React.JSX.Element {
  const subtitle = failure
    ? "Session issue"
    : output && input
      ? `Tick ${output.frame.tick + 1} of ${input.settings.ticks} · Pass ${output.frame.loop + 1}`
      : "Opening session…";
  const choices = speedOptions(speed);
  const recent = entries.slice(-40).reverse();

  return (
    <aside className="inspector live-activity-sidebar" role="region" aria-label="Session activity">
      <header className="inspect-bar">
        <div className="inspect-who">
          <span className="inspect-avatar inspect-avatar-glyph" aria-hidden="true">
            <Icon name="clock" />
          </span>
          <div className="inspect-titles">
            <h2 tabIndex={-1} ref={headingRef} className="t-clip">Session activity</h2>
            <p className="t-clip">{subtitle}</p>
          </div>
        </div>
        <div className="inspect-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="Close session panel"
            title="Close session panel"
            onClick={close}
          >
            <Icon name="x" />
          </button>
        </div>
      </header>

      {output && input && (
        <div className="activity-pinned">
          <div className="activity-status-row">
            <span className={"activity-live-pill" + (running && !failure ? " is-live" : "")}>
              <span className={"pov-dot" + (running && !failure ? " is-live" : "")} aria-hidden="true" />
              {running && !failure ? "Live" : "Paused"}
            </span>
            <span className="activity-rate-chip">
              {formatSpeedOption(speed)}
            </span>
          </div>

          <div className="activity-controls">
            <label className="activity-speed">
              <span>Speed</span>
              <select
                value={speed}
                onChange={(e) => onSpeedChange(Number(e.target.value))}
              >
                {choices.map((n) => (
                  <option value={n} key={n}>{formatSpeedOption(n)}</option>
                ))}
              </select>
            </label>
            <div className="activity-control-actions">
              <button type="button" className="button outline activity-restart" onClick={onRestart}>
                Restart
              </button>
              <label className="activity-loop">
                <input
                  type="checkbox"
                  checked={looping}
                  onChange={(e) => onLoopChange(e.target.checked)}
                />
                <span>Loop</span>
              </label>
            </div>
          </div>
        </div>
      )}

      <div className="activity-scroll">
        {failure && <p className="activity-alert" role="alert">{failure}</p>}

        {output && input && (
          <>
            {weather && (
              <section className="activity-section" aria-label="World conditions">
                <h3 className="t-caption activity-section-title">Conditions</h3>
                <dl className="live-conditions">
                  {(["sun", "cloud", "rain", "wet", "wind"] as const).map((key) => (
                    <div key={key} className="stat-tile">
                      <dt>{key === "wet" ? "Wet ground" : key}</dt>
                      <dd>{Math.round(weather[key] * 100)}%</dd>
                    </div>
                  ))}
                  <div className="stat-tile">
                    <dt>Wind dir</dt>
                    <dd>{Math.round(weather.direction)}°</dd>
                  </div>
                </dl>
              </section>
            )}

            <LiveVehicles project={project} input={input} target={target} frame={output.frame} close={close} />
            <LiveTransit frame={output.frame} stops={input.transitStops} minutesPerTick={input.minutesPerTick} />

            {!!output.warnings.length && (
              <details className="activity-notes">
                <summary>World notes ({output.warnings.length})</summary>
                {output.warnings.map((line, i) => <p key={i}>{line}</p>)}
              </details>
            )}

            <section className="activity-section" aria-label="Activity log">
              <div className="activity-section-head">
                <h3 className="t-caption activity-section-title">Activity feed</h3>
                <span className="activity-count">{entries.length}</span>
              </div>
              {recent.length > 0 ? (
                <ol className="live-log">
                  {recent.map((e, i) => (
                    <li key={i}>
                      <span>T{e.tick}</span>
                      <p>{e.text}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="pov-empty" role="status">No session events recorded yet.</p>
              )}
            </section>
          </>
        )}
      </div>

      {output && input && (
        <footer className="inspect-foot">
          <button
            className="button outline"
            type="button"
            disabled={recording}
            onClick={onDownload}
            title="Record the current design from tick zero as JSONL"
          >
            {recording ? "Recording…" : "Download session"}
          </button>
        </footer>
      )}
    </aside>
  );
}
