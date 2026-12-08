// Compact bottom-right playback dock (.live-dock) with play/pause, sky dial, timeline toggle, laws and settings popover.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LiveWeather, SessionInput } from "../../simulation/live/index.ts";
import { SkyDial } from "../../ui/components.ts";
import { LoadProgress } from "../shared/index.ts";
import { LawPanel, type LawEntry } from "./LawPanel.tsx";
import { LiveSettings } from "./LiveSettings.tsx";
import { timeText, type FrameReply } from "./live-log.ts";

export interface LiveStripDockProps {
  project: Society;
  input: SessionInput | undefined;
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
  panel: "" | "settings" | "laws";
  showActivity: boolean;
  timelineOpen: boolean;
  laws: readonly LawEntry[];
  triggerRef: React.RefObject<HTMLButtonElement>;
  settingsTriggerRef: React.RefObject<HTMLButtonElement>;
  headingRef: React.RefObject<HTMLHeadingElement>;
  onToggleRun(): void;
  onToggleActivity(): void;
  onExpandTimeline(): void;
  onTogglePanel(next: "settings" | "laws"): void;
  onClosePanel(): void;
  onSaveSettings(next: Society): Promise<void>;
}

const titles: Readonly<Record<string, string>> = { settings: "Session settings", laws: "Law history", mind: "Mind run" };

export function LiveStripDock({
  project,
  input,
  output,
  failure,
  stepping,
  compiling,
  running,
  speed,
  runningSpeed,
  stepMs,
  minute,
  sky,
  weather,
  face,
  panel,
  showActivity,
  timelineOpen,
  laws,
  triggerRef,
  settingsTriggerRef,
  headingRef,
  onToggleRun,
  onToggleActivity,
  onExpandTimeline,
  onTogglePanel,
  onClosePanel,
  onSaveSettings,
}: LiveStripDockProps): React.JSX.Element {
  const [Mind, setMind] = React.useState<React.ComponentType<{ projectId: string; cityTick: number; people: readonly { id: string; name: string }[] }> | null>(null);
  const [mindOpen, setMindOpen] = React.useState(false);
  React.useEffect(() => { if (panel) setMindOpen(false); }, [panel]);
  function toggleMind(): void {
    if (mindOpen) { setMindOpen(false); return; }
    onClosePanel();
    setMindOpen(true);
    if (!Mind) void import("./MindRunPanel.tsx").then((mod) => setMind(() => mod.MindRunPanel));
  }
  return (
    <div
      className="live-dock"
      aria-label="Live simulation"
      aria-busy={stepping || compiling}
      data-live-tick={output?.frame.tick}
      data-live-loop={output?.frame.loop}
      data-live-speed={speed}
      data-live-speed-running={runningSpeed ?? speed}
      data-live-step-ms={Math.round(stepMs)}
    >
      <div className="live-strip" hidden={timelineOpen}>
        {!failure && (
          <button
            type="button"
            className="live-play"
            aria-label={running ? "Pause live simulation" : "Play live simulation"}
            onClick={onToggleRun}
          >
            <span aria-hidden="true">{running ? "Ⅱ" : "▶"}</span>
          </button>
        )}
        <button
          type="button"
          ref={triggerRef}
          aria-label="Show session activity"
          aria-expanded={showActivity}
          onClick={onToggleActivity}
        >
          {minute !== undefined && !failure ? (
            <SkyDial face={face} state={{ minute, cloud: weather?.cloud ?? 0, rain: weather?.rain ?? 0, wind: weather?.wind ?? 0 }} />
          ) : (
            !output && !failure && <span className="sky-dial sky-dial-pending" aria-hidden="true" />
          )}
          <span className="live-clock">
            <span className="live-time">
              <span className={"live-dot" + (running && !failure ? " on" : "")} />
              {failure ? "Session issue" : minute !== undefined ? timeText(minute) : "Opening"}
            </span>
            {(sky || (!output && !failure)) && <span className="live-sky">{sky || "\u00A0"}</span>}
          </span>
        </button>
        {!failure && (
          <button
            type="button"
            className="live-timeline-toggle"
            aria-label="Expand timeline"
            aria-expanded={timelineOpen}
            onClick={onExpandTimeline}
          >
            Timeline
          </button>
        )}
        {project.civics && (
          <button
            type="button"
            className="live-laws"
            aria-label="Show law history"
            aria-expanded={panel === "laws"}
            onClick={() => onTogglePanel("laws")}
          >
            Laws
          </button>
        )}
        <button
          type="button"
          className="live-mind"
          aria-label="Open mind run"
          aria-expanded={mindOpen}
          onClick={toggleMind}
        >
          Mind
        </button>
        <button
          type="button"
          ref={settingsTriggerRef}
          aria-label="Edit live session"
          aria-expanded={panel === "settings"}
          onClick={() => onTogglePanel("settings")}
        >
          Session
        </button>
      </div>
      {panel && (
        <section className="live-popover" role="region" aria-label={titles[panel] ?? panel}>
          <header>
            <h2 tabIndex={-1} ref={headingRef}>{titles[panel]}</h2>
            <button type="button" aria-label="Close session panel" onClick={onClosePanel}>×</button>
          </header>
          {failure && <p role="alert">{failure}</p>}
          {panel === "laws" && <LawPanel project={project} live={laws} tick={output?.frame.tick} />}
          {panel === "settings" && input && <LiveSettings project={project} input={input} onSave={onSaveSettings} close={onClosePanel} />}
        </section>
      )}
      {mindOpen && Mind && (
        <section className="live-popover" role="region" aria-label="Mind run">
          <header>
            <h2>Mind run</h2>
            <button type="button" aria-label="Close mind run" onClick={() => setMindOpen(false)}>×</button>
          </header>
          <Mind projectId={project.id} cityTick={output?.frame.tick ?? 0} people={project.people} />
        </section>
      )}
      {!panel && !mindOpen && !showActivity && !timelineOpen && <LoadProgress />}
    </div>
  );
}
