import { plainDressing, transportName } from "../../../contract/dressing.ts";
import type { WorldDressing } from "../../../contract/world-engine.ts";

// The parts of a project and a session input that name drivers and places.
interface Named { id: string; name: string }
interface NamingProject { people: readonly Named[]; teams?: readonly Named[]; outdoorPlaces?: readonly Named[] }
interface NamingInput {
  places?: Readonly<Record<string, { label?: string }>>;
  settings?: { anchors?: Readonly<Record<string, string>> };
}

export interface VehicleNames {
  driver(id: string): string;
  place(id: string): string;
  // The skin's name for a travel mode: a Roman cart is a "Cart", a Roman boat a "Roman boat".
  kind(mode: string): string;
}

export function vehicleNames(project: NamingProject, input?: NamingInput | null, dressing: WorldDressing = plainDressing): VehicleNames {
  const drivers = new Map(project.people.map((p) => [p.id, p.name]));
  const places = new Map([...(project.teams || []), ...(project.outdoorPlaces || [])].map((p) => [p.id, p.name]));
  for (const [id, place] of Object.entries(input?.places || {})) {
    if (place.label) {
      places.set(id, place.label);
      const anchor = input?.settings?.anchors?.[id];
      if (anchor && !places.has(anchor)) places.set(anchor, place.label);
    }
  }
  return {
    driver: (id) => drivers.get(id) || id,
    place: (id) => places.get(id) || id,
    kind: (mode) => transportName(dressing, mode),
  };
}

// A vehicle or rider as the live frame and the activity panel describe it.
export interface VehicleState {
  vehicleId?: string;
  driver?: string;
  mode: string;
  service?: string;
  state?: string;
  waiting?: boolean;
  parked?: boolean;
  place?: string;
  parkingPlace?: string;
  from?: string;
  to?: string;
  navigation?: string;
  stop?: string;
  stopName?: string;
  nextStop?: string;
  nextStopName?: string;
  layoverUntil?: number;
  passengers?: readonly unknown[];
}

export interface VehicleDescription { name: string; kind: string; state: string; activity: string }

function stateOf(car: VehicleState): string {
  if (car.waiting) return "waiting";
  if (car.parked || car.place) return "parked";
  return car.vehicleId ? "driving" : "traveling";
}

export function vehicleDescription(car: VehicleState, names: VehicleNames): VehicleDescription {
  if (car.service) {
    const kind = names.kind(car.mode);
    const stop = car.stopName || car.stop, next = car.nextStopName || car.nextStop;
    const passengers = car.passengers?.length || 0;
    const state = car.navigation === "blocked" ? "blocked" : Number.isFinite(car.layoverUntil) ? "layover" : car.stop ? "stopped" : "moving";
    const activity = state === "blocked" ? "Waiting for the line to reopen" : state === "layover" ? "Resting at " + stop
      : state === "stopped" ? "At " + stop : next ? "Heading to " + next : "In service";
    const number = car.vehicleId?.startsWith(car.mode + "/") && car.vehicleId.match(/\/(\d+)$/);
    return { name: number ? kind + " " + number[1] : car.vehicleId ?? "", kind, state,
      activity: activity + " · " + passengers + (passengers === 1 ? " rider" : " riders") };
  }
  const place = names.place, state = car.state || stateOf(car), bicycle = car.mode === "cycle" || car.mode === "bicycle";
  const kind = names.kind(car.mode === "cart" ? "cart" : bicycle ? "bicycle" : "car");
  const parked = car.parkingPlace || car.place;
  const route = car.from && car.to ? " from " + place(car.from) + " to " + place(car.to) : "";
  let activity = state === "driving" ? (bicycle ? "Cycling" : "Driving") + route : "Trip" + route;
  if (state === "waiting") activity = "Waiting for space" + (car.to ? " on the way to " + place(car.to) : "");
  if (state === "parked") {
    const actorWord = bicycle ? "Rider" : "Driver";
    activity = "Parked" + (parked ? " at " + place(parked) : "");
    if (parked && parked === car.from && car.to) activity += " · " + actorWord + " walking to the " + kind.toLowerCase();
    else if (parked && parked === car.to && car.from) activity += " · " + actorWord + " walking in";
  }
  if (car.navigation === "blocked") activity = "Waiting for a road to reopen" + (car.to ? " on the way to " + place(car.to) : "");
  if (car.navigation === "detour") activity += " · On a detour";
  return { name: names.driver(car.driver ?? ""), kind, state, activity };
}

interface VehicleRow {
  id: string | undefined; driver: string | undefined; mode: string; parkingPlace: string | undefined;
  from: string | undefined; to: string | undefined; state: string; navigation: string | undefined;
}
export interface VehicleSnapshot { parked: number; driving: number; waiting: number; vehicles: number; rows: VehicleRow[] }
export interface VehicleDisplay {
  read(): VehicleSnapshot | null;
  subscribe(listener: () => void): () => boolean;
  update(traffic: Iterable<VehicleState>): VehicleSnapshot | null;
  clear(): void;
  inspect?: (driver: string) => void;
}

const displays = new WeakMap<object, VehicleDisplay>();

// Share only changes in physical vehicle status with the open activity panel.
// Interpolated positions stay in the drawing engine.
export function vehicleDisplay(panel: object): VehicleDisplay {
  const known = displays.get(panel);
  if (known) return known;
  const listeners = new Set<() => void>(), previous = new Map<string, { row: VehicleRow; seen?: number }>();
  let snapshot: VehicleSnapshot | null = null, generation = 0;
  const publish = (next: VehicleSnapshot | null) => { snapshot = next; for (const listener of listeners) listener(); };
  const display: VehicleDisplay = {
    read: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    update(traffic) {
      generation++;
      let changed = !snapshot, vehicles = 0, parked = 0, driving = 0, waiting = 0;
      for (const item of traffic) {
        if (item.mode !== "walk") vehicles++;
        if (!item.vehicleId || !item.driver || (item.mode !== "drive" && item.mode !== "cart" && item.mode !== "cycle")) continue;
        const state = stateOf(item);
        if (state === "waiting") waiting++;
        else if (state === "parked") parked++;
        else driving++;
        const known = previous.get(item.vehicleId);
        let record = known;
        const row = known?.row;
        if (!row || row.state !== state || row.navigation !== item.navigation || row.from !== item.from || row.to !== item.to ||
            row.parkingPlace !== item.parkingPlace || row.driver !== item.driver || row.mode !== item.mode) {
          const { vehicleId: id, driver, mode, parkingPlace, from, to } = item;
          record = { row: { id, driver, mode, parkingPlace, from, to, state, navigation: item.navigation } };
          previous.set(item.vehicleId, record);
          changed = true;
        }
        if (record) record.seen = generation;
      }
      for (const [id, record] of previous) if (record.seen !== generation) { previous.delete(id); changed = true; }
      if (changed || vehicles !== snapshot?.vehicles)
        publish({ parked, driving, waiting, vehicles, rows: [...previous.values()].map((r) => r.row) });
      return snapshot;
    },
    clear() { previous.clear(); publish(null); },
  };
  displays.set(panel, display);
  return display;
}
