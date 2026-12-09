// Right-hand frosted-glass sidebar for live Session Activity:
// matches the Agent Inspector geometry with a pinned compact header, pinned segmented speed bar,
// pinned underline tabs (Feed | People | Transit | Weather | Systems), independently scrolling tab body,
// and a pinned download footer.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LiveWeather, SessionInput } from "../../simulation/live/index.ts";
import { CopyButton, Icon } from "../../ui/components.ts";
import { timeText, type FrameReply, type LogLine } from "./live-log.ts";
import { buildLiveStateSnapshot, readFollowingId } from "./live-snapshot.ts";
import { TIME_JUMP_PRESETS, formatSpeedOption, formatSpeedShort, parseTimeInput, speedSegments } from "./live-speed.ts";
import { speedLabel } from "./live-speed-meter.ts";
import {
  SessionFeedTab,
  SessionPeopleTab,
  SessionSystemsTab,
  SessionTransitTab,
  SessionWeatherTab,
} from "./SessionActivityTabs.tsx";

export type SessionActivityTab = "feed" | "people" | "transit" | "weather" | "systems";

export interface SessionActivitySavedState {
  tab: SessionActivityTab;
  timeInput: string | null;
  scrollByTab: Partial<Record<SessionActivityTab, number>>;
  vehicleSearch: string;
}

const tabs: readonly [SessionActivityTab, string][] = [
  ["feed", "Feed"],
  ["people", "People"],
  ["transit", "Transit"],
  ["weather", "Weather"],
  ["systems", "Systems"],
];

export interface SessionActivitySidebarProps {
  project: Society;
  input: SessionInput | undefined;
  output: FrameReply | null;
  previousFrame?: FrameReply["frame"] | null | undefined;
  selectedId?: string | null | undefined;
  target: HTMLElement;
  failure: string;
  running: boolean;
  speed: number;
  /** The speed the clock really runs at, when slower than `speed`. */
  runningSpeed?: number | undefined;
  recording: boolean;
  weather: LiveWeather | undefined;
  minute: number | undefined;
  entries: readonly LogLine[];
  headingRef: React.RefObject<HTMLHeadingElement>;
  seekingLabel?: string;
  savedState?: React.RefObject<SessionActivitySavedState>;
  onToggleRun(): void;
  onSpeedChange(next: number): void;
  onSeekToMinute(targetMinute: number): void;
  onRestart(): void;
  onOpenSettings(): void;
  onDownload(): void;
  close(): void;
}

export function SessionActivitySidebar({
  project,
  input,
  output,
  previousFrame,
  selectedId,
  target,
  failure,
  running,
  speed,
  runningSpeed,
  recording,
  weather,
  minute,
  entries,
  headingRef,
  seekingLabel,
  savedState,
  onToggleRun,
  onSpeedChange,
  onSeekToMinute,
  onRestart,
  onOpenSettings,
  onDownload,
  close,
}: SessionActivitySidebarProps): React.JSX.Element {
  const [activeTab, setActiveTabState] = React.useState<SessionActivityTab>(() => savedState?.current?.tab ?? "feed");
  const [timeInput, setTimeInputState] = React.useState(() => savedState?.current?.timeInput ?? (minute !== undefined ? timeText(minute) : "12:00"));
  const [vehicleSearch, setVehicleSearchState] = React.useState(() => savedState?.current?.vehicleSearch ?? "");
  const initializedTime = React.useRef((savedState?.current?.timeInput ?? null) !== null || minute !== undefined);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const setActiveTab = (next: SessionActivityTab): void => {
    if (savedState?.current) {
      if (scrollRef.current) savedState.current.scrollByTab[activeTab] = scrollRef.current.scrollTop;
      savedState.current.tab = next;
    }
    setActiveTabState(next);
  };
  const setTimeInput = (next: string): void => {
    if (savedState?.current) savedState.current.timeInput = next;
    setTimeInputState(next);
  };
  const setVehicleSearch = (next: string): void => {
    if (savedState?.current) savedState.current.vehicleSearch = next;
    setVehicleSearchState(next);
  };
  React.useEffect(() => {
    if (!initializedTime.current && minute !== undefined) {
      initializedTime.current = true;
      setTimeInput(timeText(minute));
    }
  }, [minute]);
  React.useLayoutEffect(() => {
    if (!scrollRef.current || !savedState?.current) return;
    scrollRef.current.scrollTop = savedState.current.scrollByTab[activeTab] ?? 0;
  }, [activeTab, savedState]);
  const segments = speedSegments(speed);
  const parsedTime = parseTimeInput(timeInput);
  const getStateJson = React.useCallback((): string => {
    if (!output) return "{}";
    return JSON.stringify(buildLiveStateSnapshot({
      project,
      frame: output.frame,
      previousFrame,
      minute,
      speed,
      running,
      followingId: readFollowingId(target),
      selectedId,
    }), null, 2);
  }, [project, output, previousFrame, minute, speed, running, target, selectedId]);

  const subtitle = failure
    ? "Session issue"
    : output && input
      ? [minute !== undefined ? timeText(minute) : "", `Tick ${output.frame.tick + 1} of ${input.settings.ticks}`]
          .filter(Boolean)
          .join(" · ")
      : "Opening session…";

  return (
    <aside className="inspector live-activity-sidebar" role="region" aria-label="Session activity" data-tab={activeTab}>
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
          {output && (
            <CopyButton
              text={getStateJson}
              label="Copy state"
              className="activity-copy-btn"
              title="Copy live world and traffic state as JSON"
            />
          )}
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
        <div className="activity-toolbar" aria-label="Playback controls">
          <button
            type="button"
            className={"activity-play-btn" + (running && !failure ? " is-live" : "")}
            aria-label={running ? "Pause simulation" : "Play simulation"}
            title={running ? "Pause simulation" : "Play simulation"}
            onClick={onToggleRun}
          >
            <span className={"pov-dot" + (running && !failure ? " is-live" : "")} aria-hidden="true" />
            <span>{running && !failure ? "Live" : "Paused"}</span>
          </button>

          <div className="activity-speed-bar" role="radiogroup" aria-label="Playback speed">
            {segments.map((rate) => {
              const active = rate === speed, limited = active && runningSpeed !== undefined;
              return (
                <button
                  key={rate}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={active ? speedLabel(rate, runningSpeed) : formatSpeedOption(rate)}
                  title={active ? speedLabel(rate, runningSpeed) : formatSpeedOption(rate)}
                  className={"activity-speed-pill" + (active ? " is-active" : "") + (limited ? " is-limited" : "")}
                  onClick={() => onSpeedChange(rate)}
                >
                  {limited ? `${runningSpeed}×` : formatSpeedShort(rate)}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="icon-btn activity-reset-btn"
            aria-label="Restart session"
            title="Restart session"
            onClick={onRestart}
          >
            <Icon name="undo" />
          </button>
        </div>
      )}

      {output && input && (
        <div className="activity-time-jump" aria-label="Jump to time">
          <form
            className="activity-time-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (parsedTime !== undefined) onSeekToMinute(parsedTime);
            }}
          >
            <input
              type="time"
              className="activity-time-input"
              aria-label="Target time"
              value={timeInput}
              disabled={!!seekingLabel}
              onChange={(event) => setTimeInput(event.target.value)}
            />
            <button
              type="submit"
              className="activity-jump-btn"
              disabled={!!seekingLabel || parsedTime === undefined}
            >
              {seekingLabel ? "Jumping…" : "Jump"}
            </button>
          </form>

          <div className="activity-time-presets" role="group" aria-label="Quick time presets">
            {TIME_JUMP_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="activity-time-chip"
                title={preset.title}
                aria-label={preset.title}
                disabled={!!seekingLabel}
                onClick={() => {
                  setTimeInput(preset.label);
                  onSeekToMinute(preset.minute);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {seekingLabel && (
            <p className="activity-seeking-status" role="status" aria-live="polite">
              {seekingLabel}
            </p>
          )}
        </div>
      )}

      {output && input && (
        <div className="tabs activity-tabs" role="tablist" aria-label="Session sections">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              className={activeTab === id ? "current" : ""}
              onClick={() => setActiveTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div
        ref={scrollRef}
        className="activity-scroll"
        onScroll={(event) => {
          if (savedState?.current) savedState.current.scrollByTab[activeTab] = event.currentTarget.scrollTop;
        }}
      >
        {failure && <p className="activity-alert" role="alert">{failure}</p>}

        {output && input && (
          <>
            {activeTab === "feed" && (
              <SessionFeedTab entries={entries} warnings={output.warnings} />
            )}
            {activeTab === "people" && (
              <SessionPeopleTab project={project} input={input} output={output} />
            )}
            {activeTab === "transit" && (
              <SessionTransitTab project={project} input={input} output={output} target={target} search={vehicleSearch} onSearchChange={setVehicleSearch} />
            )}
            {activeTab === "weather" && (
              <SessionWeatherTab project={project} output={output} weather={weather} minute={minute} />
            )}
            {activeTab === "systems" && (
              <SessionSystemsTab
                project={project}
                input={input}
                output={output}
                running={running}
                speed={speed}
                runningSpeed={runningSpeed}
                weather={weather}
                getStateJson={getStateJson}
                onOpenSettings={onOpenSettings}
              />
            )}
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
            title="Record the current design from tick zero as JSONL; with agent minds running, a zip that adds their Daimon and Mneme records"
          >
            {recording ? "Recording…" : "Download session"}
          </button>
        </footer>
      )}
    </aside>
  );
}
