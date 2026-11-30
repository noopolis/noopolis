// @ts-nocheck
import { vehicleDescription, vehicleNames } from "./vehicle-inspection.ts";

const order = { region: 1, neighborhood: 2, building: 3, park: 4, transit: 5, agent: 6, vehicle: 7 };
const alphabetic = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const fold = text => String(text || "").normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const detail = (...parts) => [...new Set(parts.filter(Boolean))].join(" · ");
const label = value => value ? value[0].toUpperCase() + value.slice(1) : "";
const rank = entry => entry.terminal ? 0 : order[entry.type];

function districtAt(areas, x, z) {
  for (const area of areas) {
    const [left, right, top, bottom] = area.bounds;
    if (x < left || x > right || z < top || z > bottom) continue;
    // Crossing each ring covers islands and leaves courtyards or canals empty.
    let inside = false;
    for (const ring of area.loops) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, az] = ring[j], [bx, bz] = ring[i];
        if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
      }
    }
    if (inside) return area.name;
  }
}

const plurals = { bus: "buses", car: "cars", drive: "cars", tram: "trams", train: "trains", cart: "carts" };

export function vehiclePlace(vehicle, names) {
  const { name, kind } = vehicleDescription(vehicle, names);
  const vehicleId = vehicle.vehicleId;
  return { id: "@vehicle/" + vehicleId, vehicleId, type: "vehicle", kind: kind.toLowerCase(), mode: vehicle.mode,
    name: vehicle.service ? name : name + "’s " + kind.toLowerCase(),
    detail: vehicle.service ? "Public " + kind.toLowerCase() + " service" : "Private vehicle",
    x: vehicle.at[0], z: vehicle.at[2] };
}

export function createPlaceIndex(city, project, vehicles) {
  const entries = [], byId = new Map();
  const districts = city.districts, regions = city.regions;
  const areas = [...(city.districtFootprints?.values() || [])];
  // A regional city can contain smaller neighborhoods at the same point.
  if (regions) areas.sort((a, b) => Number(regions.has(a.id)) - Number(regions.has(b.id)));
  function add(entry) {
    if (byId.has(entry.id)) return;
    byId.set(entry.id, entry);
    entries.push(entry);
  }

  for (const area of districts.values()) {
    if (area.id === project.id || city.places.has(area.id)) continue;
    const region = regions?.get(area.id), footprint = city.districtFootprints?.get(area.id);
    const center = footprint?.anchor;
    const bounds = area.bounds;
    const x = region?.x ?? center?.[0] ?? (bounds && (bounds[0] + bounds[1]) / 2);
    const z = region?.z ?? center?.[1] ?? (bounds && (bounds[2] + bounds[3]) / 2);
    const parent = districts.get(area.parent)?.name || project.name;
    add({ id: area.id, name: area.name, type: region ? "region" : "neighborhood", kind: region?.type || "district",
      x: Number.isFinite(x) ? x : null, z: Number.isFinite(z) ? z : null,
      detail: detail(region ? label(region.type) : "Neighborhood", parent) });
  }

  for (const building of city.buildings.values()) {
    const { id, name, kind, x, z, unitSites, use } = building;
    const area = districts.get(building.district)?.name || regions?.get(building.cityId)?.name;
    const type = kind === "park" ? "park" : "building";
    const useName = kind === "office" && use && use !== "office" ? label(use) : label(kind);
    const sameHome = unitSites.length === 1 && unitSites[0].id !== id && unitSites[0].name === name;
    if (!sameHome) add({ id, name, type, kind: use === "apartments" ? use : kind,
      x, z, buildingId: id, detail: detail(use === "apartments" ? "Apartments" : useName, area) });
    for (const site of unitSites) {
      if (site.id === id) continue;
      add({ id: site.id, name: site.name, type, kind: site.kind, x, z, buildingId: id, floor: site.floor,
        detail: detail(sameHome ? "Home" : name, !sameHome && "Floor " + (site.floor + 1), area) });
    }
  }

  for (const stop of city.transit?.stations.values() || []) {
    const [x, , z] = stop.at;
    const kind = stop.terminal ? "station" : stop.mode === "bus" ? "stop" : "platform";
    const role = stop.terminal ? "terminal" : kind;
    add({ id: stop.id, name: stop.name, type: "transit", kind, x, z, terminal: stop.terminal, mode: stop.mode,
      detail: detail(label(stop.mode) + " " + role, districtAt(areas, x, z)) });
  }

  for (const person of project.people) {
    const sites = city.memberships.get(person.id) || [];
    const site = sites.find(place => place.kind === "house") || sites[0];
    const building = site?.building;
    // A static preview can locate a membership. A travelling or unplaced
    // agent needs an observed pose to put them elsewhere on the map.
    const x = building?.x ?? null, z = building?.z ?? null;
    add({ id: person.id, name: person.name, type: "agent", kind: "agent", x, z,
      buildingId: building?.id, siteId: site?.id,
      detail: detail(person.role, site?.name, districts.get(building?.district)?.name) });
  }

  if (vehicles?.size) {
    const names = vehicleNames(project);
    for (const vehicle of vehicles.values()) add(vehiclePlace(vehicle, names));
  }

  entries.sort((a, b) => rank(a) - rank(b) || alphabetic.compare(a.name, b.name));
  return { entries, byId };
}

const synonyms = { region: "regions settlement settlements", neighborhood: "neighborhoods neighbourhood neighbourhoods district districts",
  building: "buildings", agent: "agents resident residents", park: "parks", transit: "public transport", vehicle: "vehicles" };

export function searchPlaces(entries, query = "", type = "all") {
  const subset = !type || type === "all" ? entries : entries.filter(entry => entry.type === type);
  const phrase = fold(query);
  if (!phrase) return subset;
  const words = phrase.split(" ");
  const matches = [];
  for (const entry of subset) {
    const name = fold(entry.name);
    const vehicle = entry.type === "vehicle" && plurals[entry.mode];
    const rail = entry.mode === "train" || entry.mode === "tram" ? "rail railway" : "";
    const content = fold([name, entry.type, synonyms[entry.type], entry.kind, entry.mode, vehicle || "", rail, entry.detail, entry.id].join(" "));
    if (!words.every(word => content.includes(word))) continue;
    const score = name === phrase ? 0 : name.startsWith(phrase) ? 1 : name.includes(phrase) ? 2 : 3;
    matches.push({ entry, score });
  }
  return matches.sort((a, b) => a.score - b.score).map(match => match.entry);
}
