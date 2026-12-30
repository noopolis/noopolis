import { DEFAULT_CLIMATE_DAY, personalVehicleLooks, readPersonalTransport, type RoadVehicleStyle, type Society } from "@noopolis/model";
import type { LiveAgent, NormalizedLiveFrame } from "../../../core/index.ts";
import type { SunContext } from "../../../shared/layout/index.ts";
import { atSeat, chairsInMotion, fixturesInUse, hiddenFixturePart, interiorKitVersion, kitDetail, liftCabSolids, placeRollingChair, useKitDetail } from "../../../shared/layout/index.ts";
import { cityMesh, DEFAULT_ROAD_VEHICLE_STYLE, type CityMesh } from "../../../shared/three/index.ts";
import { cityById, cityOfProject } from "../layout/city-registry.ts";
import { parseLiftService } from "../layout/street-lift-service.ts";
import type { WaitingAgent } from "../layout/street-platform-crowd.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import type { FleetCar } from "../layout/street-vehicles.ts";
import type { PoseFields, StreetPose } from "../three/street-movement.ts";
import type { StreetCut } from "./street-playback-types.ts";
import { realDoral } from "../three/doral-look.ts";

/** Counts moving recorded cohort pedestrians, excluding road vehicles already deducted via `crowd.byProfile`. */
export const countRecordedCohortWalkers = (
  agents: readonly { readonly id: string; readonly moving?: boolean; readonly mode?: string }[],
): number => agents.reduce((n, a) => n + (a.id.includes(".") && a.moving && a.mode !== "car" && a.mode !== "drive" && a.mode !== "van" && a.mode !== "taxi" ? 1 : 0), 0);

// A vehicle body of the live frame: a car with its driver, or a bus, tram or train on its service.
export interface LiveVehicle { id: string; mode: string; service?: string; offstage?: boolean; at?: number[]; stop?: string; nextStop?: string; [field: string]: unknown }
export type ServiceBody = LiveVehicle & { service: string; at: number[] };

// The part of a live agent the platform crowd counts (it takes fields without undefined).
export const waitingAgent = (agent: LiveAgent): WaitingAgent => ({ id: agent.id, ...(agent.stage !== undefined && { stage: agent.stage }),
  ...(agent.service !== undefined && { service: agent.service }), ...(agent.board !== undefined && { board: agent.board }),
  ...(agent.departedAt !== undefined && { departedAt: agent.departedAt }) });
export const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object";
export const isVehicle = (value: unknown): value is LiveVehicle => isRecord(value) && typeof value["id"] === "string" && typeof value["mode"] === "string";
export const isCar = (value: LiveVehicle): value is FleetCar => typeof value["driver"] === "string";

// The building and floor an agent stands in, when it is indoors.
export function insideOf(pose: PoseFields): { id?: string; floor?: number } {
  const inside = pose.inside;
  if (!isRecord(inside)) return {};
  const { id, floor } = inside;
  return { ...(typeof id === "string" && { id }), ...(typeof floor === "number" && { floor }) };
}

export function streetSunContext(project: Society, mapCity?: string): SunContext {
  const city = (mapCity ? cityById(mapCity) : undefined) ?? cityOfProject(project);
  const rawDay = project.liveWeather?.day;
  // The summit at the real Doral stands in the sun of 14 December.
  const defaultDay = realDoral(city?.definition.id) ? 347 : DEFAULT_CLIMATE_DAY;
  const day = (typeof rawDay === "number" && Number.isFinite(rawDay) ? rawDay : defaultDay) + 1;
  if (city) {
    const [lat, lon] = city.definition.map.origin;
    const { timeZone, air } = city.definition;
    return { lat, lon, dayOfYear: day, ...(timeZone ? { timeZone } : {}), ...(air ? { air } : {}) };
  }
  return { lat: 52.3731, lon: 4.8929, dayOfYear: day, timeZone: "Europe/Amsterdam" };
}

export function appendLiftCabs(
  overlay: StreetCut | undefined,
  liftBodies: ReadonlyMap<string, ServiceBody>,
  poses: readonly StreetPose[],
  city: StreetScene,
  scale: number,
): StreetCut | undefined {
  if (!overlay || (overlay.amount ?? 0) <= 0.5 || !overlay.id) return overlay;
  const cabsHere = [...liftBodies.values()].filter(b => parseLiftService(b.service)?.building === overlay.id && b.at.length >= 3);
  const riders = poses.filter(p => !p.offstage && p["surface"] === "lift" && insideOf(p).id === overlay.id && p.at?.length === 3);
  if (!cabsHere.length && !riders.length) return overlay;
  const cabs = cityMesh();
  const building = city.buildings.get(overlay.id);
  const yaw = building?.frame?.yaw ?? 0;
  const seen: number[] = [];
  for (const cab of cabsHere) {
    seen.push(cab.at[1] ?? 0);
    liftCabSolids(cabs, [cab.at[0] ?? 0, cab.at[1] ?? 0, cab.at[2] ?? 0], scale, yaw);
  }
  for (const rider of riders) {
    const at = rider.at!;
    if (seen.some((y) => Math.abs(y - (at[1] ?? 0)) < 1.2)) continue;
    seen.push(at[1] ?? 0);
    liftCabSolids(cabs, [at[0] ?? 0, at[1] ?? 0, at[2] ?? 0], rider.scale ?? scale, yaw);
  }
  return { ...overlay, layers: [...overlay.layers, { mesh: cabs, alpha: 1 }] };
}

// An agent who left this floor must also disappear from its furnished seats, and a fixture someone uses shows it (a
// fridge door open, a hob aglow, a tap running) while one nobody uses shows its parts at rest.
export function syncAbsentSeats(
  overlay: StreetCut | undefined,
  frame: NormalizedLiveFrame | null | undefined,
  byId: ReadonlyMap<string, StreetPose>,
  seats: WeakMap<CityMesh, Set<string>>,
  viewer?: string,
): void {
  if (!overlay) return;
  function absent(mesh: CityMesh, floor: number): Set<string> | undefined {
    if (!mesh.figures.size) return;
    const previous = seats.get(mesh), hidden: string[] = [], used = inUse(floor);
    for (const id of mesh.figures.keys()) {
      if (id === viewer) { hidden.push(id); continue; }
      const part = hiddenFixturePart(id, used);
      if (part !== undefined) { if (part) hidden.push(id); continue; }
      if (!frame) continue;
      const pose = byId.get(id), inside = pose && insideOf(pose);
      if (pose && inside && (!atSeat(pose) || inside.id !== overlay?.id || inside.floor !== floor)) hidden.push(id);
    }
    if (previous && hidden.length === previous.size && hidden.every(id => previous.has(id))) return previous;
    const next = new Set(hidden);
    seats.set(mesh, next);
    return next;
  }
  // Only the open floor's fixtures are used: whoever stands still at one's spot. Everyone on foot has mode "walk",
  // so only `moving` tells a walker passing by from someone at rest. A rolling chair someone moves is in use: its
  // moving copy (appendRollingChairs) shows instead.
  function inUse(floor: number): ReadonlySet<string> {
    if (!overlay?.inside || floor !== overlay.inside.index || !frame) return new Set();
    const here = openFloorPoses(overlay, byId);
    const used = fixturesInUse(overlay.inside.fixtures ?? [], here.map((pose) => ({ at: pose.at ?? [], walking: !!pose.moving, seated: pose.posture === "seated" })));
    for (const id of chairsInMotion(here).keys()) used.add(id);
    return used;
  }
  for (const part of overlay.layers) if (part.floor !== undefined) {
    const hidden = absent(part.mesh, part.floor);
    if (hidden) part.hidden = hidden;
    else delete part.hidden;
    if (part.floor === overlay.inside?.index) {
      if (hidden) overlay.hidden = hidden;
      else delete overlay.hidden;
    }
  }
}

const chairDrawings = new WeakMap<object, { key: string; mesh: CityMesh }>();

// Whoever is on the cutaway's open floor.
const openFloorPoses = (overlay: StreetCut, byId: ReadonlyMap<string, StreetPose>): StreetPose[] =>
  [...byId.values()].filter((pose) => pose.at && insideOf(pose).id === overlay.id && insideOf(pose).floor === overlay.inside?.index);

/** The open floor with the rolling chairs its people move drawn where they moved them, over the room's own copies,
 * which syncAbsentSeats hides from the same poses. The drawing is kept while no chair moves. */
export function appendRollingChairs(overlay: StreetCut | undefined, frame: NormalizedLiveFrame | null | undefined,
  byId: ReadonlyMap<string, StreetPose>): StreetCut | undefined {
  const room = overlay?.layers.find((part) => part.floor !== undefined && part.floor === overlay.inside?.index);
  if (!overlay || !room || !frame) return overlay;
  const moved = [...chairsInMotion(openFloorPoses(overlay, byId)).entries()];
  if (!moved.length) return overlay;
  const detail = overlay.detail ?? kitDetail();
  const key = `${interiorKitVersion()}/${detail}/` + moved.map(([id, { chair, roll, lift }]) => [id, roll, lift, chair.height, chair.at].join()).join("|");
  let drawn = chairDrawings.get(byId);
  if (drawn?.key !== key) {
    const mesh = cityMesh(), prior = useKitDetail(detail);
    try { for (const [, { chair, roll, lift }] of moved) placeRollingChair(mesh, chair, roll, lift); } finally { useKitDetail(prior); }
    drawn = { key, mesh };
    chairDrawings.set(byId, drawn);
  }
  return { ...overlay, layers: [...overlay.layers, { mesh: drawn.mesh, alpha: room.alpha }] };
}

/** The city's road vehicle style with the car look the personal transport package chose, if any. */
export function withCarLook(style: RoadVehicleStyle | undefined, project: Society): RoadVehicleStyle | undefined {
  let carForm: RoadVehicleStyle["carForm"] | undefined;
  try { carForm = personalVehicleLooks(readPersonalTransport(project)).car?.carForm; } catch { carForm = undefined; }
  return carForm ? { ...style ?? DEFAULT_ROAD_VEHICLE_STYLE, carForm } : style;
}

/** What a place, station or building is called where the view names it to people, never its internal id: a station
 * hub's name, a place's name, a building's name, else the id read as words ("hub-hauptbahnhof" as "Hauptbahnhof"). */
export function placeLabel(city: Pick<StreetScene, "places" | "buildings" | "transit">, id: unknown): string {
  const key = String(id ?? "");
  const named = city.transit?.hubs?.get(key)?.name ?? city.places.get(key)?.name ?? city.buildings.get(key)?.name;
  if (named) return named;
  const words = key.replace(/^(hub|stop|station|place)[-/]/, "").replace(/[-_/]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "somewhere";
}

/** The warning a view shows when someone has no mapped way between two places, naming the places as people do. */
export const unroutedWarning = (city: Parameters<typeof placeLabel>[0], gap: Record<string, unknown>): string =>
  "No mapped " + String(gap["mode"] ?? "walk") + " route from " + placeLabel(city, gap["from"]) + " to " + placeLabel(city, gap["to"]);
