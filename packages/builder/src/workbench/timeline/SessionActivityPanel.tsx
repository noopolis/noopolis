// The clock's panel, grown upward from the clock inside the dock. Four views share it: Session activity (a header,
// one row of play, speed and the jump-to-time chip, then the Feed, People, Transit, Weather and Systems tabs),
// Session settings, the Law history and the Events console (every recorded event, filterable, ./events/).
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LiveWeather, SessionInput } from "../../simulation/live/index.ts";
import { Icon, PanelHeader, PanelTabs } from "@noopolis/ui/react";
import type { IconName } from "@noopolis/ui";
import { confirmChange, useTechnicalDetails } from "../shared/index.ts";
import { LawPanel, type LawEntry } from "./LawPanel.tsx";
import { LiveSettings } from "./LiveSettings.tsx";
import { dayCaption, tickCaption, timeText, type FrameReply, type LogLine } from "./live-log.ts";
import { formatSpeedOption, formatSpeedShort, speedSegments } from "./live-speed.ts";
import { speedLabel } from "./live-speed-meter.ts";
import type { MindRun } from "./mind-run.ts";
import type { ClockView } from "./LiveStripDock.tsx";
import { SessionFeedTab, SessionPeopleTab, SessionTransitTab, SessionWeatherTab } from "./SessionActivityTabs.tsx";
import type { SystemsPage } from "./systems-model.ts";
import { SessionSystemsTab } from "./SessionSystemsTab.tsx";
import { TimeJump } from "./TimeJump.tsx";
import { EventsConsole } from "./events/index.ts";
import type { ScannedTick } from "../../simulation/live/index.ts";

export type SessionActivityTab = "feed" | "people" | "transit" | "weather" | "systems";

export interface SessionActivitySavedState {
  tab: SessionActivityTab;
  scrollByTab: Partial<Record<SessionActivityTab, number>>;
  vehicleSearch: string;
  /** The Systems tab's page, so Apply and restart (which remounts the panel) returns to where the settings were. */
  systemsPage?: SystemsPage;
}

const tabs: readonly [SessionActivityTab, string][] = [
  ["feed", "Feed"], ["people", "People"], ["transit", "Transit"], ["weather", "Weather"], ["systems", "Systems"],
];

const heads: Readonly<Record<ClockView, { title: string; icon: IconName }>> = {
  activity: { title: "Session activity", icon: "clock" },
  settings: { title: "Session settings", icon: "settings" },
  laws: { title: "Law history", icon: "book" },
  events: { title: "Events", icon: "timeline" },
};

export interface SessionActivityPanelProps {
  view: ClockView;
  project: Society;
  input: SessionInput | undefined;
  output: FrameReply | null;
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
  laws: readonly LawEntry[];
  minds: MindRun;
  headingRef: React.RefObject<HTMLHeadingElement>;
  seekingLabel?: string;
  /** Why the last past moment picked could not be shown, else empty. */
  jumpNote?: string;
  savedState?: React.RefObject<SessionActivitySavedState>;
  onToggleRun(): void;
  onSpeedChange(next: number): void;
  onSeekToMinute(targetMinute: number): void;
  onRestart(): void;
  onDownload(): void;
  onSaveSettings(next: Society): Promise<void>;
  /** Recorded ticks after `tick`, for the Events console. */
  scan(tick: number, max: number): Promise<ScannedTick[]>;
  close(): void;
}

export function SessionActivityPanel(props: SessionActivityPanelProps): React.JSX.Element {
  const { view, project, input, output, failure, minute, headingRef, savedState, onRestart, close } = props;
  const [tab, setTab] = React.useState<SessionActivityTab>(() => savedState?.current?.tab ?? "feed");
  const head = heads[view];
  const technical = useTechnicalDetails();
  const subtitle = failure ? "Session issue"
    : view === "settings" ? "Applying restarts the session"
      : view === "events" ? "Everything the session recorded"
      : output && input ? [minute !== undefined ? timeText(minute) : "",
        technical ? tickCaption(output.frame.tick, input.settings) : dayCaption(output.frame.tick, input)].filter(Boolean).join(" · ")
        : "Opening session…";
  const reset = (): void => {
    confirmChange("Reset session?", "The session goes back to its start. Its progress so far will be lost.", "Reset session", onRestart);
  };
  return (
    <section className="live-panel" role="region" aria-label={head.title} data-view={view} data-tab={view === "activity" ? tab : undefined}>
      <PanelHeader className="live-panel-head" title={head.title} subtitle={subtitle} icon={head.icon} titleRef={headingRef}>
          {view === "activity" && output && input && (
            <button type="button" className="icon-btn activity-reset-btn" aria-label="Reset session" title="Reset session" onClick={reset}>
              <Icon name="reset" />
            </button>
          )}
          <button type="button" className="icon-btn" aria-label="Close session panel" title="Close" onClick={close}>
            <Icon name="x" />
          </button>
      </PanelHeader>
      {view === "activity" && <ActivityView {...props} activeTab={tab} onTab={setTab} />}
      {view === "settings" && (
        <div className="activity-scroll live-form">
          {failure && <p className="activity-alert" role="alert">{failure}</p>}
          {input && <LiveSettings project={project} input={input} onSave={props.onSaveSettings} close={close} />}
        </div>
      )}
      {view === "events" && <EventsConsole project={project} input={input} tick={output?.frame.tick} scan={props.scan} onSeekToMinute={props.onSeekToMinute} />}
      {view === "laws" && (
        <div className="activity-scroll live-form">
          {failure && <p className="activity-alert" role="alert">{failure}</p>}
          <LawPanel project={project} live={props.laws} tick={output?.frame.tick} />
        </div>
      )}
    </section>
  );
}

function ActivityView({
  project, input, output, target, failure, running, speed, runningSpeed, recording, weather, minute, entries, minds,
  seekingLabel, jumpNote, savedState, activeTab, onTab, onToggleRun, onSpeedChange, onSeekToMinute, onDownload, onSaveSettings,
}: SessionActivityPanelProps & { activeTab: SessionActivityTab; onTab(next: SessionActivityTab): void }): React.JSX.Element {
  const [vehicleSearch, setVehicleSearchState] = React.useState(() => savedState?.current?.vehicleSearch ?? "");
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const setActiveTab = (next: SessionActivityTab): void => {
    if (savedState?.current) {
      if (scrollRef.current) savedState.current.scrollByTab[activeTab] = scrollRef.current.scrollTop;
      savedState.current.tab = next;
    }
    onTab(next);
  };
  const setVehicleSearch = (next: string): void => {
    if (savedState?.current) savedState.current.vehicleSearch = next;
    setVehicleSearchState(next);
  };
  React.useLayoutEffect(() => {
    if (!scrollRef.current || !savedState?.current) return;
    scrollRef.current.scrollTop = savedState.current.scrollByTab[activeTab] ?? 0;
  }, [activeTab, savedState]);
  const live = running && !failure;
  return <>
    {output && input && (
      <div className="activity-toolbar" aria-label="Playback controls">
        <button type="button" className={"activity-play-btn" + (live ? " is-live" : "")}
          aria-label={running ? "Pause simulation" : "Play simulation"} title={running ? "Pause simulation" : "Play simulation"} onClick={onToggleRun}>
          <span className={"pov-dot" + (live ? " is-live" : "")} aria-hidden="true" />
          <span>{live ? "Live" : "Paused"}</span>
        </button>
        <div className="activity-speed-bar" role="radiogroup" aria-label="Playback speed">
          {speedSegments(speed).map((rate) => {
            const active = rate === speed, limited = active && runningSpeed !== undefined;
            const label = active ? speedLabel(rate, runningSpeed) : formatSpeedOption(rate);
            return (
              <button key={rate} type="button" role="radio" aria-checked={active} aria-label={label} title={label}
                className={"activity-speed-pill" + (active ? " is-active" : "") + (limited ? " is-limited" : "")} onClick={() => onSpeedChange(rate)}>
                {limited ? `${runningSpeed}×` : formatSpeedShort(rate)}
              </button>
            );
          })}
        </div>
        <TimeJump minute={minute} seekingLabel={seekingLabel} onSeek={onSeekToMinute} />
      </div>
    )}
    {(seekingLabel || jumpNote) && <p className="activity-seeking-status" role="status" aria-live="polite">{seekingLabel || jumpNote}</p>}
    {output && input && (
      <PanelTabs className="activity-tabs" tabs={tabs.map(([id, label]) => ({ id, label }))} current={activeTab} label="Session sections" onPick={setActiveTab} />
    )}
    <div ref={scrollRef} className="activity-scroll"
      onScroll={(event) => { if (savedState?.current) savedState.current.scrollByTab[activeTab] = event.currentTarget.scrollTop; }}>
      {failure && <p className="activity-alert" role="alert">{failure}</p>}
      {output && input && <>
        {activeTab === "feed" && <SessionFeedTab entries={entries} warnings={output.warnings} minds={minds} />}
        {activeTab === "people" && <SessionPeopleTab project={project} input={input} output={output} />}
        {activeTab === "transit" && <SessionTransitTab project={project} input={input} output={output} target={target} search={vehicleSearch} onSearchChange={setVehicleSearch} />}
        {activeTab === "weather" && <SessionWeatherTab project={project} output={output} weather={weather} minute={minute} />}
        {activeTab === "systems" && (
          <SessionSystemsTab project={project} input={input} output={output} running={running} speed={speed} runningSpeed={runningSpeed}
            weather={weather} recording={recording} onSaveSettings={onSaveSettings} onDownload={onDownload} saved={savedState} />
        )}
      </>}
    </div>
  </>;
}
