// The live session settings: seed, length, transport, decisions, travel, places, trips, daylight and weather.
// A section shows one connected system's part only. Applying writes a checked copy of the design and restarts the session.
import * as React from "react";
import { parseDocument } from "yaml";
import {
  DEFAULT_STREET_TICK, DEFAULT_CLIMATE_DAY, TRAVEL_MODES, climatePresets, daylightState, defaultForecast, forecastState, simulationSource, tickMinutes, type Forecast, type SimWorld, type Society,
} from "@noopolis/model";
import { streetTrafficSetting } from "../../simulation/catalog/index.ts";
import { MAX_WORLD_TICKS, type SessionInput } from "../../simulation/live/index.ts";
import { Field } from "@noopolis/ui/react";
import { applyWorldTransport, configureDaylight, configureWeather, readWorldTransport } from "../../simulation/world/index.ts";
import { PublicTransportFields, type ServicePatch } from "../shared/index.ts";
import { messageOf } from "./live-log.ts";

export type LiveSettingsSection = "engine" | "transit" | "daylight" | "weather";

export interface LiveSettingsProps { project: Society; input: SessionInput; section?: LiveSettingsSection; onSave(next: Society): Promise<void>; close(): void }

const placeName = (place: unknown, id: string): string =>
  typeof place === "object" && place !== null && "label" in place && typeof place.label === "string" && place.label ? place.label : id;

/** Whether a design has public transport or legacy rail to set in the session. */
export function hasTransitSettings(project: Society, input: SessionInput): boolean {
  const world = parseDocument(simulationSource(project)).toJS() as SimWorld;
  const services = readWorldTransport(project, { capacity: true });
  return services.buses.available || services.rail.available || services.buses.enabled || !!services.rail.mode
    || (project.liveSession?.publicTransport === undefined && !!streetTrafficSetting(project, world, input));
}

export function LiveSettings({ project, input, section, onSave, close }: LiveSettingsProps): React.JSX.Element {
  const shows = (part: LiveSettingsSection): boolean => !section || section === part;
  const [mode, setMode] = React.useState(project.liveSession?.mode || "scripted");
  // The Simfile is the project's own document, so its shape is a SimWorld.
  const world = React.useMemo(() => parseDocument(simulationSource(project)).toJS() as SimWorld, [project, input]);
  const sky = React.useMemo(() => forecastState(project, world), [project, world]);
  const lighting = daylightState(world, input.settings.startMinute);
  const [weather, setWeather] = React.useState(sky.mode);
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const config = sky.forecast || defaultForecast;
  const services = React.useMemo(() => readWorldTransport(project, { capacity: true }), [project, input]);
  const [serviceChanges, setServiceChanges] = React.useState<ServicePatch>({});
  const traffic = project.liveSession?.publicTransport === undefined && streetTrafficSetting(project, world, input);
  const routes = Object.entries(world.routes || {});
  const trips = project.people.flatMap(person => (person.trips || []).map(trip => ({ person, trip })));
  const [tripIndex, setTripIndex] = React.useState(0);
  const selected = trips[tripIndex];
  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const val = (name: string): string => String(form.get(name) ?? "").trim();
    try {
      setSaving(true);
      let next = structuredClone(project);
      const engine = shows("engine");
      if (engine) {
        const chance = mode === "weighted" ? Number(val("chance")) : project.liveSession?.chance ?? 70;
        const session = { ...next.liveSession, mode, chance };
        next.liveSession = session;
        // An empty length lets the session run until it is paused or reset.
        if (val("ticks")) session.ticks = Number(val("ticks"));
        else delete session.ticks;
        const anchors = Object.fromEntries(Object.keys(input.places).map(id => [id, val("anchor-" + id)]).filter(([, value]) => value));
        if (Object.keys(anchors).length) session.anchors = anchors;
        else delete session.anchors;
      }
      const doc = parseDocument(simulationSource(next));
      let changed = false;
      if (engine && val("seed") !== input.seed) { doc.setIn(["clock", "seed"], val("seed")); changed = true; }
      for (const [id, route] of engine ? routes : []) {
        const ticks = Number(val("route-" + id));
        if (ticks !== route.travel_ticks) { doc.setIn(["routes", id, "travel_ticks"], ticks); changed = true; }
        const transport = val("route-mode-" + id);
        if (transport !== (route.mode || "")) {
          if (transport) doc.setIn(["routes", id, "mode"], transport);
          else doc.deleteIn(["routes", id, "mode"]);
          changed = true;
        }
      }
      if (changed) {
        if (!next.worldFiles?.["Simfile"] && trips.length) doc.setIn(["clock", "sim_per_tick"], DEFAULT_STREET_TICK);
        next.worldFiles = { ...next.worldFiles, Simfile: doc.toString() };
      }
      if (engine && selected) {
        const trip = next.people.find(p => p.id === selected.person.id)?.trips?.find(t => t.id === selected.trip.id);
        if (trip) {
          trip.departure = val("departure");
          trip.minutes = Number(val("duration"));
          trip.mode = val("transport");
        }
      }
      if (shows("transit")) next = applyWorldTransport(next, serviceChanges);
      if (shows("transit") && (traffic === "on" || traffic === "off") && val("streetTraffic") !== traffic)
        (next.liveSession ??= {}).streetTraffic = val("streetTraffic") === "on";
      const forecast: Forecast | null = weather === "off" || weather === "native" ? null :
        weather === "climate" ? { mode: weather, preset: val("climate"), day: Number(val("climateDay")) } : { mode: weather,
          pattern: weather === "scripted" ? val("pattern").split(",").map(s => s.trim().toLowerCase()) : config.pattern,
          interval: Number(val("interval")), chance: weather === "weighted" ? Number(val("rain")) : config.chance };
      if (shows("daylight") && lighting !== "native" && val("daylight") !== lighting) configureDaylight(next, val("daylight") === "on");
      if (shows("weather") && weather !== "native" && JSON.stringify(forecast) !== JSON.stringify(sky.forecast || null)) configureWeather(next, forecast);
      if (engine) {
        const decisions: unknown = JSON.parse(val("decisions"));
        if (!Array.isArray(decisions) || !decisions.every(isRecord)) throw Error("Agent decisions must be a JSON list.");
        if (decisions.length || next.liveDecisions) next.liveDecisions = decisions;
      }
      await onSave(next);
      close();
    } catch (err) { setError(messageOf(err)); }
    finally { setSaving(false); }
  }
  return <form className="live-settings" data-section={section} onSubmit={save}>
    {shows("engine") && <><div className="live-fields"><label>Seed<input name="seed" required maxLength={160} defaultValue={input.seed} /></label>
      <Field title="Stop after (ticks)" name="ticks" type="number" min={1} max={MAX_WORLD_TICKS} step={1} placeholder="Never" maxLength={null} value={project.liveSession?.ticks} /></div>
    <small>Leave the length empty to keep the session running, day after day, until you pause or reset it. Each tick advances {world.clock.sim_per_tick || world.clock.tick} of simulated time. A full day is {Math.ceil(1440 / tickMinutes(world.clock)).toLocaleString()} ticks.</small></>}
    {shows("transit") && (services.buses.available || services.rail.available || services.buses.enabled || services.rail.mode) &&
      <fieldset className="public-transport-settings"><legend>Public transport</legend>
        <PublicTransportFields settings={services} patch={serviceChanges} update={patch => setServiceChanges(old => ({ ...old, ...patch }))} />
      </fieldset>}
    {shows("engine") && <><label>Agent decisions<select aria-label="Agent decisions" value={mode} onChange={e => setMode(e.target.value)}><option value="scripted">Follow the script</option><option value="weighted">Draw with probabilities</option></select></label>
    {mode === "weighted" && <label>Chance of taking each scripted action (%)<input name="chance" type="number" min="0" max="100" defaultValue={project.liveSession?.chance ?? 70} required /></label>}
    {!!routes.length && <details><summary>Travel times</summary>{routes.map(([id, route]) => {
      const title = (world.places?.[route.from]?.label || route.from) + " to " + (world.places?.[route.to]?.label || route.to);
      return <div className="live-fields" key={id}><label>{title} (ticks)
        <input name={"route-" + id} type="number" min="1" max="100000" defaultValue={route.travel_ticks} required /></label>
        <label>Transport for {title}<select name={"route-mode-" + id} defaultValue={route.mode || ""}>
          <option value="">Unspecified</option>
          {[...new Set([...TRAVEL_MODES.map(m => m.toLowerCase()), route.mode].filter((m): m is string => !!m))].map(m => <option value={m} key={m}>{m}</option>)}
        </select></label></div>;
    })}</details>}
    {!!Object.keys(input.places).length && <details><summary>Places in the scene</summary>
      {Object.entries(input.places).map(([id, place]) => <label key={id}>{placeName(place, id)}<select name={"anchor-" + id} defaultValue={project.liveSession?.anchors?.[id] || ""}>
        <option value="">Use place ID ({id})</option>{[...project.teams, ...(project.outdoorPlaces || [])].map(t => <option value={t.id} key={t.id}>{t.name}</option>)}</select></label>)}</details>}
    {selected && <details><summary>Daily trips</summary><label>Journey<select aria-label="Journey" value={tripIndex} onChange={e => setTripIndex(Number(e.target.value))}>{trips.map(({ person, trip }, i) =>
      <option key={person.id + trip.id} value={i}>{person.name} · {trip.from} to {trip.to}</option>)}</select></label>
      <div className="live-fields" key={tripIndex}><label>Departure<input name="departure" type="time" defaultValue={selected.trip.departure} required /></label>
        <label>Travel minutes<input name="duration" type="number" min="1" max="1440" defaultValue={selected.trip.minutes} required /></label>
        <label>Transport<select name="transport" defaultValue={selected.trip.mode}>
          {[...new Set([...TRAVEL_MODES, selected.trip.mode])].map(m => <option key={m}>{m}</option>)}
        </select></label></div></details>}</>}
    {shows("transit") && traffic && <details><summary>Legacy rail animation</summary>
      {traffic === "source" ? <p>Automated rail service is set in your Simfile.</p> : <label>Automated rail service
        <select name="streetTraffic" defaultValue={traffic}><option value="on">On</option><option value="off">Off</option></select>
      </label>}<small>This saved city can animate rail traffic without a passenger timetable.</small></details>}
    {shows("daylight") && (lighting === "native" ? <p>Daylight follows the custom variables in your Simfile.</p> : <label>Day and night
      <select name="daylight" aria-label="Day and night" defaultValue={lighting}><option value="on">Follow the local clock</option><option value="off">Off</option></select>
      {lighting === "on" && <small>Dawn starts at 05:00 and dusk at 17:00 local time.</small>}</label>)}
    {shows("weather") && <>{sky.mode === "native" ? <p>Weather follows the custom forecast in your Simfile.</p> : <label>Weather<select aria-label="Weather" value={weather} onChange={e => setWeather(e.target.value)}><option value="off">No forecast package</option><option value="climate">Climate</option><option value="scripted">Scripted forecast</option><option value="weighted">Weighted forecast</option></select></label>}
    {weather === "climate" && <><label>Climate<select name="climate" aria-label="Climate" defaultValue={String(config.preset ?? "temperate")}>
      {climatePresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select>
      <small>Fronts, showers, fog and wind drawn from the run seed and the season.</small></label>
      <label>Starting day of the year<input name="climateDay" type="number" min="0" max="364" defaultValue={Number(config.day ?? DEFAULT_CLIMATE_DAY)} required /><small>0 is 1 January.</small></label></>}
    {(weather === "scripted" || weather === "weighted") && <><label>Ticks between forecasts<input name="interval" type="number" min="1" max="1440" defaultValue={config.interval} required /></label>
      {weather === "scripted" ? <label>Forecast sequence<input name="pattern" defaultValue={(config.pattern ?? []).join(", ")} required /><small>Use sun, cloud, wind or rain, separated by commas.</small></label> :
        <label>Chance of rain per forecast (%)<input name="rain" type="number" min="0" max="100" defaultValue={config.chance} required /></label>}</>}
    </>}
    {shows("engine") && <details><summary>Agent script</summary><label>Additional decisions (JSON)<textarea name="decisions" rows={6} defaultValue={JSON.stringify(project.liveDecisions || [], null, 2)} /></label></details>}
    {error && <p role="alert">{error}</p>}
    <button className="button coral-action" type="submit" disabled={saving}>{saving ? "Checking…" : "Apply and restart"}</button>
  </form>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
