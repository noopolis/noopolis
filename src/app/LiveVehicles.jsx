import * as React from "react";
import { vehicleDescription, vehicleDisplay, vehicleNames } from "../vehicle-inspection.js";

export function LiveVehicles({ project, input, target, frame, close }) {
  const display = React.useMemo(() => vehicleDisplay(target.closest(".map-panel")), [target]);
  const snapshot = React.useSyncExternalStore(display.subscribe, display.read);
  const names = React.useMemo(() => vehicleNames(project, input), [project, input]);
  const [open, setOpen] = React.useState(false), [search, setSearch] = React.useState("");
  const cars = snapshot?.rows || frame.vehicles || [];
  if (!cars.length) return null;
  const counts = snapshot ? [snapshot.driving && snapshot.driving + " driving", snapshot.waiting && snapshot.waiting + " waiting",
    snapshot.parked && snapshot.parked + " parked"].filter(Boolean).join(" · ") : String(cars.length);
  const rows = open ? cars.map(car => ({ id: car.vehicleId || car.id, driver: car.driver, ...vehicleDescription(car, names) }))
    .filter(row => (row.name + " " + row.activity + " " + row.kind).toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name)) : [];
  return <details className="live-fleet" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Vehicles <span>{counts}</span></summary>
    {open && <>{cars.length > 8 && <label>Find a driver or place<input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>}
      <ul>{rows.map(row => <li key={row.id} data-vehicle={row.id} data-vehicle-state={row.state}>
        <strong>{snapshot && display.inspect ? <button type="button" className="live-driver" aria-label={"Inspect " + row.name}
          onClick={() => { close(); display.inspect?.(row.driver); }}>{row.name}</button> : row.name} · {row.kind}</strong>
        <span>{row.activity}</span>
      </li>)}</ul>{!rows.length && <p>No matching vehicles.</p>}</>}
  </details>;
}
