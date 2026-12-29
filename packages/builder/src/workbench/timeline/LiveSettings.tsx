// The live session settings: seed, length, transport, decisions, travel, places, trips, daylight and weather.
// A section shows one connected system's part only. Applying writes a checked copy of the design and restarts the session.
import * as React from "react";
import { parseDocument } from "yaml";
import {
  DEFAULT_STREET_TICK, DEFAULT_CLIMATE_DAY, TRAVEL_MODES, climatePresets, daylightState, defaultForecast, forecastState, simulatedForecast, simulationSource, tickMinutes, type Forecast, type SimWorld, type Society,
} from "@noopolis/model";
import { streetTrafficSetting } from "../../simulation/catalog/index.ts";
import { MAX_WORLD_TICKS, type SessionInput } from "../../simulation/live/index.ts";
import { Field, NumberInput } from "@noopolis/ui/react";
import { applyWorldTransport, configureDaylight, configureWeather, hasTodayWeather, readWorldTransport, todayForecast } from "../../simulation/world/index.ts";
import { PublicTransportFields, useTechnicalDetails, type ServicePatch } from "../shared/index.ts";
import { messageOf } from "./live-log.ts";
import { SessionSummary } from "./SessionSummary.tsx";
import { dayOfYear, daysInMonth, monthDay, monthNames, ticksFrom, ticksShown } from "./session-units.ts";

export type LiveSettingsSection = "engine" | "transit" | "daylight" | "weather";

export interface LiveSettingsProps { project: Society; input: SessionInput; section?: LiveSettingsSection; onSave(next: Society): Promise<void>; close(): void }

const placeName = (place: unknown, id: string): string =>
  typeof place === "object" && place !== null && "label" in place && typeof place.label === "string" && place.label ? place.label : id;

/** Whether a design has public transport or legacy rail to set in the session. */
export function hasTransitSettings(project: Society, input: SessionInput): boolean {
  const world = parseDocument(simulationSource(project)).toJS() as SimWorld;
  const services = readWorldTransport(project, { capacity: true });
  return !!input.settings.vehiclesByHour || services.buses.available || services.rail.available || services.buses.enabled || !!services.rail.mode
    || (project.liveSession?.publicTransport === undefined && !!streetTrafficSetting(project, world, input));
}

export function LiveSettings({ project, input, section, onSave, close }: LiveSettingsProps): React.JSX.Element {
  const shows = (part: LiveSettingsSection): boolean => !section || section === part;
  const technical = useTechnicalDetails();
  const [mode, setMode] = React.useState(project.liveSession?.mode || "scripted");
  // The Simfile is the project's own document, so its shape is a SimWorld.
  const world = React.useMemo(() => parseDocument(simulationSource(project)).toJS() as SimWorld, [project, input]);
  const sky = React.useMemo(() => forecastState(project, world), [project, world]);
  const lighting = daylightState(world, input.settings.startMinute);
  // Today's weather keeps the simulated forecast beside it: the fields show that one, the box says which runs.
  const simulated = simulatedForecast(sky.forecast), [today, setToday] = React.useState(sky.mode === "today");
  const [weather, setWeather] = React.useState(sky.mode === "today" ? simulated?.mode ?? "off" : sky.mode);
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const config = simulated || defaultForecast;
  const services = React.useMemo(() => readWorldTransport(project, { capacity: true }), [project, input]);
  const [serviceChanges, setServiceChanges] = React.useState<ServicePatch>({});
  const traffic = project.liveSession?.publicTransport === undefined && streetTrafficSetting(project, world, input);
  const routes = Object.entries(world.routes || {});
  const trips = project.people.flatMap(person => (person.trips || []).map(trip => ({ person, trip })));
  const [tripIndex, setTripIndex] = React.useState(0);
  const selected = trips[tripIndex];
  // Minutes of world time per tick, and ticks in a day: the plain fields show days and minutes.
  const step = tickMinutes(world.clock), perDay = Math.ceil(1440 / step);
  const length = project.liveSession?.ticks;
  const startDay = monthDay(Number(config.day ?? DEFAULT_CLIMATE_DAY));
  const [climateMonth, setClimateMonth] = React.useState(startDay.month);
  const source = technical ? "your Simfile" : "this world's own file";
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
        const ticks = technical ? val("ticks") : val("days") && String(Math.min(MAX_WORLD_TICKS, Math.max(1, Math.round(Number(val("days")) * perDay))));
        if (ticks) session.ticks = Number(ticks);
        else delete session.ticks;
        const anchors = Object.fromEntries(Object.keys(input.places).map(id => [id, val("anchor-" + id)]).filter(([, value]) => value));
        if (Object.keys(anchors).length) session.anchors = anchors;
        else delete session.anchors;
      }
      const doc = parseDocument(simulationSource(next));
      let changed = false;
      if (engine && val("seed") !== input.seed) { doc.setIn(["clock", "seed"], val("seed")); changed = true; }
      for (const [id, route] of engine ? routes : []) {
        const ticks = technical ? Number(val("route-" + id)) : ticksFrom(val("route-" + id), route.travel_ticks, step);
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
      if (shows("transit") && input.settings.vehiclesByHour) (next.liveSession ??= {}).accidents = val("accidents") === "on";
      let forecast: Forecast | null = weather === "off" || weather === "native" ? null :
        weather === "climate" ? { mode: weather, preset: val("climate"), day: technical ? Number(val("climateDay")) : dayOfYear(Number(val("climateMonth")), Number(val("climateDate"))) } : { mode: weather,
          pattern: weather === "scripted" ? val("pattern").split(",").map(s => s.trim().toLowerCase()) : config.pattern ?? defaultForecast.pattern,
          interval: technical ? Number(val("interval")) : ticksFrom(val("interval"), config.interval, step), chance: weather === "weighted" ? Number(val("rain")) : config.chance ?? defaultForecast.chance };
      let offline = "";
      if (shows("weather") && today && weather !== "off" && weather !== "native")
        forecast = await todayForecast(next, forecast).catch((err: unknown) => {
          offline = "Today's weather could not be read (" + messageOf(err) + "), so the simulated weather runs.";
          return forecast;
        });
      if (shows("daylight") && lighting !== "native" && val("daylight") !== lighting) configureDaylight(next, val("daylight") === "on");
      if (shows("weather") && weather !== "native" && JSON.stringify(forecast) !== JSON.stringify(sky.forecast || null)) configureWeather(next, forecast);
      if (engine) {
        const decisions: unknown = JSON.parse(val("decisions"));
        if (!Array.isArray(decisions) || !decisions.every(isRecord)) throw Error("Agent decisions must be a JSON list.");
        if (decisions.length || next.liveDecisions) next.liveDecisions = decisions;
      }
      await onSave(next);
      if (offline) setError(offline);
      else close();
    } catch (err) { setError(messageOf(err)); }
    finally { setSaving(false); }
  }
  const season = weather === "climate"
    ? (climatePresets.find(preset => preset.id === config.preset)?.name ?? "Climate") + " · " + startDay.day + " " + monthNames[startDay.month]
    : weather === "off" ? "Off" : weather === "native" ? "Custom forecast" : weather === "scripted" ? "Fixed sequence" : "Random rain";
  return <form className="live-settings" data-section={section} onSubmit={save}>
    {!section && <SessionSummary startMinute={input.settings.startMinute} step={step} days={length ? Math.max(1, Math.round(length / perDay)) : null}
      season={season} decisions={mode === "weighted" ? "Draw with probabilities" : "Follow the script"} />}
    {shows("engine") && <><div className="live-fields">{technical ? <><Field title="Seed" name="seed" required maxLength={160} value={input.seed} />
      <Field title="Stop after (ticks)" name="ticks" type="number" min={1} max={MAX_WORLD_TICKS} step={1} placeholder="Never" maxLength={null} value={length} /></>
      : <><input type="hidden" name="seed" value={input.seed} />
        <Field title="Stop after (days)" name="days" type="number" min={1 / perDay} max={MAX_WORLD_TICKS / perDay} step="any" placeholder="Never" maxLength={null}
          value={length === undefined ? undefined : length / perDay} /></>}</div>
    <small>Never keeps the session running, day after day, until you pause or reset it.{technical && <> Each tick advances {world.clock.sim_per_tick || world.clock.tick} of simulated time. A full day is {perDay.toLocaleString()} ticks.</>}</small></>}
    {shows("transit") && (services.buses.available || services.rail.available || services.buses.enabled || services.rail.mode) &&
      <section className="public-transport-settings" aria-label="Public transport"><h4>Public transport</h4>
        <PublicTransportFields settings={services} patch={serviceChanges} update={patch => setServiceChanges(old => ({ ...old, ...patch }))} />
      </section>}
    {shows("engine") && <><label>Agent decisions<select aria-label="Agent decisions" value={mode} onChange={e => setMode(e.target.value)}><option value="scripted">Follow the script</option><option value="weighted">Draw with probabilities</option></select></label>
    {mode === "weighted" && <label>Chance of taking each scripted action (%)<NumberInput name="chance" min="0" max="100" defaultValue={project.liveSession?.chance ?? 70} required /></label>}
    {!!routes.length && <details><summary>Travel times</summary>{routes.map(([id, route]) => {
      const title = (world.places?.[route.from]?.label || route.from) + " to " + (world.places?.[route.to]?.label || route.to);
      return <div className="live-fields" key={id}><label>{title} ({technical ? "ticks" : "minutes"})
        <NumberInput name={"route-" + id} min={technical ? 1 : ticksShown(1, step)} max={technical ? 100000 : ticksShown(100000, step)} step={technical ? 1 : "any"}
          defaultValue={technical ? route.travel_ticks : ticksShown(route.travel_ticks ?? 1, step)} required /></label>
        <label>Transport for {title}<select name={"route-mode-" + id} defaultValue={route.mode || ""}>
          <option value="">Unspecified</option>
          {[...new Set([...TRAVEL_MODES.map(m => m.toLowerCase()), route.mode].filter((m): m is string => !!m))].map(m => <option value={m} key={m}>{m}</option>)}
        </select></label></div>;
    })}</details>}
    {!!Object.keys(input.places).length && <details><summary>Places in the scene</summary>
      {Object.entries(input.places).map(([id, place]) => <label key={id}>{placeName(place, id)}<select name={"anchor-" + id} defaultValue={project.liveSession?.anchors?.[id] || ""}>
        <option value="">{technical ? "Use place ID (" + id + ")" : "Automatic"}</option>{[...project.teams, ...(project.outdoorPlaces || [])].map(t => <option value={t.id} key={t.id}>{t.name}</option>)}</select></label>)}</details>}
    {selected && <details><summary>Daily trips</summary><label>Journey<select aria-label="Journey" value={tripIndex} onChange={e => setTripIndex(Number(e.target.value))}>{trips.map(({ person, trip }, i) =>
      <option key={person.id + trip.id} value={i}>{person.name} · {trip.from} to {trip.to}</option>)}</select></label>
      <div className="live-fields" key={tripIndex}><label>Departure<input name="departure" type="time" defaultValue={selected.trip.departure} required /></label>
        <label>Travel minutes<NumberInput name="duration" min="1" max="1440" defaultValue={selected.trip.minutes} required /></label>
        <label>Transport<select name="transport" defaultValue={selected.trip.mode}>
          {[...new Set([...TRAVEL_MODES, selected.trip.mode])].map(m => <option key={m}>{m}</option>)}
        </select></label></div></details>}</>}
    {shows("transit") && input.settings.vehiclesByHour && <label>Accidents
      <select name="accidents" aria-label="Accidents" defaultValue={project.liveSession?.accidents ? "on" : "off"}><option value="on">On</option><option value="off">Off</option></select>
    </label>}
    {shows("transit") && traffic && <details><summary>Legacy rail animation</summary>
      {traffic === "source" ? <p>Automated rail service is set in {source}.</p> : <label>Automated rail service
        <select name="streetTraffic" defaultValue={traffic}><option value="on">On</option><option value="off">Off</option></select>
      </label>}<small>This saved city can animate rail traffic without a passenger timetable.</small></details>}
    {shows("daylight") && (lighting === "native" ? <p>Daylight follows the custom variables in {source}.</p> : <label>Day and night
      <select name="daylight" aria-label="Day and night" defaultValue={lighting}><option value="on">Follow the local clock</option><option value="off">Off</option></select>
      {lighting === "on" && <small>Dawn starts at 05:00 and dusk at 17:00 local time.</small>}</label>)}
    {shows("weather") && <>{sky.mode === "native" ? <p>Weather follows the custom forecast in {source}.</p> : <label>Weather<select aria-label="Weather" value={weather} onChange={e => setWeather(e.target.value)}><option value="off">Off</option><option value="climate">Climate</option><option value="scripted">Fixed sequence</option><option value="weighted">Random rain</option></select></label>}
    {weather === "climate" && <><label>Climate<select name="climate" aria-label="Climate" defaultValue={String(config.preset ?? "temperate")}>
      {climatePresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select>
      <small>Fronts, showers, fog and wind come and go with the season.{technical && " Drawn from the run seed."}</small></label>
      {technical ? <label>Starting day of the year<NumberInput name="climateDay" min="0" max="364" defaultValue={Number(config.day ?? DEFAULT_CLIMATE_DAY)} required /><small>0 is 1 January.</small></label>
        : <div className="live-fields"><label>Season starts in<select name="climateMonth" value={climateMonth} onChange={e => setClimateMonth(Number(e.target.value))}>
          {monthNames.map((name, month) => <option key={name} value={month}>{name}</option>)}</select></label>
          <label>On day<select name="climateDate" key={climateMonth} defaultValue={climateMonth === startDay.month ? startDay.day : 1}>
            {Array.from({ length: daysInMonth(climateMonth) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label></div>}</>}
    {(weather === "scripted" || weather === "weighted") && <><label>{technical ? "Ticks between forecasts" : "Minutes between forecasts"}<NumberInput name="interval" min={technical ? 1 : ticksShown(1, step)} max={technical ? 1440 : ticksShown(1440, step)} step={technical ? 1 : "any"}
      defaultValue={technical ? config.interval : ticksShown(Number(config.interval), step)} required /></label>
      {weather === "scripted" ? <label>Forecast sequence<input name="pattern" defaultValue={(config.pattern ?? []).join(", ")} required /><small>Use sun, cloud, wind, rain, haze, overcast, drizzle, fog or lowcloud, separated by commas.</small></label> :
        <label>Chance of rain per forecast (%)<NumberInput name="rain" min="0" max="100" defaultValue={config.chance} required /></label>}</>}
    {weather !== "off" && weather !== "native" && hasTodayWeather(project) && <label className="live-check">
      <input type="checkbox" name="today" checked={today} onChange={e => setToday(e.target.checked)} />Use today's weather in this city
      <small>Reads the conditions now from Open-Meteo, sending only the city's coordinates. Without a connection the weather above runs.</small></label>}
    </>}
    {shows("engine") && (technical ? <details><summary>Agent script</summary><label>Additional decisions (JSON)<textarea name="decisions" rows={6} defaultValue={JSON.stringify(project.liveDecisions || [], null, 2)} /></label></details>
      : <input type="hidden" name="decisions" value={JSON.stringify(project.liveDecisions || [])} />)}
    {error && <p role="alert">{error}</p>}
    <button className="button coral-action" type="submit" disabled={saving}>{saving ? "Checking…" : "Apply and restart"}</button>
  </form>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
