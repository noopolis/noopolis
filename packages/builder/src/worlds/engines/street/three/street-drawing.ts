// The street scenes the view draws: the layout's scenes lettered with their names, with vertex buffers.
import { asMesh, drawSignLine, floatParkName, mountRoofName } from "../../../shared/three/index.ts";
import type { Backdrop, CityMesh, TrafficItem } from "../../../shared/three/index.ts";
import { societyOutfits, transportKindIds, transportKindOf } from "@noopolis/model";
import type { CharacterDressing, FurnitureDressing, HouseType, NetworkDressing, PlaceDressings, Society, TransportDressing, TransportKindId, TransportNetwork, VehicleModel } from "@noopolis/model";
import { liveBodyLooks, skins, decodeSteps, finishSteps, type WorkSteps } from "../../../core/index.ts";
import { cityBackdrop, shellPaint } from "./city-backdrop.ts";
import { openingCityDetailView, type OpeningDetailView } from "./city-opening-detail-view.ts";
import { collectLandmarkNightEffectsInSteps, type DrawnLandmarkEffect } from "./city-landmark-effects.ts";
import { collectVenueMeshes, type DrawnVenueMeshes } from "./pompeii-venue-meshes.ts";
import { amsterdamHall } from "./amsterdam-train-hall.ts";
import { trainShedBodies, trainShedBodiesInSteps } from "./city-train-sheds.ts";
import { birHakeimHall } from "./station-place-paris.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { cityOverview, loadCityPage, workingPageKeys } from "../layout/city-paged.ts";
import { pagedBackdrop } from "./city-paged-backdrop.ts";
import { withRealRoofsInSteps } from "../layout/city-map-real-roofs.ts";
import type { RoofedScene } from "./street-real-roofs.ts";
import { hasLandmarkNightEffects, mapLandmark } from "../layout/city-map-landmarks.ts";
import { mapVisits, type MapVisits } from "../layout/city-map-visit.ts";
import { pompeiiVisitFixtures } from "#pompeii-visit-fixtures";
import { streetMesh } from "../layout/city-blocks.ts";
import { metropolisScene, neighborhoodScene } from "../layout/street-models.ts";
import { streetFamily, type StreetDressing } from "../layout/street-dressing.ts";
import { doralDrawing } from "./doral-parts.ts";
import { streetSceneModelInSteps } from "../layout/street-paths-context.ts";
import type { NeighborhoodLayout, StreetScene } from "../layout/street-scene.ts";

// A real-map scene also carries the map buildings one may look into, its train sheds, and landmark night effects.
export type DrawnStreetScene = StreetScene<CityMesh> & {
  visits?: MapVisits;
  panBounds?: StreetScene["bounds"];
  sheds?: TrafficItem[];
  landmarkEffects?: DrawnLandmarkEffect[];
  // Scheduled venue meshes (Pompeii's theatre awning), drawn by the clock.
  venueMeshes?: DrawnVenueMeshes;
  // The backdrop under the map's surveyed roofs (street-real-roofs.ts).
  roofed?: RoofedScene["roofed"];
  plainBackdrop?: RoofedScene["plainBackdrop"];
  monuments?: RoofedScene["monuments"];
  // Draws the map around the scene anew when an authored station hall comes or goes (a look change, a file that fails).
  refresh?: () => void;
  openingDetails?: OpeningDetailView | undefined;
  drawnDetailParts?: number;
};
export type DrawnSceneBuilder = (project: Society, furniture?: boolean, includeDistricts?: boolean) => DrawnStreetScene;
// A builder that also builds in steps pausing between parts of the scene.
export type DrawnSceneModel = DrawnSceneBuilder & { inSteps(...args: Parameters<DrawnSceneBuilder>): WorkSteps<DrawnStreetScene> };

export const streetLettering: StreetDressing = {
  roofName: mountRoofName,
  parkName: floatParkName,
  boardName: (sink, name, line) => { drawSignLine(sink, name, line); },
};

// The same scene object, its solids now also a mesh; a real-map world gets the map around it as its backdrop.
export const drawnScene = (scene: StreetScene): DrawnStreetScene => finishSteps(drawnSceneSteps(scene));

// The same in steps: the mesh, the map around it, then its train sheds.
function* drawnSceneSteps(scene: StreetScene): WorkSteps<DrawnStreetScene> {
  const drawn: DrawnStreetScene = Object.assign(scene, { mesh: asMesh(scene.mesh) });
  if (drawn.mapSkip && drawn.mapCity) {
    yield;
    const map = cityMapFor(drawn.mapCity, drawn.mapArea);
    const city = drawn.mapCity, overview = cityOverview(city);
    const skip = drawn.mapSkip, options = { framed: !!(overview || drawn.mapArea), interiors: drawn.mapInteriors };
    // A paged city's world sits on its working map, the rest of the city streamed in around it (city-paged-backdrop.ts).
    const around = (base: Backdrop): Backdrop => overview
      ? pagedBackdrop(base, map, { city, overview, working: workingPageKeys(city), loadPage: (key) => loadCityPage(city, key) })
      : base;
    let renderedMap = map;
    const backdrop = cityBackdrop(renderedMap, skip, options);
    if (backdrop.venue) backdrop.venue.spans = doralDrawing(city)?.venueSpans(drawn.buildings, [...skip].map((index) => map.buildings[index]!));
    if (!overview) {
      drawn.plainBackdrop = () => around(cityBackdrop(renderedMap, skip, options));
      drawn.roofed = function* (file) {
      const roofed = yield* withRealRoofsInSteps(renderedMap, file);
      yield;
      // The churches and public buildings of the scene stand in their surveyed form too: the map draws them.
      const own = [...drawn.mapMonuments ?? []].filter(([, { index }]) => roofed.buildings[index]?.roofModel);
      drawn.monuments = new Set(own.map(([, { first }]) => first));
      const surveyed = new Set(own.flatMap(([, { index }]) => [index, ...roofed.buildings[index]!.parts ?? []]));
      return cityBackdrop(roofed, new Set([...skip].filter((index) => !surveyed.has(index))),
        { ...options, interiors: new Map([...drawn.mapInteriors ?? [], ...own.map(([id, { index }]) => [id, index] as const)]) });
      };
    }
    if (backdrop.extent) drawn.panBounds = [...backdrop.extent];
    // A close opening frame sets the initial zoom. Dragging can still reach the mapped streets.
    else if (drawn.frame && !drawn.mapArea) drawn.panBounds = [...map.bounds];
    drawn.mesh.backdrop = around(backdrop);
    if (city === "paris") {
      let hall = !!birHakeimHall(map);
      drawn.refresh = () => {
        const stands = !!birHakeimHall(map);
        if (stands === hall) return;
        hall = stands;
        drawn.mesh.backdrop = around(cityBackdrop(map, skip, options));
        drawn.sheds = trainShedBodies(map);
      };
    }
    if (city === "amsterdam") {
      let hasSectionRoofs = false;
      drawn.openingDetails = openingCityDetailView(map, async (next, parts, signal) => {
        const updated = cityBackdrop(next, skip, options);
        // A refinement reuses the active tile stream, so its replacement index must be ready first.
        await decodeSteps((function* () {
          while (updated.tiles.prepare && !updated.tiles.prepare()) yield;
        })(), () => signal.aborted);
        if (signal.aborted) return;
        renderedMap = next;
        const previous = drawn.mesh.backdrop;
        // Keep the tiles on screen until their replacements are ready, including late garden geometry.
        // The block level already has the streamed roofs and does not draw yards.
        if (hasSectionRoofs && backdrop.blockRoofVersions) updated.keepBlockRoofs?.(backdrop.blockRoofVersions);
        const levels = updated.tiles.levels.map((level, i) => ({ ...level, keepOnRoofChange: hasSectionRoofs && i === 1 }));
        const tiles = { ...updated.tiles, levels };
        const refined = {
          ...updated, tiles, ...(previous && { refines: previous.tiles }),
          onRefined: () => {
            drawn.drawnDetailParts = parts;
            delete (refined as { refines?: Backdrop["tiles"] }).refines;
            delete (refined as { onRefined?: () => void }).onRefined;
          },
        };
        drawn.mesh.backdrop = refined;
        drawn.openingDetails = undefined;
      }, (buildings, onDrawn) => {
        if (!buildings.length) return;
        hasSectionRoofs = true;
        backdrop.addRoofs?.(buildings, () => {
          drawn.drawnDetailParts = (drawn.drawnDetailParts ?? 0) + 1;
          onDrawn();
        });
      });
      let own = amsterdamHall(map);
      drawn.refresh = () => {
        if (own === amsterdamHall(map)) return;
        own = !own;
        drawn.mesh.backdrop = around(cityBackdrop(renderedMap, skip, options));
        drawn.sheds = trainShedBodies(map);
      };
    }
    const visits = mapVisits(map, drawn.mapSkip, (b) => shellPaint(b, map.city));
    drawn.visits = map.city === "pompeii"
      ? pompeiiVisitFixtures().withPompeiiDomusVisits(map, visits, (b) => !!mapLandmark(map, b))
      : visits;
    yield;
    drawn.sheds = yield* trainShedBodiesInSteps(map);
    const venues = collectVenueMeshes(map);
    if (venues) drawn.venueMeshes = venues;
    if (hasLandmarkNightEffects(map.city)) {
      yield;
      const effects = yield* collectLandmarkNightEffectsInSteps(map);
      if (effects.length) drawn.landmarkEffects = effects;
    }
  }
  return drawn;
}

export const drawnMetropolisScene: DrawnSceneBuilder = (project, furniture, includeDistricts) =>
  drawnScene(metropolisScene(project, furniture, includeDistricts, streetLettering));
export const drawnNeighborhoodScene: DrawnSceneBuilder = (project, furniture, includeDistricts) =>
  drawnScene(neighborhoodScene(project, furniture, includeDistricts, streetLettering));

// A neighborhood's lettered mesh alone, for tests that click on a drawn place.
export const drawnNeighborhoodMesh = (city: NeighborhoodLayout): CityMesh => asMesh(streetMesh(city, streetLettering));

// What a skin dresses a street layout with: network surfaces, street furniture and each transport kind's vehicles.
export interface StreetSkin {
  artSet?: string;
  networks?: Readonly<Partial<Record<TransportNetwork, NetworkDressing>>>;
  furniture?: Readonly<FurnitureDressing>;
  places?: Readonly<PlaceDressings>;
  characters?: Readonly<CharacterDressing> | undefined;
  houseType?: HouseType | undefined;
  transport?: Readonly<Partial<Record<TransportKindId, Readonly<TransportDressing>>>>;
}

const captureClean = (): boolean =>
  typeof globalThis.location?.search === "string" && new URLSearchParams(globalThis.location.search).get("capture") === "landing";

// The scenes of a layout, drawn in a skin's dressing and, when the skin dresses another skin's layout, in its own
// architecture: roofs, walls, roads, signs and vehicles, over the same lots and paths. Each scene lists what it dressed.
export function drawnStreetModel(kind: string, skin: StreetSkin = {}, architecture = skin.artSet === "modern" ? undefined : skin.artSet): DrawnSceneModel | undefined {
  const build = streetSceneModelInSteps(kind), transport = skin.transport ?? {};
  const vehicleModels: Partial<Record<TransportKindId, VehicleModel>> = {};
  for (const id of transportKindIds) {
    const model = transport[id]?.model;
    if (model) vehicleModels[id] = model;
  }
  const lineName = (mode: string): string => {
    const id = transportKindOf(mode);
    return (id && transport[id]?.name) || mode;
  };
  const lineColor = (mode: string): string | undefined => {
    const id = transportKindOf(mode);
    return id ? transport[id]?.color : undefined;
  };
  if (!build) return undefined;
  const sceneSteps = build;
  function* inSteps(project: Society, furniture?: boolean, includeDistricts?: boolean): WorkSteps<DrawnStreetScene> {
    const inventory = new Set<string>();
    const hideSigns = captureClean();
    const dressing: StreetDressing = { ...streetLettering, ...(hideSigns && { parkName: () => {} }), networks: skin.networks ?? {}, furniture: skin.furniture, places: skin.places, architecture,
      furnitureCity: streetFamily(kind) ?? streetFamily(architecture),
      ...(skin.houseType && { houseType: skin.houseType }),
      inventory, lineName, lineColor, roofName: hideSigns ? () => {} : (solids, place) => { mountRoofName(solids, place, architecture); } };
    const teams = new Map(project.teams.map(team => [team.id, team]));
    const districtArt = new Map<string, StreetDressing>();
    const localSkin = (id: string) => {
      for (let group = teams.get(id); group && group.id !== project.rootGroupId; group = teams.get(group.parentId ?? "")) {
        const part = skins.get(group.sceneRenderer ?? "");
        if (part?.engine === "street") return part;
      }
    };
    dressing.forPlace = (id, district) => {
      const part = localSkin(id) ?? localSkin(district);
      if (!part) return;
      const existing = districtArt.get(part.id);
      if (existing) return existing;
      const art = part.artSet;
      const local: StreetDressing = {
        ...dressing, architecture: art, places: part.places, furniture: part.furniture, networks: part.networks ?? {},
        ...(part.houseType && { houseType: part.houseType }),
        roofName: hideSigns ? () => {} : (solids, place) => { mountRoofName(solids, place, art); },
      };
      districtArt.set(part.id, local);
      return local;
    };
    const built = yield* sceneSteps(project, furniture, includeDistricts, dressing);
    yield;
    const scene = yield* drawnSceneSteps(built);
    if (architecture) scene.dressedAs = architecture;
    scene.vehicleModels = vehicleModels;
    if (transport.train?.trains) scene.trainSets = transport.train.trains;
    scene.dressed = inventory;
    // The agents' clothes are looks only: the session never builds with them.
    scene.mesh.outfits = societyOutfits(project, skin.characters);
    scene.mesh.looks = liveBodyLooks(project, undefined, scene.mapCity);
    return scene;
  }
  const model: DrawnSceneBuilder = (project, furniture, includeDistricts) => finishSteps(inSteps(project, furniture, includeDistricts));
  return Object.assign(model, { inSteps });
}
