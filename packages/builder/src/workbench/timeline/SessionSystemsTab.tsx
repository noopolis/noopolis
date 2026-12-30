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
import { interventionRows, roleSummaries, serviceRows, type InterventionRow, type ServiceRow, type SystemsPage } from "./systems-model.ts";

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
  /** Where the page is kept between mounts: the panel's saved state. */
  saved?: { current: { systemsPage?: SystemsPage } | null } | undefined;
}

const formatTickStep = (minutesPerTick: number | undefined): string => {
  if (typeof minutesPerTick !== "number" || !Number.isFinite(minutesPerTick) || minutesPerTick <= 0) return "1s / tick";
  if (minutesPerTick < 1) return `${Math.round(minutesPerTick * 60)}s / tick`;
  return `${minutesPerTick}m / tick`;
};

interface Row extends Omit<ServiceRow, "configurable"> { settings?: React.ReactNode }

const ROLE_ICON = { instruments: "vitals", services: "layers", interventions: "edit" } as const;
const PAGE_TITLE = { services: "Services", interventions: "Interventions" } as const;
const MAP = ".map-panel";

/** The Measure tool's instrument library, which the world pane opens on this window event. */
const openLibrary = (): void => { window.dispatchEvent(new CustomEvent("noopolis:open-measure", { detail: { view: "library" } })); };

/** Presses a control the world pane owns, found from the Session activity panel. True when it was there. */
function pressInWorld(from: Element | null, selector: string): boolean {
  const target = from?.closest(MAP)?.querySelector<HTMLElement>(selector) ?? document.querySelector<HTMLElement>(MAP + " " + selector);
  target?.click();
  return !!target;
}

export function SessionSystemsTab({
  project, input, output, running, speed, runningSpeed, weather, recording, onSaveSettings, onDownload, saved,
}: SessionSystemsTabProps): React.JSX.Element {
  const [open, setOpen] = React.useState("");
  const [page, setPage] = React.useState<SystemsPage>(saved?.current?.systemsPage ?? "overview");
  const root = React.useRef<HTMLDivElement>(null);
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
    ...(input.settings.vehiclesByHour ? [{
      id: "traffic", name: "Road traffic", active: Boolean(project.liveSession?.accidents),
      detail: project.liveSession?.accidents ? "Accidents · On" : "Accidents · Off",
      settings: section("traffic"),
    }] : []),
    { id: "moltnet", name: technical ? "Moltnet rooms" : "Chat rooms", active: rooms.length > 0, detail: roomCount ? `${roomCount} room${roomCount === 1 ? "" : "s"}` : rooms.length ? `${rooms.length} network${rooms.length === 1 ? "" : "s"}` : "None configured",
      ...(owners.length ? { settings: <EditorLinks note="Rooms are set on the group that owns them." ids={owners} project={project} /> } : {}) },
    { id: "mneme", name: technical ? "Memory (Mneme)" : "Agent memory", active: remembering.length > 0, detail: remembering.length ? `${remembering.length} agent${remembering.length === 1 ? "" : "s"} linked` : "Standby",
      ...(remembering.length ? { settings: <EditorLinks note="Memory is set in each agent's Mind tab." ids={remembering.map((p) => p.id)} project={project} tab="memory" /> } : {}) },
  ];
  const services = serviceRows(systems.map((row) => ({ ...row, configurable: !!row.settings })));
  const street = typeof document !== "undefined" && !!document.querySelector(MAP + " .city-intervene-toggle");
  const interventions = interventionRows(street);
  const go = (next: SystemsPage): void => {
    setOpen("");
    setPage(next);
    if (saved?.current) saved.current.systemsPage = next;
  };
  const row = (sys: Row): React.JSX.Element => {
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
  };
  const intervene = (item: InterventionRow): void => {
    if (item.unavailable) return;
    pressInWorld(root.current, item.id === "edit-street" ? ".city-intervene-toggle" : '[data-action="world-mode"][data-id="edit"]');
  };
  return (
    <div ref={root} className="activity-tab-body v33-systems" data-systems-page={page}>
      {page === "overview" ? <>
        <section className="activity-section" aria-label="Choose a tool">
          <div className="activity-section-head"><h3 className="t-caption activity-section-title">Choose a tool</h3><span className="activity-count">Three separate roles</span></div>
          <ul className="activity-system-list v33-system-roles">
            {roleSummaries(services, interventions).map((role) => (
              <li key={role.id} className="activity-system-item">
                <button type="button" className="activity-system-row v33-system-role" data-role={role.id}
                  onClick={() => role.id === "instruments" ? openLibrary() : go(role.id)}>
                  <Icon name={ROLE_ICON[role.id]} />
                  <span className="activity-system-meta"><strong>{role.name}</strong><small>{role.audience} · {role.detail}</small></span>
                  <Icon name="right" />
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className="activity-section" aria-label="Simulation">
          <div className="activity-section-head"><h3 className="t-caption activity-section-title">Session</h3></div>
          <ul className="activity-system-list">{systems.filter((sys) => sys.id === "simfile" || sys.id === "clock").map(row)}</ul>
        </section>
        <div className="activity-systems-actions">
          <button className="button outline" type="button" disabled={recording || pendingScene} onClick={onDownload}
            title={pendingScene ? "Finish the simulation to download its run" : input.settings.sceneDesign ? "Save the observed run, input tape and probe evidence" : technical ? "Save the session from tick zero as a zip with playback and agent records" : "Save a recording of this session from the start, with what each thinking agent did and remembered"}>
            <Icon name="export" /><span>{recording ? "Recording…" : "Download session"}</span>
          </button>
        </div>
      </> : <>
        <button type="button" className="v33-systems-back" data-systems-back onClick={() => go("overview")}><Icon name="left" />All systems</button>
        <section className="activity-section" aria-label={PAGE_TITLE[page]}>
          <div className="activity-section-head">
            <h3 className="t-caption activity-section-title">{PAGE_TITLE[page]}</h3>
            {page === "services" && <span className="activity-count">{services.filter((s) => s.active).length}/{services.length}</span>}
          </div>
          {page === "services"
            ? <ul className="activity-system-list">{systems.filter((sys) => services.some((s) => s.id === sys.id)).map(row)}</ul>
            : <ul className="activity-system-list">{interventions.map((item) => (
              <li key={item.id} className="activity-system-item">
                <button type="button" className="activity-system-row" data-intervention={item.id} disabled={!!item.unavailable} onClick={() => intervene(item)}>
                  <span className="activity-system-meta"><strong>{item.name}</strong><small>{item.unavailable ?? item.detail}</small></span>
                  <Icon name="right" />
                </button>
              </li>))}</ul>}
        </section>
      </>}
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
