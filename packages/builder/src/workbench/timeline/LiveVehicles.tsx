// The live activity lists: private vehicles with their drivers, and each public transport service.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { FrameVehicle, LiveFrame, SessionInput } from "../../simulation/live/index.ts";
import { dressingOf, skins, vehicleDescription, vehicleDisplay, vehicleNames } from "../../worlds/contract/index.ts";

// A vehicle body as the frame reports it, with the fields the lists read.
interface FrameBody extends FrameVehicle { vehicleId?: string; nextStop?: string; layoverUntil?: number }

export interface LiveVehiclesProps { project: Society; input: SessionInput; target: HTMLElement; frame: LiveFrame; close(): void }

export function LiveVehicles({ project, input, target, frame, close }: LiveVehiclesProps): React.JSX.Element | null {
  const display = React.useMemo(() => vehicleDisplay(target.closest(".map-panel") ?? target), [target]);
  const snapshot = React.useSyncExternalStore(display.subscribe, display.read);
  const names = React.useMemo(() => vehicleNames({ people: project.people, teams: project.teams, outdoorPlaces: project.outdoorPlaces ?? [] }, namingInput(input), dressingOf(skins.resolve(project))), [project, input]);
  const [open, setOpen] = React.useState(false), [search, setSearch] = React.useState("");
  const bodies: FrameBody[] = frame.vehicles ?? [];
  const cars = snapshot?.rows || bodies.filter(car => car.driver).map(car => ({ ...car, mode: car.mode ?? "" }));
  if (!cars.length) return null;
  const counts = snapshot ? [snapshot.driving && snapshot.driving + " driving", snapshot.waiting && snapshot.waiting + " waiting",
    snapshot.parked && snapshot.parked + " parked"].filter(Boolean).join(" · ") : String(cars.length);
  const rows = open ? cars.map(car => ({ id: ("vehicleId" in car ? car.vehicleId : undefined) || car.id, driver: car.driver, ...vehicleDescription(withoutUndefined(car), names) }))
    .filter(row => (row.name + " " + row.activity + " " + row.kind).toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name)) : [];
  return <details className="live-transport-list live-fleet" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Vehicles <span>{counts}</span></summary>
    {open && <>{cars.length > 8 && <label>Find a driver or place<input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>}
      <ul>{rows.map(row => <li key={row.id} data-vehicle={row.id} data-vehicle-state={row.state}>
        <strong>{snapshot && display.inspect ? <button type="button" className="live-driver" aria-label={"Inspect " + row.name}
          onClick={() => { close(); if (row.driver) display.inspect?.(row.driver); }}>{row.name}</button> : row.name} · {row.kind}</strong>
        <span>{row.activity}</span>
      </li>)}</ul>{!rows.length && <p>No matching vehicles.</p>}</>}
  </details>;
}

// The place labels and anchors of a session input, as vehicle names read them.
function namingInput(input: SessionInput): { places: Record<string, { label?: string }>; settings: { anchors?: Record<string, string> } } {
  const places = Object.fromEntries(Object.entries(input.places).map(([id, place]) => [id,
    typeof place === "object" && place !== null && "label" in place && typeof place.label === "string" ? { label: place.label } : {}]));
  return { places, settings: input.settings.anchors ? { anchors: input.settings.anchors } : {} };
}

// The vehicle state as vehicleDescription reads it: fields that are absent stay absent.
function withoutUndefined<T extends object>(value: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as { [K in keyof T]: Exclude<T[K], undefined> };
}

const services: Record<string, [string, string]> = { bus: ["Bus", "buses"], train: ["Train", "trains"], tram: ["Tram", "trams"] };

function layoverText(body: FrameBody, tick: number, minutesPerTick: number): string {
  if (body.layoverUntil === undefined) return "";
  const minutes = Math.max(0, body.layoverUntil - tick) * minutesPerTick;
  if (!minutes) return " · Ready to depart";
  return " · Layover, departs in " + (minutes < 1 ? Math.ceil(minutes * 60) + " sec" : Math.ceil(minutes) + " min");
}

export interface LiveTransitProps { frame: LiveFrame; stops: SessionInput["transitStops"]; minutesPerTick: number | undefined }

export function LiveTransit({ frame, stops, minutesPerTick }: LiveTransitProps): React.JSX.Element {
  const bodies: FrameBody[] = frame.vehicles ?? [];
  return <>{Object.entries(services).map(([mode, [name, plural]]) => {
    const vehicles = bodies.filter(body => body.service && (body.mode === mode || mode === "train" && body.mode === "rail"));
    if (!vehicles.length) return null;
    return <details key={mode} className={"live-transport-list live-" + plural}>
      <summary>{name} service <span>{vehicles.length} {vehicles.length === 1 ? mode : plural}</span></summary>
      <ul>{vehicles.map((body, i) => {
        const stop = body.stop || body.nextStop, label = stops?.[body.service ?? ""]?.[stop ?? ""] || stop;
        return <li key={body.id} data-service-vehicle={body.id} data-bus={mode === "bus" ? body.id : undefined}>
          <strong>{name} {i + 1} · Lap {1 + (body.lap || 0)}</strong>
          <span>{body.stop ? "At " : body.waiting ? "Waiting on the way to " : "Heading to "}{label}{layoverText(body, frame.tick, minutesPerTick ?? NaN)}
            {" · " + (body.passengers?.length ?? 0) + " aboard"}{body.navigation === "detour" && " · On a detour"}
            {body.navigation === "blocked" && " · Waiting for the route to reopen"}</span>
        </li>;
      })}</ul>
    </details>;
  })}</>;
}
