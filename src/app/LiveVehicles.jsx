import * as React from "react";
import { vehicleDescription, vehicleDisplay, vehicleNames } from "../vehicle-inspection.js";

export function LiveVehicles({ project, input, target, frame, close }) {
  const display = React.useMemo(() => vehicleDisplay(target.closest(".map-panel")), [target]);
  const snapshot = React.useSyncExternalStore(display.subscribe, display.read);
  const names = React.useMemo(() => vehicleNames(project, input), [project, input]);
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

export function LiveBuses({ frame, stops }) {
  const buses = frame.vehicles?.filter(body => body.mode === "bus" && body.service);
  if (!buses?.length) return null;
  return <details className="live-transport-list live-buses"><summary>Bus service <span>{buses.length} {buses.length === 1 ? "bus" : "buses"}</span></summary>
    <ul>{buses.map((bus, i) => {
      const stop = bus.stop || bus.nextStop, label = stops?.[bus.service]?.[stop] || stop;
      return <li key={bus.id} data-bus={bus.id}><strong>Bus {i + 1} · Lap {1 + (bus.lap || 0)}</strong>
        <span>{bus.stop ? "At " : bus.waiting ? "In traffic toward " : "Heading to "}{label} · {bus.passengers.length} aboard
          {bus.navigation === "detour" && " · On a detour"}{bus.navigation === "blocked" && " · Waiting for a road to reopen"}</span></li>;
    })}</ul></details>;
}
