import {
  sceneCamera as cityCamera, type CameraPose, type Point, type SceneCamera,
} from "../../../shared/layout/index.ts";
import type { WorldInspect } from "../../../core/index.ts";
import type { CameraFlight } from "../../../shared/view/index.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import { findUndergroundStation, undergroundStationId } from "../layout/city-map-underground.ts";
import { cityLandmarkSites } from "../layout/pompeii-hinterland.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import { streetOccludes } from "../three/street-vehicle-picking.ts";
import type { FollowEntry, FrameTarget, Landmark, ActorPose, StreetUi } from "./street-view-types.ts";

interface PlatformView { yaw: number; tilt: number }

// Start facing the track. In a street canyon, look further along it or from
// higher up until the waiting area and the stopped vehicle clear the roofs.
function platformView(walk: Point, ride: Point, city: DrawnStreetScene, cameraFor: (view?: PlatformView) => SceneCamera): PlatformView | undefined {
  const [x = 0, y = 0, z = 0] = walk, scale = city.residentScale ?? 1;
  const facing = Math.atan2((ride[0] ?? 0) - x, (ride[2] ?? 0) - z);
  const points: Point[] = [-2, 0, 2].flatMap(offset => {
    const step = offset * scale;
    return [.3, .85].map(height => [x + Math.cos(facing) * step, y + height * scale, z - Math.sin(facing) * step]);
  });
  points.push([ride[0] ?? 0, (ride[1] ?? 0) + .8 * scale, ride[2] ?? 0]);
  let best: PlatformView | undefined, mostVisible = -1;
  const turns: [number, number][] = [[-.34, .55], [-.34, .82], [.34, .82], [-.85, .95], [.85, .95],
    [-1.25, 1], [1.25, 1], [-1.7, .85], [1.7, .85], [Math.PI, 1]];
  for (const [turn, tilt] of turns) {
    const view: PlatformView = { yaw: facing + turn, tilt }, camera = cameraFor(view);
    const visible = points.filter(point => {
      const { x, y, depth } = camera.project(point);
      return !streetOccludes(city.mesh, camera, x, y, depth);
    }).length;
    if (visible > mostVisible) { mostVisible = visible; best = view; }
    if (visible === points.length) break;
  }
  return best;
}

/** Flies to a framed place. `scopeFit` is the scale at zoom 1 of the view the shot lands in (an open building frames
 *  its own bounds), which turns the shot's scale into the view's zoom; the whole city's by default. */
export function frameStreetLandmark(place: FrameTarget, city: DrawnStreetScene, space: HTMLElement, ui: StreetUi, from: SceneCamera | undefined,
  flight: CameraFlight, draw: () => void, scopeFit?: number): void {
  if (!from) return;
  // A flight runs between eyes in the sky: from a street-level eye it sets off from the sky camera the view goes back to.
  const start = from.perspective ? cityCamera(city.frame || city.bounds, city.height, ui, from.w, from.h, ui.cityPlan, ui.cityAnchor) : from;
  const walk = place.walk || place.at;
  const [x = 0, y = 0, z = 0] = walk, span = place.span ?? 6.4 * (city.residentScale ?? 1);
  const ride = place.ride;
  ui.cityAnchor = place.anchor ? [...place.anchor] : (ride ? [((place.at[0] ?? 0)+(ride[0] ?? 0))/2,y+.4,((place.at[2] ?? 0)+(ride[2] ?? 0))/2] : [x,y+.4,z]);
  const cameraFor = (view?: PlatformView): SceneCamera => cityCamera([x-span,x+span,z-span,z+span],span*.45,{...ui,...view,zoom:1,orbitPan:{x:0,y:0}} satisfies CameraPose,
    space.clientWidth,space.clientHeight,ui.cityPlan,ui.cityAnchor);
  if (ride && !ui.cityPlan) Object.assign(ui, platformView(walk, ride, city, cameraFor));
  const end = cameraFor();
  const normal = cityCamera(city.frame || city.bounds, city.height, ui, end.w, end.h, ui.cityPlan);
  flight.flyTo(ui, start, end, scopeFit ?? normal.fit, draw, { minScale: normal.fit });
}

/** Moves the street camera to a ground point from the minimap (immediate on drag, shared transition on click). */
export function navigateStreetMinimap(
  x: number,
  z: number,
  immediate: boolean,
  city: DrawnStreetScene,
  space: HTMLElement,
  ui: StreetUi,
  from: SceneCamera | undefined,
  flight: CameraFlight,
  draw: () => void,
): void {
  if (!from) return;
  const homeBounds = city.frame || city.bounds;
  const normal = cityCamera(homeBounds, city.height, { ...ui, zoom: 1, orbitPan: { x: 0, y: 0 } }, space.clientWidth, space.clientHeight, ui.cityPlan);
  const targetZoom = Math.max(0.5, from.scale / Math.max(1e-6, normal.fit));
  const anchor: Point = [x, 0.4, z];
  ui.cityAnchor = [...anchor];
  ui.cityTarget = null;
  if (immediate) {
    flight.cancel();
    ui.zoom = targetZoom;
    ui.orbitPan = { x: 0, y: 0 };
    draw();
    return;
  }
  const end = cityCamera(homeBounds, city.height, { ...ui, zoom: targetZoom, orbitPan: { x: 0, y: 0 } }, space.clientWidth, space.clientHeight, ui.cityPlan, anchor);
  flight.flyTo(ui, from, end, normal.fit, draw, { minScale: normal.fit });
}

// The editor and view steps a found place can lead to.
export interface FoundPlaceSteps {
  open(id: string): unknown;
  go(id: string, personId?: string | null, building?: null, notify?: boolean, floor?: number): unknown;
  inspect(id: string, scroll?: boolean, person?: boolean, keepScene?: boolean): void;
  showLandmark(mark: Landmark): unknown;
  agentPose(id: string): ActorPose | null | undefined;
}
// A place chosen in the finder, with where an agent's home site is.
export interface FoundPlace extends FollowEntry { siteId?: string | undefined }

export function visitFoundPlace(entry: FoundPlace, city: DrawnStreetScene, { open, go, inspect, showLandmark, agentPose }: FoundPlaceSteps): unknown {
  if (entry.type !== "agent") return open(entry.id);
  const pose = agentPose(entry.id);
  const inside = pose?.inside;
  const building = inside && city.buildings.get(inside.id);
  const unit = (inside && building?.unitSites.find(site => site.floor === inside.floor && site.members.some(p => p.id === entry.id)))
    || building?.unitSites[0];
  const siteId = pose ? unit?.id : entry.siteId;
  if (siteId) go(siteId, entry.id, undefined, false, inside?.floor);
  else if (pose?.at && !pose.offstage) showLandmark({ id: entry.id, name: entry.name, at: pose.at });
  inspect(entry.id, true, true, true);
}

// Splits a scene anchor ("place/room") into its place id and optional room key when not itself a known place.
export function splitPlaceAnchor(
  id: string,
  known: (key: string) => boolean,
): { placeId: string; roomKey?: string | undefined } {
  const slash = id.indexOf("/");
  if (slash > 0 && !known(id)) return { placeId: id.slice(0, slash), roomKey: id };
  return { placeId: id };
}

export interface StreetOpenTarget {
  city: DrawnStreetScene;
  projectId: string;
  ui: StreetUi;
  visitBuilding(id: string): StreetBuilding | undefined;
  floorIndex(building: StreetBuilding): number;
  showLandmark?(mark: Landmark): boolean;
  go(id: string, personId?: string | null, building?: StreetBuilding | null, notify?: boolean, floor?: number, inPlace?: boolean): boolean;
}

// Opens a building, unit, visitable map building, underground station, district or station via the street view's go() action.
export function openStreetPlace(id: string, roomKey: string | undefined, target: StreetOpenTarget, inPlace = false): boolean {
  const siteMark = target.city.mapCity ? cityLandmarkSites(target.city.mapCity).find(site => site.id === id) : undefined;
  if (siteMark && target.showLandmark) {
    return target.showLandmark({ id: siteMark.id, name: siteMark.name, detail: siteMark.detail, at: siteMark.at, span: siteMark.span });
  }
  const visit = target.visitBuilding(id);
  if (visit) return target.go(target.projectId, null, visit, false, undefined, inPlace);
  // Clicking a street-level subway entrance opens its underground cutaway when baked station data exists.
  const stop = target.city.transit?.stations.get(id);
  if (stop && stop.mode === "subway" && target.city.mapCity) {
    const station = findUndergroundStation(target.city.mapCity, { near: [stop.at[0], stop.at[2]] });
    if (station) {
      const under = target.visitBuilding(undergroundStationId(station.id));
      if (under) return target.go(target.projectId, null, under, false, undefined, inPlace);
    }
  }
  if (roomKey) target.ui.buildingRoom = roomKey;
  const key = id.startsWith("@region/") ? id.slice(8) : id;
  const building = target.city.buildings.get(key);
  if (building && !target.city.places.has(key)) {
    const unit = building.unitSites.find(unit => unit.floor === target.floorIndex(building)) || building.unitSites[0];
    return unit ? target.go(unit.id, null, null, true, undefined, inPlace) : target.go(target.projectId, null, building, true, undefined, inPlace);
  }
  return target.go(key, null, null, true, undefined, inPlace);
}

// While someone is followed, opening a place points the follow's floor at its building and inspects it; the camera
// stays on the person.
export function pointWhileFollowing(id: string, target: { city: DrawnStreetScene; ui: StreetUi; inspect: WorldInspect;
  floorIndex(building: StreetBuilding): number; sync(): void; draw(): void }): void {
  const { city, ui } = target, building = city.buildings.get(id) ?? city.places.get(id)?.building;
  if (building && building.kind !== "park") {
    ui.cityTarget = building.id;
    if (ui.cityFloorPlace !== building.id) Object.assign(ui, { cityFloorPlace: building.id, cityFloor: 0 });
    target.sync();
    target.draw();
  }
  const unit = building && !city.places.has(id) ? (building.unitSites.find(unit => unit.floor === target.floorIndex(building)) || building.unitSites[0]) : undefined;
  target.inspect(unit?.id || id, false, true, true);
}
