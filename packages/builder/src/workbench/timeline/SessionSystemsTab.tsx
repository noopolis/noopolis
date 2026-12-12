// The Systems tab of the clock panel: each connected system with its state. Clicking one opens its settings in
// place: the session's own fields for the engine, weather, daylight and transit, and links to the editors that own
// Moltnet rooms and agent memory. The session download sits at the end.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LiveWeather, SessionInput } from "../../simulation/live/index.ts";
import { Icon } from "@noopolis/ui/react";
import { useTechnicalDetails } from "../shared/index.ts";
import { dayCaption, tickCaption, weatherText, type FrameReply } from "./live-log.ts";
import { speedLabel } from "./live-speed-meter.ts";
import { hasTransitSettings, LiveSettings, type LiveSettingsSection } from "./LiveSettings.tsx";

export interface SessionSystemsTabProps {
  project: Society;
  input: SessionInput;
  output: FrameReply;
  running: boolean;
  speed: number;
  runningSpeed?: number | undefined;
  weather: LiveWeather | undefined;
  recording: boolean;
  onSaveSettings(next: Society): Promise<void>;
  onDownload(): void;
}

const formatTickStep = (minutesPerTick: number | undefined): string => {
  if (typeof minutesPerTick !== "number" || !Number.isFinite(minutesPerTick) || minutesPerTick <= 0) return "1s / tick";
  if (minutesPerTick < 1) return `${Math.round(minutesPerTick * 60)}s / tick`;
  return `${minutesPerTick}m / tick`;
};

interface Row { id: string; name: string; active: boolean; detail: string; settings?: React.ReactNode }

export function SessionSystemsTab({
  project, input, output, running, speed, runningSpeed, weather, recording, onSaveSettings, onDownload,
}: SessionSystemsTabProps): React.JSX.Element {
  const [open, setOpen] = React.useState("");
  const bodies = output.frame.vehicles ?? [];
  const pendingScene = !!input.settings.sceneDesign && !output.done;
  const transitActive = bodies.length > 0 || Boolean(input.settings.publicTransport?.buses?.count || input.settings.publicTransport?.rail);
  const daylight = output.frame.daylight;
  const rooms = [...(project.networks ?? []).map((network) => ({ team: "", network })),
    ...project.teams.flatMap((team) => (team.networks ?? []).map((network) => ({ team: team.id, network })))];
  const roomCount = rooms.reduce((sum, { network }) => sum + (network.rooms?.length ?? 0), 0);
  const remembering = project.people.filter((p) => Boolean(p.mnemeId || p.memory?.length));
  const section = (part: LiveSettingsSection): React.ReactNode =>
    <LiveSettings project={project} input={input} section={part} onSave={onSaveSettings} close={() => setOpen("")} />;
  const technical = useTechnicalDetails();
  const day = dayCaption(output.frame.tick, input);
  const owners = [...new Set(rooms.map(({ team }) => team).filter(Boolean))];
  const systems: Row[] = [
    { id: "simfile", name: "Simulation", active: !output.done, settings: section("engine"),
      detail: technical ? `${input.settings.world} · ${tickCaption(output.frame.tick, input.settings)}` : [day, output.done ? "Finished" : running ? "Running" : "Paused"].filter(Boolean).join(" · ") },
    { id: "clock", name: "Clock speed", active: running && !output.done,
      detail: technical ? `${formatTickStep(input.minutesPerTick)} · ${speedLabel(speed, runningSpeed)}` : speedLabel(speed, runningSpeed) },
    { id: "weather", name: "Weather", active: Boolean(weather), detail: weather ? `${weatherText(weather, daylight?.phase)} · ${Math.round(weather.wind * 100)}% wind` : "Off", settings: section("weather") },
    { id: "daylight", name: "Daylight cycle", active: Boolean(daylight), detail: daylight ? `${daylight.phase.charAt(0).toUpperCase() + daylight.phase.slice(1)} · ${Math.round(daylight.light * 100)}% light` : "Off", settings: section("daylight") },
    { id: "transit", name: "Public transport", active: transitActive, detail: transitActive ? `${bodies.length} active vehicle${bodies.length === 1 ? "" : "s"}` : "Off",
      ...(hasTransitSettings(project, input) ? { settings: section("transit") } : {}) },
    { id: "moltnet", name: technical ? "Moltnet rooms" : "Chat rooms", active: rooms.length > 0, detail: roomCount ? `${roomCount} room${roomCount === 1 ? "" : "s"}` : rooms.length ? `${rooms.length} network${rooms.length === 1 ? "" : "s"}` : "None configured",
      ...(owners.length ? { settings: <EditorLinks note="Rooms are set on the group that owns them." ids={owners} project={project} /> } : {}) },
    { id: "mneme", name: technical ? "Memory (Mneme)" : "Agent memory", active: remembering.length > 0, detail: remembering.length ? `${remembering.length} agent${remembering.length === 1 ? "" : "s"} linked` : "Standby",
      ...(remembering.length ? { settings: <EditorLinks note="Memory is set in each agent's Mind tab." ids={remembering.map((p) => p.id)} project={project} tab="memory" /> } : {}) },
  ];
  return (
    <div className="activity-tab-body">
      <section className="activity-section" aria-label="Simulation systems">
        <div className="activity-section-head">
          <h3 className="t-caption activity-section-title">Connected systems</h3>
          <span className="activity-count">{systems.filter((s) => s.active).length}/{systems.length}</span>
        </div>
        <ul className="activity-system-list">
          {systems.map((sys) => {
            const expanded = open === sys.id;
            const body = <>
              <span className={"pov-dot" + (sys.active ? " is-live" : "")} aria-hidden="true" />
              <span className="activity-system-meta"><strong>{sys.name}</strong><small>{sys.detail}</small></span>
              <span className={"activity-system-state" + (sys.active ? " is-on" : "")}>{sys.active ? "Active" : "Off"}</span>
            </>;
            return (
              <li key={sys.id} className="activity-system-item" data-system={sys.id} data-open={expanded || undefined}>
                {sys.settings ? (
                  <button type="button" className="activity-system-row" aria-expanded={expanded} title={"Set up " + sys.name.toLowerCase()}
                    onClick={() => setOpen(expanded ? "" : sys.id)}>
                    {body}<Icon name="down" />
                  </button>
                ) : <div className="activity-system-row">{body}</div>}
                {expanded && <div className="activity-system-settings live-form" role="group" aria-label={sys.name + " settings"}>{sys.settings}</div>}
              </li>
            );
          })}
        </ul>
      </section>
      <div className="activity-systems-actions">
        <button className="button outline" type="button" disabled={recording || pendingScene} onClick={onDownload}
          title={pendingScene ? "Finish the simulation to download its run" : input.settings.sceneDesign ? "Save the observed run, input tape and probe evidence" : technical ? "Record the current design from tick zero as JSONL; with agent minds running, a zip that adds their Daimon and Mneme records" : "Save a recording of this session from the start, with what each thinking agent did and remembered"}>
          <Icon name="export" /><span>{recording ? "Recording…" : "Download session"}</span>
        </button>
      </div>
    </div>
  );
}

// Links to the editors that own a system's settings: a group's rooms, an agent's memory.
function EditorLinks({ note, ids, project, tab }: { note: string; ids: readonly string[]; project: Society; tab?: string }): React.JSX.Element {
  const name = (id: string): string => project.teams.find((t) => t.id === id)?.name ?? project.people.find((p) => p.id === id)?.name ?? id;
  return (
    <div className="activity-editor-links">
      <p>{note}</p>
      <ul>
        {ids.map((id) => (
          <li key={id}>
            <button type="button" className="activity-actor-link" data-action="select" data-id={id} data-tab={tab}>{name(id)}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
