// Tab views for the clock's Session activity panel: Feed (with the minds' own lines), People, Transit and Weather.
// Systems is in SessionSystemsTab.tsx.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import type { FrameAgent, LiveWeather, SessionInput } from "../../simulation/live/index.ts";
import { Icon, SkyDial } from "@noopolis/ui/react";
import { skins } from "../../worlds/contract/index.ts";
import { FeedText, Portrait } from "../shared/index.ts";
import { timeText, weatherText, type FrameReply, type LogLine } from "./live-log.ts";
import { LiveTransit, LiveVehicles } from "./LiveVehicles.tsx";
import { thinkingText, type MindRun } from "./mind-run-state.ts";
import { SessionEconomyStrip } from "./SessionEconomyStrip.tsx";

const placeLabel = (input: SessionInput, project: Society, id: string | undefined): string => {
  if (!id) return "Unknown";
  const raw = input.places[id];
  if (typeof raw === "object" && raw !== null && "label" in raw && typeof raw.label === "string" && raw.label) return raw.label;
  const team = project.teams.find((t) => t.id === id);
  if (team) return team.name;
  const outdoor = project.outdoorPlaces?.find((p) => p.id === id);
  if (outdoor) return outdoor.name;
  return id;
};

const compassOf = (degrees: number): string => {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
  return dirs[Math.round((((degrees % 360) + 360) % 360) / 45) % 8] ?? "N";
};

const agentStatus = (agent: FrameAgent | undefined, input: SessionInput, project: Society): { text: string; travelling: boolean } => {
  if (!agent) return { text: "Idle", travelling: false };
  if (agent.to) {
    const dest = placeLabel(input, project, agent.to);
    const pct = typeof agent.progress === "number" ? ` · ${Math.round(agent.progress * 100)}%` : "";
    const mode = agent.service ? "Transit" : agent.mode === "car" || agent.mode === "cart" ? "Driving" : "Walking";
    return { text: `${mode} to ${dest}${pct}`, travelling: true };
  }
  if (agent.place) {
    const where = placeLabel(input, project, agent.place);
    return { text: agent.offstage ? `${where} (offstage)` : `At ${where}`, travelling: false };
  }
  return { text: "Active", travelling: false };
};

export interface SessionFeedTabProps {
  entries: readonly LogLine[];
  warnings: readonly string[];
  /** What the agents' minds did and said, newest last. */
  minds?: MindRun | undefined;
}

// Notes the minds send as they work, which the Minds section says otherwise (who is thinking) or not at all.
const ROUTINE_NOTES = new Set(["started", "stopped", "thinking", "thought"]);

export function SessionFeedTab({ entries, warnings, minds }: SessionFeedTabProps): React.JSX.Element {
  // The crowd (drivers, commuters) stays out of the Feed until asked for, so the cast's lines stay in view.
  const [showCrowd, setShowCrowd] = React.useState(false);
  const crowd = entries.filter((e) => e.crowd).length;
  const recent = (showCrowd ? entries : entries.filter((e) => !e.crowd)).slice(-60).reverse();
  const thinking = minds ? thinkingText(minds.thinking) : "";
  return (
    <div className="activity-tab-body">
      {minds?.phase && (
        <section className="activity-section" aria-label="Minds" data-mind-log data-mind-note={minds.warning || minds.note}>
          <div className="activity-section-head">
            <h3 className="t-caption activity-section-title">Minds</h3>
            <span className="activity-count">{minds.lines.length}</span>
          </div>
          {minds.warning && <p className="activity-mind-note" data-mind-warning>{minds.warning}</p>}
          {minds.note && !ROUTINE_NOTES.has(minds.note) && <p className="activity-mind-note">{minds.note}</p>}
          {thinking && <p className="activity-mind-note" data-mind-thinking>{thinking}</p>}
          <ul className="live-log mind-run-log" data-mind-lines>
            {[...minds.lines].reverse().map((line, i) => (
              <li key={minds.lines.length - i} data-kind={line.kind}>
                <span className="activity-log-time">{line.time ?? ""}</span><b>{line.agent}</b><p>{line.text}</p>
              </li>
            ))}
          </ul>
          {!minds.lines.length && <p className="pov-empty">{minds.phase === "running" ? "The minds are waking." : "Play the session to wake the minds."}</p>}
        </section>
      )}
      {warnings.length > 0 && (
        <section className="activity-section" aria-label="World notes">
          <div className="activity-section-head">
            <h3 className="t-caption activity-section-title">World notes</h3>
            <span className="activity-count">{warnings.length}</span>
          </div>
          <ul className="activity-notes-list">
            {warnings.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
        </section>
      )}
      <section className="activity-section" aria-label="Activity feed">
        <div className="activity-section-head">
          <h3 className="t-caption activity-section-title">Chronological feed</h3>
          <span className="activity-count">{entries.length - (showCrowd ? 0 : crowd)}</span>
          {crowd > 0 && (
            <button type="button" className="activity-crowd-toggle" aria-pressed={showCrowd} onClick={() => setShowCrowd((on) => !on)}>
              {showCrowd ? "Hide crowd" : "Show crowd (" + crowd + ")"}
            </button>
          )}
        </div>
        {recent.length > 0 ? (
          <ol className="live-log">
            {recent.map((e, i) => (
              <li key={`${e.tick}-${i}`}>
                <span className="activity-log-time" title={`Tick ${e.tick}`}>
                  {e.time ?? `T${e.tick}`}
                </span>
                <p><FeedText parts={e.parts} /></p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="pov-empty" role="status">No session events recorded yet.</p>
        )}
      </section>
    </div>
  );
}

export interface SessionPeopleTabProps { project: Society; input: SessionInput; output: FrameReply }

export function SessionPeopleTab({ project, input, output }: SessionPeopleTabProps): React.JSX.Element {
  const byId = new Map<string, FrameAgent>();
  for (const agent of output.frame.agents) byId.set(agent.id, agent);
  const rows = project.people.map((person: Person) => ({ person, ...agentStatus(byId.get(person.id), input, project) }));
  const travelling = rows.filter((r) => r.travelling).length;
  const inPlace = rows.length - travelling;

  return (
    <div className="activity-tab-body">
      <dl className="activity-summary-strip" aria-label="Population summary">
        <div className="stat-tile">
          <dt>Travelling</dt>
          <dd>{travelling}</dd>
        </div>
        <div className="stat-tile">
          <dt>In place</dt>
          <dd>{inPlace}</dd>
        </div>
        <div className="stat-tile">
          <dt>Total</dt>
          <dd>{rows.length}</dd>
        </div>
      </dl>

      <SessionEconomyStrip economy={output.frame.economy} />

      <section className="activity-section" aria-label="Agents">
        <div className="activity-section-head">
          <h3 className="t-caption activity-section-title">Agents</h3>
          <span className="activity-count">{rows.length}</span>
        </div>
        {rows.length > 0 ? (
          <ul className="activity-flat-list">
            {rows.map(({ person, text, travelling: moving }) => {
              const vital = output.frame.vitals?.[person.id];
              const vitalText = vital ? (vital.budget !== undefined ? `${Math.round(vital.budget)} cr` : `${Math.round(vital.mood)}%`) : null;
              const vitalTitle = vital
                ? `Energy ${Math.round(vital.energy)}% · Hunger ${Math.round(vital.hunger)}% · Social ${Math.round(vital.social)}% · Mood ${Math.round(vital.mood)}%`
                : undefined;
              return (
                <li key={person.id}>
                  <button
                    type="button"
                    className="activity-person-row"
                    data-action="follow-agent"
                    data-id={person.id}
                    data-mention-label={person.name}
                    aria-label={`Inspect ${person.name}`}
                  >
                    <span className="activity-person-avatar"><Portrait agent={person} society={project} /></span>
                    <span className="activity-person-meta">
                      <strong className="t-clip">{person.name}</strong>
                      <small className="t-clip">
                        <span className={"activity-state-dot" + (moving ? " is-moving" : "")} aria-hidden="true" />
                        {text}
                      </small>
                    </span>
                    {vitalText && <span className="activity-person-vital" title={vitalTitle}>{vitalText}</span>}
                    <Icon name="right" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="pov-empty" role="status">No agents in this society yet.</p>
        )}
      </section>
    </div>
  );
}

export interface SessionTransitTabProps {
  project: Society;
  input: SessionInput;
  output: FrameReply;
  target: HTMLElement;
  search?: string;
  onSearchChange?(value: string): void;
}

export function SessionTransitTab({ project, input, output, target, search, onSearchChange }: SessionTransitTabProps): React.JSX.Element {
  const bodies = output.frame.vehicles ?? [];
  const serviceCount = bodies.filter((b) => b.service).length;
  const privateCount = bodies.filter((b) => b.driver && !b.service).length;
  const stopGroups = Object.entries(input.transitStops ?? {});
  const totalStops = stopGroups.reduce((sum, [, stops]) => sum + Object.keys(stops).length, 0);

  return (
    <div className="activity-tab-body">
      <dl className="activity-summary-strip" aria-label="Transit summary">
        <div className="stat-tile">
          <dt>Transit</dt>
          <dd>{serviceCount}</dd>
        </div>
        <div className="stat-tile">
          <dt>Vehicles</dt>
          <dd>{privateCount}</dd>
        </div>
        <div className="stat-tile">
          <dt>Stops</dt>
          <dd>{totalStops}</dd>
        </div>
      </dl>

      <LiveTransit frame={output.frame} stops={input.transitStops} lines={input.settings.transitLines} minutesPerTick={input.minutesPerTick} />
      <LiveVehicles project={project} input={input} target={target} frame={output.frame} search={search} onSearchChange={onSearchChange} />

      {serviceCount === 0 && privateCount === 0 && (
        <p className="pov-empty" role="status">No active buses, trains, or vehicles in this world.</p>
      )}
    </div>
  );
}

export interface SessionWeatherTabProps {
  project: Society;
  output: FrameReply;
  weather: LiveWeather | undefined;
  minute: number | undefined;
}

export function SessionWeatherTab({ project, output, weather, minute }: SessionWeatherTabProps): React.JSX.Element {
  const daylight = output.frame.daylight;
  const phase = daylight?.phase;
  const phaseLabel = phase ? (phase[0] ?? "").toUpperCase() + phase.slice(1) : "Day";
  const condition = weather ? weatherText(weather, phase) : "Clear";
  const face = skins.resolve(project).artSet === "roman" ? "sundial" : "dial";

  if (!weather && !daylight) {
    return (
      <div className="activity-tab-body">
        <p className="pov-empty" role="status">Weather and daylight simulation are off for this world.</p>
      </div>
    );
  }

  const metrics: { key: string; label: string; pct: number }[] = weather
    ? [
        { key: "sun", label: "Sun", pct: Math.round(weather.sun * 100) },
        { key: "cloud", label: "Cloud cover", pct: Math.round(weather.cloud * 100) },
        { key: "rain", label: "Rain", pct: Math.round(weather.rain * 100) },
        { key: "wet", label: "Wet ground", pct: Math.round(weather.wet * 100) },
        { key: "wind", label: "Wind", pct: Math.round(weather.wind * 100) },
      ]
    : [];

  return (
    <div className="activity-tab-body">
      <section className="activity-weather-hero" aria-label="Current atmosphere">
        {minute !== undefined && (
          <SkyDial
            face={face}
            state={{ minute, cloud: weather?.cloud ?? 0, rain: weather?.rain ?? 0, wind: weather?.wind ?? 0 }}
          />
        )}
        <div className="activity-weather-title">
          <strong>{condition}</strong>
          <span>
            {minute !== undefined ? timeText(minute) : "Live"}
            {phase ? ` · ${phaseLabel}` : ""}
            {daylight ? ` · ${Math.round(daylight.light * 100)}% daylight` : ""}
          </span>
        </div>
      </section>

      {weather && (
        <section className="activity-section" aria-label="Atmosphere readings">
          <h3 className="t-caption activity-section-title">Atmosphere</h3>
          <dl className="live-conditions">
            {metrics.map((m) => (
              <div key={m.key} className="stat-tile">
                <dt>{m.label}</dt>
                <dd>{m.pct}%</dd>
              </div>
            ))}
            <div className="stat-tile">
              <dt>Wind dir</dt>
              <dd>{Math.round(weather.direction)}° {compassOf(weather.direction)}</dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
}
