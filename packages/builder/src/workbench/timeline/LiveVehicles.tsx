// Flat scannable transit and vehicle lists for the Session Activity Transit tab.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { FrameVehicle, LiveFrame, SessionInput } from "../../simulation/live/index.ts";
import { Card, Icon } from "@noopolis/ui/react";
import { dressingOf, skins, vehicleDescription, vehicleDisplay, vehicleNames } from "../../worlds/contract/index.ts";

// A vehicle body as the frame reports it, with the fields the lists read.
interface FrameBody extends FrameVehicle { vehicleId?: string; nextStop?: string; layoverUntil?: number }

export interface LiveVehiclesProps {
  project: Society;
  input: SessionInput;
  target: HTMLElement;
  frame: LiveFrame;
  search?: string | undefined;
  onSearchChange?: ((value: string) => void) | undefined;
}

export function LiveVehicles({ project, input, target, frame, search: controlledSearch, onSearchChange }: LiveVehiclesProps): React.JSX.Element | null {
  const display = React.useMemo(() => vehicleDisplay(target.closest(".map-panel") ?? target), [target]);
  const snapshot = React.useSyncExternalStore(display.subscribe, display.read);
  const names = React.useMemo(() => vehicleNames({ people: project.people, teams: project.teams, outdoorPlaces: project.outdoorPlaces ?? [] }, namingInput(input), dressingOf(skins.resolve(project))), [project, input]);
  const [localSearch, setLocalSearch] = React.useState("");
  const search = controlledSearch ?? localSearch;
  const setSearch = onSearchChange ?? setLocalSearch;
  const bodies: FrameBody[] = frame.vehicles ?? [];
  const cars = snapshot?.rows || bodies.filter(car => car.driver).map(car => ({ ...car, mode: car.mode ?? "" }));
  if (!cars.length) return null;
  const counts = snapshot ? [snapshot.driving && snapshot.driving + " driving", snapshot.waiting && snapshot.waiting + " waiting",
    snapshot.parked && snapshot.parked + " parked"].filter(Boolean).join(" · ") : String(cars.length);
  const query = search.trim().toLowerCase();
  const rows = cars
    .map(car => ({ id: ("vehicleId" in car ? car.vehicleId : undefined) || car.id, driver: car.driver, ...vehicleDescription(withoutUndefined(car), names) }))
    .filter(row => !query || (row.name + " " + row.activity + " " + row.kind).toLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section className="activity-section live-fleet" aria-label="Private vehicles">
      <div className="activity-section-head">
        <h3 className="t-caption activity-section-title">Private vehicles</h3>
        <span className="activity-count">{counts}</span>
      </div>
      {cars.length > 8 && (
        <label className="activity-search">
          <span className="sr-only">Filter vehicles</span>
          <input
            type="search"
            placeholder="Filter by driver or place"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </label>
      )}
      {rows.length > 0 ? (
        <ul className="activity-flat-list">
          {rows.map(row => (
            <li key={row.id} data-vehicle={row.id} data-vehicle-state={row.state}><Card><div className="activity-row-card">
              <span className="activity-row-icon" aria-hidden="true"><Icon name="car" /></span>
              <div className="activity-row-body">
                <div className="activity-row-head">
                  {snapshot && display.inspect ? (
                    <button
                      type="button"
                      className="activity-actor-link"
                      aria-label={"Inspect " + row.name}
                      onClick={() => { if (row.driver) display.inspect?.(row.driver); }}
                    >
                      {row.name}
                    </button>
                  ) : (
                    <strong>{row.name}</strong>
                  )}
                  <span className="activity-badge">{row.kind}</span>
                </div>
                <p className="activity-row-sub">{row.activity}</p>
              </div>
            </div></Card></li>
          ))}
        </ul>
      ) : (
        <p className="pov-empty" role="status">No matching vehicles.</p>
      )}
    </section>
  );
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

const services: Record<string, [string, string, "bus" | "train" | "compass"]> = {
  bus: ["Bus", "buses", "bus"],
  train: ["Train", "trains", "train"],
  subway: ["Metro", "metros", "train"],
  tram: ["Tram", "trams", "train"],
  ferry: ["Ferry", "ferries", "compass"],
};

function layoverText(body: FrameBody, tick: number, minutesPerTick: number): string {
  if (body.layoverUntil === undefined) return "";
  const minutes = Math.max(0, body.layoverUntil - tick) * minutesPerTick;
  if (!minutes) return " · Ready to depart";
  return " · Layover, departs in " + (minutes < 1 ? Math.ceil(minutes * 60) + " sec" : Math.ceil(minutes) + " min");
}

export interface LiveTransitProps {
  frame: LiveFrame;
  stops: SessionInput["transitStops"];
  lines?: SessionInput["settings"]["transitLines"];
  minutesPerTick: number | undefined;
}

export function LiveTransit({ frame, stops, lines, minutesPerTick }: LiveTransitProps): React.JSX.Element {
  const bodies: FrameBody[] = frame.vehicles ?? [];
  return (
    <>
      {Object.entries(services).map(([mode, [name, plural, icon]]) => {
        const vehicles = bodies.filter(body => body.service && (body.mode === mode || (mode === "train" && body.mode === "rail")));
        if (!vehicles.length) return null;
        return (
          <section key={mode} className={"activity-section live-" + plural} aria-label={name + " service"}>
            <div className="activity-section-head">
              <h3 className="t-caption activity-section-title">{name} service</h3>
              <span className="activity-count">{vehicles.length} {vehicles.length === 1 ? name.toLowerCase() : plural}</span>
            </div>
            <ul className="activity-flat-list">
              {vehicles.map((body, i) => {
                const stop = body.stop || body.nextStop;
                const label = stops?.[body.service ?? ""]?.[stop ?? ""] || stop;
                const riders = body.passengers?.length ?? 0;
                const line = body.service ? lines?.[body.service] : undefined;
                const suffix = body.id.includes("/") ? " #" + body.id.split("/").pop() : "";
                const title = line ? line.name + suffix : name + " " + (i + 1);
                return (
                  <li key={body.id} data-service-vehicle={body.id} data-bus={mode === "bus" ? body.id : undefined}><Card><div className="activity-row-card">
                    <span className="activity-row-icon" aria-hidden="true"><Icon name={icon} /></span>
                    <div className="activity-row-body">
                      <div className="activity-row-head">
                        <strong>{title} · Lap {1 + (body.lap || 0)}</strong>
                        <span className="activity-badge">{riders} aboard</span>
                      </div>
                      <p className="activity-row-sub">
                        {body.stop ? "At " : body.waiting ? "Waiting for " : "Heading to "}
                        {label}
                        {layoverText(body, frame.tick, minutesPerTick ?? NaN)}
                        {body.navigation === "detour" && " · Detour"}
                        {body.navigation === "blocked" && " · Route blocked"}
                      </p>
                    </div>
                  </div></Card></li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}
