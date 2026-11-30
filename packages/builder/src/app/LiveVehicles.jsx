import * as React from "react";
import { dressingOf, vehicleDescription, vehicleDisplay, vehicleNames } from "../worlds/contract/index.ts";
import { skins } from "../worlds/contract/index.ts";

export function LiveVehicles({ project, input, target, frame, close }) {
  const display = React.useMemo(() => vehicleDisplay(target.closest(".map-panel")), [target]);
  const snapshot = React.useSyncExternalStore(display.subscribe, display.read);
  const names = React.useMemo(() => vehicleNames(project, input, dressingOf(skins.resolve(project))), [project, input]);
  const [open, setOpen] = React.useState(false), [search, setSearch] = React.useState("");
  const cars = snapshot?.rows || frame.vehicles?.filter(car => car.driver) || [];
  if (!cars.length) return null;
  const counts = snapshot ? [snapshot.driving && snapshot.driving + " driving", snapshot.waiting && snapshot.waiting + " waiting",
    snapshot.parked && snapshot.parked + " parked"].filter(Boolean).join(" · ") : String(cars.length);
  const rows = open ? cars.map(car => ({ id: car.vehicleId || car.id, driver: car.driver, ...vehicleDescription(car, names) }))
    .filter(row => (row.name + " " + row.activity + " " + row.kind).toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name)) : [];
  return <details className="live-transport-list live-fleet" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Vehicles <span>{counts}</span></summary>
    {open && <>{cars.length > 8 && <label>Find a driver or place<input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>}
      <ul>{rows.map(row => <li key={row.id} data-vehicle={row.id} data-vehicle-state={row.state}>
        <strong>{snapshot && display.inspect ? <button type="button" className="live-driver" aria-label={"Inspect " + row.name}
          onClick={() => { close(); display.inspect?.(row.driver); }}>{row.name}</button> : row.name} · {row.kind}</strong>
        <span>{row.activity}</span>
      </li>)}</ul>{!rows.length && <p>No matching vehicles.</p>}</>}
  </details>;
}

const services = { bus: ["Bus", "buses"], train: ["Train", "trains"], tram: ["Tram", "trams"] };

function layoverText(body, tick, minutesPerTick) {
  if (body.layoverUntil === undefined) return "";
  const minutes = Math.max(0, body.layoverUntil - tick) * minutesPerTick;
  if (!minutes) return " · Ready to depart";
  return " · Layover, departs in " + (minutes < 1 ? Math.ceil(minutes * 60) + " sec" : Math.ceil(minutes) + " min");
}

export function LiveTransit({ frame, stops, minutesPerTick }) {
  return Object.entries(services).map(([mode, [name, plural]]) => {
    const vehicles = frame.vehicles?.filter(body => body.service && (body.mode === mode || mode === "train" && body.mode === "rail"));
    if (!vehicles?.length) return null;
    return <details key={mode} className={"live-transport-list live-" + plural}>
      <summary>{name} service <span>{vehicles.length} {vehicles.length === 1 ? mode : plural}</span></summary>
      <ul>{vehicles.map((body, i) => {
        const stop = body.stop || body.nextStop, label = stops?.[body.service]?.[stop] || stop;
        return <li key={body.id} data-service-vehicle={body.id} data-bus={mode === "bus" ? body.id : undefined}>
          <strong>{name} {i + 1} · Lap {1 + (body.lap || 0)}</strong>
          <span>{body.stop ? "At " : body.waiting ? "Waiting on the way to " : "Heading to "}{label}{layoverText(body, frame.tick, minutesPerTick)}
            {" · " + body.passengers.length + " aboard"}{body.navigation === "detour" && " · On a detour"}
            {body.navigation === "blocked" && " · Waiting for the route to reopen"}</span>
        </li>;
      })}</ul>
    </details>;
  });
}
