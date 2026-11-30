// @ts-nocheck
const displays = new WeakMap();

export function vehicleNames(project, input) {
  const drivers = new Map(project.people.map(p => [p.id, p.name]));
  const places = new Map([...(project.teams || []), ...(project.outdoorPlaces || [])].map(p => [p.id, p.name]));
  for (const [id, place] of Object.entries(input?.places || {})) {
    if (place.label) {
      places.set(id, place.label);
      const anchor = input.settings?.anchors?.[id];
      if (anchor && !places.has(anchor)) places.set(anchor, place.label);
    }
  }
  return { driver: id => drivers.get(id) || id, place: id => places.get(id) || id };
}

function stateOf(car) {
  if (car.waiting) return "waiting";
  if (car.parked || car.place) return "parked";
  return car.vehicleId ? "driving" : "traveling";
}

export function vehicleDescription(car, names) {
  if (car.service) {
    const kind = car.mode[0].toUpperCase() + car.mode.slice(1);
    const stop = car.stopName || car.stop, next = car.nextStopName || car.nextStop;
    const passengers = car.passengers?.length || 0;
    const state = car.navigation === "blocked" ? "blocked" : Number.isFinite(car.layoverUntil) ? "layover" : car.stop ? "stopped" : "moving";
    const activity = state === "blocked" ? "Waiting for the line to reopen" : state === "layover" ? "Resting at " + stop
      : state === "stopped" ? "At " + stop : next ? "Heading to " + next : "In service";
    const number = car.vehicleId?.startsWith(car.mode + "/") && car.vehicleId.match(/\/(\d+)$/);
    return { name: number ? kind + " " + number[1] : car.vehicleId, kind, state,
      activity: activity + " · " + passengers + (passengers === 1 ? " rider" : " riders") };
  }
  const place = names.place, state = car.state || stateOf(car), kind = car.mode === "cart" ? "Cart" : "Car";
  const parked = car.parkingPlace || car.place;
  const route = car.from && car.to ? " from " + place(car.from) + " to " + place(car.to) : "";
  let activity = state === "driving" ? "Driving" + route : "Trip" + route;
  if (state === "waiting") activity = "Waiting for space" + (car.to ? " on the way to " + place(car.to) : "");
  if (state === "parked") {
    activity = "Parked" + (parked ? " at " + place(parked) : "");
    if (parked && parked === car.from && car.to) activity += " · Driver walking to the " + kind.toLowerCase();
    else if (parked && parked === car.to && car.from) activity += " · Driver walking in";
  }
  if (car.navigation === "blocked") activity = "Waiting for a road to reopen" + (car.to ? " on the way to " + place(car.to) : "");
  if (car.navigation === "detour") activity += " · On a detour";
  return { name: names.driver(car.driver), kind, state, activity };
}

// Share only changes in physical vehicle status with the open activity panel.
// Interpolated positions stay in the drawing engine.
export function vehicleDisplay(panel) {
  if (displays.has(panel)) return displays.get(panel);
  const listeners = new Set(), previous = new Map();
  let snapshot = null, generation = 0;
  const publish = next => { snapshot = next; for (const listener of listeners) listener(); };
  const display = {
    read: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    update(traffic) {
      generation++;
      let changed = !snapshot, vehicles = 0, parked = 0, driving = 0, waiting = 0;
      for (const item of traffic) {
        if (item.mode !== "walk") vehicles++;
        if (!item.vehicleId || !item.driver || (item.mode !== "drive" && item.mode !== "cart")) continue;
        const state = stateOf(item);
        if (state === "waiting") waiting++;
        else if (state === "parked") parked++;
        else driving++;
        let record = previous.get(item.vehicleId);
        const row = record?.row;
        if (!row || row.state !== state || row.navigation !== item.navigation || row.from !== item.from || row.to !== item.to ||
            row.parkingPlace !== item.parkingPlace || row.driver !== item.driver || row.mode !== item.mode) {
          const { vehicleId: id, driver, mode, parkingPlace, from, to } = item;
          record = { row: { id, driver, mode, parkingPlace, from, to, state, navigation: item.navigation } };
          previous.set(id, record);
          changed = true;
        }
        record.seen = generation;
      }
      for (const [id, record] of previous) if (record.seen !== generation) { previous.delete(id); changed = true; }
      if (changed || vehicles !== snapshot?.vehicles)
        publish({ parked, driving, waiting, vehicles, rows: [...previous.values()].map(r => r.row) });
      return snapshot;
    },
    clear() { previous.clear(); publish(null); },
  };
  displays.set(panel, display);
  return display;
}
