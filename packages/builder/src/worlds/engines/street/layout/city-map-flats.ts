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

export function sharedHome(city: City, building: MapBuilding, grid: FootprintGrid, rooms: StreetRoom[], id: string, flats: Flat[] = []) {
  const home = homePlan(city, building, grid, rooms, city.definition.anchors[id]?.storey);
  if (!home) return;
  for (const { place, floor } of flats) {
    const own = (place.plan as StreetPlan).floors.flat().filter(r => r.type === "bedroom");
    const level = home.floors[floor];
    const beds = level?.filter(r => r.type === "bedroom") ?? [];
    // A compact flat shares its last bedroom instead of spilling into the next household.
    for (const [i, room] of own.entries()) {
      const bed = beds[Math.min(i, beds.length - 1)];
      if (!bed) continue;
      if (i < beds.length) Object.assign(bed, room, { people: [...room.people] });
      else bed.people.push(...room.people);
    }
  }
  return home;
}
