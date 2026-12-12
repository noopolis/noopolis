// The street view's debug pointer (core/world-debug.ts): the camera as drawn, what is under a canvas pixel, and a
// camera, cutaway and floor put back. Built on the first call, so a page without `?debug` never builds it.
import type { Society } from "@noopolis/model";
import { plainFacts, type WorldCamera, type WorldDebug, type WorldPoint, type WorldPose, type WorldProbe, type WorldVec } from "../../../core/index.ts";
import { screenToPlane, type SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMesh } from "../../../shared/three/index.ts";
import { placeAt } from "../../../shared/view/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { cityById } from "../layout/city-registry.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import type { StreetActor } from "../three/street-vehicle-picking.ts";
import type { StreetOverlay } from "./city-floor-view.ts";
import { mapBuildingProbe, mapThingAt, mapThingNamed, mapTile } from "./street-debug-map.ts";
import type { StreetMapVisits } from "./street-map-visits.ts";
import type { StreetPlayback } from "./street-playback-view.ts";
import { actorId } from "./street-view-adapters.ts";
import type { StreetUi } from "./street-view-types.ts";

export interface StreetDebugDeps {
  project: Society;
  ui: StreetUi;
  city: DrawnStreetScene;
  mesh: CityMesh;
  buildings: ReadonlyMap<string, StreetBuilding>;
  visits: StreetMapVisits;
  live: StreetPlayback;
  pane: HTMLElement;
  camera(): SceneCamera | undefined;
  surfaceAt(camera: SceneCamera, x: number, y: number): WorldVec | null;
  overlay(): StreetOverlay | null | undefined;
  faded(): ReadonlySet<string> | undefined;
  // Sets the scope the camera frames, as a visit does, and stops whatever moves the camera.
  setScope(id: string, building?: StreetBuilding | null): void;
  stop(): void;
  draw(): void;
}

const round = (n: number, places = 3): number => Math.round(n * 10 ** places) / 10 ** places;
const vec = (p: readonly number[] | undefined): WorldVec | undefined => p && [round(p[0] ?? 0), round(p[1] ?? 0), round(p[2] ?? 0)];
const record = (value: unknown): Readonly<Record<string, unknown>> | undefined =>
  value && typeof value === "object" ? value as Readonly<Record<string, unknown>> : undefined;
const ROBOTS = /robot|bot\b|android|drone|hexapod/, ANIMALS = /dog|cat|bird|pigeon|gull|duck|swan|horse|heron/;

export function streetDebug(d: StreetDebugDeps): WorldDebug {
  const { project, ui, city, mesh, buildings, visits, live } = d;
  const map: CityMap | undefined = city.mapCity ? cityMapFor(city.mapCity, city.mapArea) : undefined;
  const projection = city.mapCity ? cityById(city.mapCity).projection : undefined;
  const nameOf = (id: string): string | undefined => project.people.find(p => p.id === id)?.name ?? project.teams.find(t => t.id === id)?.name
    ?? buildings.get(id)?.name;
  const building = (id: string | null | undefined): StreetBuilding | undefined => id ? buildings.get(id) ?? visits.get(id) : undefined;
  const ground = (camera: SceneCamera, x: number, y: number, level = 0): WorldVec => vec(screenToPlane(camera, x, y, level)) ?? [0, 0, 0];
  const where = (at: WorldVec): string => map ? mapTile(map, at[0], at[2]) : "scene";

  function actorProbe(actor: StreetActor): WorldProbe | null {
    const id = actorId(actor);
    if (!id) return null;
    const at = vec(actor.at), origin = located(id);
    if (actor.vehicleId && !actor.body) {
      const pose = live.vehicles().get(actor.vehicleId);
      return { kind: "vehicle", id, name: actor.mode ?? pose?.vehicleModel, origin, layer: at && where(at),
        look: plainFacts({ model: pose?.vehicleModel, mode: pose?.mode ?? actor.mode, service: pose?.service, driver: pose?.driver }),
        pose: plainFacts(pose, ["id", "vehicleModel"]) };
    }
    const body = record(actor.body), look = record(body?.["look"]), lookId = typeof look?.["look"] === "string" ? look["look"] : undefined;
    const kind = !lookId || ROBOTS.test(lookId) ? "robot" : ANIMALS.test(lookId) ? "animal" : "person";
    const pose = live.agentPose(id), inside = record(pose?.["inside"]);
    return { kind, id, name: nameOf(id), place: typeof inside?.["id"] === "string" ? inside["id"] + " floor " + String(inside["floor"]) : undefined,
      origin, layer: at && where(at),
      look: plainFacts({ look: lookId ?? "robot", lookPose: look?.["pose"], hardware: body?.["hardware"], scale: actor.scale }),
      pose: plainFacts({ ...plainFacts(pose, ["id"]), posture: body?.["posture"], activity: body?.["activity"], heading: body?.["heading"], step: actor.step }) };
  }

  function sceneProbe(camera: SceneCamera, x: number, y: number): WorldProbe | null {
    const overlay = d.overlay(), inside = overlay?.inside;
    if (overlay && inside?.fixtures?.length) {
      const floor = ground(camera, x, y, inside.base ?? 0);
      let best: WorldProbe | null = null, distance = 0.9;
      inside.fixtures.forEach((fixture, i) => {
        const gap = Math.hypot((fixture.at[0] ?? 0) - floor[0], (fixture.at[2] ?? 0) - floor[2]);
        if (gap < distance) {
          distance = gap;
          best = { kind: "fixture", id: fixture.id ?? overlay.id + "/fixture/" + i, name: fixture.name, place: overlay.id + " floor " + inside.index,
            layer: "cutaway " + overlay.id + " floor " + inside.index, pose: { heading: round(fixture.heading) } };
        }
      });
      if (best) return best;
    }
    const faded = d.faded();
    const id = placeAt(mesh, camera, x, y, overlay ?? (faded ? { layers: [], ghostIds: faded } : null));
    if (id) {
      const owner = mesh.owners.get(id), b = building(id);
      const kind = buildings.has(id) || id.startsWith("map/") ? "building" : project.teams.some(t => t.id === id) ? "place" : "building part";
      return { kind, id, name: nameOf(id) ?? b?.name, place: b?.district,
        layer: owner ? "scene" : "cutaway " + (overlay?.id ?? "") + " floor " + (inside?.index ?? 0), look: plainFacts({ use: b?.use, kind: b?.kind }) };
    }
    const visit = visits.pick(camera, x, y);
    if (visit && map) return mapBuildingProbe(map, visit);
    return map ? mapThingAt(map, ground(camera, x, y)) : null;
  }

  function probe({ x, y }: WorldPoint): WorldProbe | null {
    const camera = d.camera();
    if (!camera) return null;
    const district = live.districtAt(x, y);
    if (district) return { kind: "district", id: district, name: nameOf(district), layer: "district titles" };
    const actor = live.actorAt(x, y);
    // Selection keeps its existing priority and hit boxes. Position comes from the rendered surface.
    const selected = (actor && actorProbe(actor)) || sceneProbe(camera, x, y);
    const at = d.surfaceAt(camera, x, y);
    if (selected) return { ...selected, at: at ?? ground(camera, x, y) };
    return at && { kind: "ground", id: "ground", at, layer: where(at) };
  }

  function located(id: string): WorldVec | undefined {
    const pose = live.agentPose(id) ?? live.vehicles().get(id);
    if (pose?.at) return vec(pose.at);
    const owner = mesh.owners.get(id), b = building(id);
    return vec(owner ? owner.min.map((n, i) => (n + (owner.max[i] ?? n)) / 2) : b?.anchor);
  }

  const screen = (at: WorldVec): WorldPoint | null => {
    const camera = d.camera(), p = camera?.project(at);
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: round(p.x, 1), y: round(p.y, 1) } : null;
  };

  return {
    city: city.mapCity ?? null,
    camera(): WorldCamera | null {
      const camera = d.camera();
      if (!camera) return null;
      const [fx = 0, fy = 0, fz = 0] = camera.front, overlay = d.overlay();
      return {
        focus: ui.focus, yaw: ui.yaw, tilt: ui.tilt, zoom: ui.zoom, pan: [ui.orbitPan.x, ui.orbitPan.y],
        anchor: ui.cityAnchor ? vec(ui.cityAnchor) : null, plan: !!ui.cityPlan, cutaway: ui.cityTarget ?? null,
        floorPlace: ui.cityFloorPlace ?? null, floor: ui.cityFloor ?? 0, room: ui.buildingRoom ?? null,
        width: camera.w, height: camera.h, scale: camera.scale,
        heading: round(Math.atan2(fx, fz) * 180 / Math.PI, 2), pitch: round(Math.asin(Math.max(-1, Math.min(1, fy))) * 180 / Math.PI, 2),
        target: ground(camera, camera.w / 2, camera.h / 2), eye: vec(camera.perspective?.eye),
        open: d.pane.dataset["cutaway"] || undefined, openFloor: overlay?.inside?.index,
      };
    },
    ground: ({ x, y }) => { const camera = d.camera(); return camera ? ground(camera, x, y) : null; },
    geo: (x, z) => projection ? projection.unproject(x, z) : null,
    screen,
    probe,
    where: (id) => located(id) ?? null,
    find(id) {
      const mapped = map && /^(map|tree|way|furniture)\//.test(id) ? mapThingNamed(map, id) : null;
      if (mapped) return mapped;
      const at = located(id), point = at && screen(at), found = point && probe(point);
      return found?.id === id ? found : at ? { kind: "unknown", id, name: nameOf(id), at } : null;
    },
    restore(pose: WorldPose) {
      d.stop();
      const open = building(pose.cutaway);
      Object.assign(ui, { yaw: pose.yaw, tilt: pose.tilt, zoom: pose.zoom, orbitPan: { x: pose.pan[0], y: pose.pan[1] },
        cityAnchor: pose.anchor ? [...pose.anchor] : null, cityPlan: !!pose.plan, buildingRoom: pose.room ?? null,
        cityFloorPlace: pose.floorPlace ?? null, cityFloor: pose.floor ?? 0, focus: pose.focus });
      d.setScope(pose.focus, pose.focus === pose.cutaway ? open : undefined);
      ui.cityTarget = pose.cutaway ?? null;
      d.draw();
    },
  };
}
