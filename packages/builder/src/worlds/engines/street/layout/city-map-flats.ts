import type { Society } from "@noopolis/model";
import { cityPlaces, type FootprintGrid } from "../../../shared/layout/index.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { homeSite } from "./city-map-home-shape.ts";
import { homePlan } from "./city-map-homes.ts";
import type { MapSite } from "./city-map-sites.ts";
import type { City } from "./city-registry.ts";
import type { StreetPlan, StreetRoom } from "./street-scene.ts";

export interface Flat { place: MapSite["place"]; floor: number }

// Only explicit floor addresses share a shell. A manually moved home stands on its own.
export function mapHouseholds(project: Society, city: City) {
  const { places, districts } = cityPlaces(project);
  const primary = new Map<string, string>(), flats = new Map<string, Flat[]>();
  for (const [id, place] of places) {
    const address = city.definition.anchors[id];
    if (!address || !("at" in address) || address.storey === undefined || !homeSite(place)
      || place.group?.mapBuilding !== undefined || place.group?.mapAt) continue;
    const key = address.at.join(",");
    const first = primary.get(key);
    if (!first) { primary.set(key, id); continue; }
    const others = flats.get(first) ?? [];
    if (address.storey === city.definition.anchors[first]?.storey || others.some(f => f.floor === address.storey)) continue;
    others.push({ place, floor: address.storey });
    flats.set(first, others);
    places.delete(id);
  }
  return { places, districts, flats };
}

function assignFlatBedrooms(level: StreetRoom[], own: readonly StreetRoom[]): void {
  const beds = level.filter((r) => r.type === "bedroom");
  // Ensure even a compact flat has a bedroom on its own floor so residents never drop or spill elsewhere.
  if (!beds.length && own.length) {
    const created: StreetRoom = { ...own[0]!, people: [] };
    level.push(created);
    beds.push(created);
  }
  // Give each logical bedroom (e.g. a child's room) its own room on the flat's floor when space allows.
  while (beds.length < own.length && level.length < 7) {
    const extra: StreetRoom = { ...own[beds.length]!, people: [] };
    const after = level.lastIndexOf(beds[beds.length - 1]!);
    level.splice(after >= 0 ? after + 1 : level.length, 0, extra);
    beds.push(extra);
  }
  // A compact flat shares its last bedroom instead of spilling into the next household.
  for (const [i, room] of own.entries()) {
    const bed = beds[Math.min(i, beds.length - 1)];
    if (!bed) continue;
    if (i < beds.length) {
      const keepName = room.child ? room.name : (bed.name || room.name);
      Object.assign(bed, room, { name: keepName, people: [...room.people] });
    } else {
      bed.people.push(...room.people);
    }
  }
}

export function sharedHome(city: City, building: MapBuilding, grid: FootprintGrid, rooms: StreetRoom[], id: string, flats: Flat[] = []) {
  const primaryStorey = city.definition.anchors[id]?.storey;
  const primaryRooms = flats.length ? [] : rooms;
  const home = homePlan(city, building, grid, primaryRooms, primaryStorey);
  if (!home) return;
  if (flats.length) {
    const ownFloor = Math.min(primaryStorey ?? 0, home.floors.length - 1);
    const primaryBeds = rooms.filter((r) => r.type === "bedroom" && r.people.length > 0);
    if (home.floors[ownFloor]) assignFlatBedrooms(home.floors[ownFloor]!, primaryBeds);
    home.storey = ownFloor;
  }
  for (const { place, floor } of flats) {
    const own = (place.plan as StreetPlan).floors.flat().filter((r) => r.type === "bedroom" && r.people.length > 0);
    const level = home.floors[floor];
    if (level) assignFlatBedrooms(level, own);
  }
  // When a multi-bedroom family flat adds a room on one floor, insert a study before the kitchen on smaller sibling
  // flats so the kitchen/living swap lands Living comedor in the wide glazed end bay (preserving TVs and en-suite links).
  if (flats.length) {
    const widest = Math.max(...home.floors.map((level) => level.length));
    for (const level of home.floors) {
      while (level.length < widest) {
        const at = level.findIndex((r) => r.type === "kitchen");
        const study: StreetRoom = { type: "spare-office", name: "Escritorio", set: "study", people: [] };
        level.splice(at >= 0 ? at : level.length, 0, study);
      }
    }
  }
  return home;
}
