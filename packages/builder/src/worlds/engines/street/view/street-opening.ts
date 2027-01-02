import { openingDaylight, sceneLayout, type Society } from "@noopolis/model";
import { placeBounds, streetNavigation } from "../../../shared/layout/index.ts";
import { bodyCrowns, cutawayBuilder, openDetail, phoneTier, preloadAmsterdamStreetAssets, preloadStreetKit, prepareWaterNormalPixels, qualityProfile, releaseAmsterdamStreetAssets, releaseDetailLooks, releaseLibrary, renderRatio, robotBodyFrame, type WarmHints } from "../../../shared/three/index.ts";
import { chosenLook, decodeSteps, liveBodyLooks, renderLook, type WorkSteps } from "../../../core/index.ts";
import { releaseOtherGroundTriangles } from "../three/city-ground-triangles.ts";
import { releaseCityMaps } from "../layout/city-map-data.ts";
import { releaseMapLayout } from "../layout/city-map-layout.ts";
import { loadStreetIndex, releaseStreetTiles } from "../layout/city-street-tiles.ts";
import { releasePhotoFacades } from "../three/city-photo-state.ts";
import { releaseSurvey } from "../three/city-survey.ts";
import { ancientFinishes } from "../layout/ancient-finishes.ts";
import { waterLevel } from "../layout/city-canal-level.ts";
import { WATER_Y } from "../layout/city-map-levels.ts";
import { findCityById } from "../layout/city-registry.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { streetFamily } from "../layout/street-dressing.ts";
import { loadDoralDrawing } from "../three/doral-parts.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import { loadYardLook } from "../three/city-yards-late.ts";
import { loadCityStationScreens } from "../three/station-screens-cities.ts";
import { realRoofs } from "../three/street-real-roofs.ts";
import { loadSceneInSteps, scenePainter, type ScenePainter } from "../../../shared/view/index.ts";
import { createStreetWalkers } from "./street-walkers.ts";
import { streetLive } from "./street-live.ts";
import { followFraming } from "./street-follow-framing.ts";
import { streetFocus } from "./street-focus-lock.ts";
import { streetMapVisits } from "./street-map-visits.ts";
import { floorCamera } from "./street-view-adapters.ts";
import type { StreetUi } from "./street-view-types.ts";
import { primeOpeningTileIndex } from "./street-opening-tiles.ts";

// Only layouts and art sets that furnish their streets use these models.
// Amsterdam's Detailed street props and tiled index load strictly in Detailed look (0 bytes in Default look).
export const streetFurniture = (layout: string, artSet?: string): Promise<void> | undefined => {
  const family = streetFamily(layout) || streetFamily(artSet);
  const furniture = family ? preloadStreetKit() : loadDoralDrawing(layout);
  const screens = loadCityStationScreens(layout);
  const detail: Promise<unknown>[] = [];
  if (screens) detail.push(screens.catch(() => {}));
  if (family === "amsterdam" && renderLook() === "detailed") {
    detail.push(loadYardLook());
    if (chosenLook() === "detailed") detail.push(preloadAmsterdamStreetAssets(), loadStreetIndex("amsterdam"));
  }
  return detail.length ? Promise.all([furniture, ...detail]).then(() => {}) : furniture;
};

// Prepare the crowd, camera obstacles and authored opening floor before touching the pane.
// The first draw uses these same cutaway and body models, including its camera's choice of detail.
function* openingFloor(city: DrawnStreetScene, project: Society, ui: StreetUi, space: HTMLElement) {
  const framePeople = followFraming(city.buildings, city.mesh, space);
  const visits = streetMapVisits(city, id => cut.forget(id)), cut = cutawayBuilder(visits.owners(city.mesh));
  const { opens, building, floor } = streetFocus(project, ui, city.buildings);
  let openingMesh;
  if (opens && building && building.kind !== "park") {
    const camera = floorCamera(building, floor, placeBounds(building), building.shell.base + building.shell.height + 1.8,
      ui, space.clientWidth, space.clientHeight, null);
    while (!cut.ready(building, [floor], ui.yaw, ui.cityPlan, camera.scale)) yield;
    yield;
    const overlay = cut(building, floor, 1, ui.yaw, ui.cityPlan);
    openingMesh = overlay?.mesh;
    const floors = overlay?.layers.filter(layer => layer.alpha > 0 && (layer.floor === undefined || layer.floor === floor)).map(layer => layer.mesh) ?? [];
    const crown = bodyCrowns([], floors, city.mesh.looks, undefined, camera);
    for (const mesh of floors) for (const body of mesh.robotBodies) {
      crown(body.id);
      yield;
    }
    const bodies = robotBodyFrame(camera, city.mesh, overlay, undefined, qualityProfile().detailedRobots, building.id);
    for (const section of bodies.layers.values()) {
      for (const { mesh } of section.parts) while (!mesh.deriveVertices(750)) yield;
      yield;
    }
  }
  return { cut, visits, framePeople, openingMesh };
}

function warmHintsFor(project: Society): WarmHints | undefined {
  const skin = sceneLayout(project);
  const city = findCityById(skin);
  if (!city) return undefined;
  const terrain = Boolean(city.definition.terrain);
  const sunken = !terrain && waterLevel(skin) < WATER_Y;
  const ancientProfile = ancientFinishes(skin)?.profile ?? 0;
  const classical = cityStreetscape(skin)?.buildingDressing === "classical-masonry";
  const ancient = ancientProfile > 0 && classical ? true : ancientProfile === 0 && !classical ? false : undefined;
  return { terrain, sunken, ...(ancient !== undefined ? { ancient } : {}), portrait: liveBodyLooks(project).hasPerson ?? false, amsterdam: city.id === "amsterdam" };
}

/** Releases cached map, layout, survey, street, photo and prop data for departed cities. */
export function releaseCityData(keepCity?: string): void {
  if (!keepCity) releaseOtherGroundTriangles();
  releaseMapLayout(keepCity);
  releaseCityMaps(keepCity);
  releaseSurvey(keepCity);
  releaseStreetTiles(keepCity);
  releasePhotoFacades(keepCity);
  releaseDetailLooks(false);
  if (!chosenLook() && phoneTier()) releaseLibrary();
  if (keepCity !== "amsterdam") releaseAmsterdamStreetAssets();
}

const openCities = new Map<object, string>();
/** Keeps a city's data while a view draws it, and releases what no open view draws. The returned call closes the view:
 *  another one on the page (the world beside a camera feed) still reads the same map. */
export function holdCityData(city: string): () => void {
  const view = {}, releaseUnheld = (): void => {
    const held = new Set(openCities.values());
    if (held.size < 2) releaseCityData([...held][0]);
  };
  openCities.set(view, city);
  releaseUnheld();
  return () => { if (openCities.delete(view)) releaseUnheld(); };
}

function* primePrograms(painter: ScenePainter): WorkSteps<void> {
  while (!painter.use()) yield;
}

// Link the graphics programs while building the city. Plan the residents' floors as soon as its buildings exist.
export function* prepareStreetOpening(canvas: HTMLCanvasElement, space: HTMLElement, scene: WorkSteps<DrawnStreetScene>,
  project: Society, ui: StreetUi, layoutReady?: Promise<unknown>) {
  const releaseCity = holdCityData(sceneLayout(project));
  openDetail(sceneLayout(project));
  const painter = scenePainter(canvas);
  const roofs = realRoofs(sceneLayout(project));
  let playback: ReturnType<typeof streetLive> | undefined, ready = false;
  let preparing = true;
  let stopPriming: (() => void) | undefined;
  try {
    yield;
    painter.prepare(space.clientWidth, space.clientHeight, renderRatio());
    const hints = warmHintsFor(project), warm = painter.warm(hints);
    void warm?.then(() => decodeSteps(primePrograms(painter), () => !preparing)).catch(() => {});
    if (hints?.amsterdam && renderLook() === "detailed") void prepareWaterNormalPixels()?.catch(() => {});
    const faces = chosenLook() ? roofs.load() : undefined;
    if (layoutReady) yield layoutReady;
    const city = yield* scene;
    stopPriming = primeOpeningTileIndex(city.mesh.backdrop?.tiles);
    if (faces) yield* roofs.dressInSteps(city);
    const navigation = streetNavigation(city, project);
    openingDaylight(project);
    yield;
    playback = streetLive(canvas, city, project, navigation.resolve, createStreetWalkers(city, project));
    yield;
    const floor = yield* openingFloor(city, project, ui, space);
    preparing = false;
    yield* loadSceneInSteps(painter, warm, city.mesh, floor.openingMesh);
    ready = true;
    return { ...floor, city, navigation, playback, painter, roofs, releaseCity };
  } finally {
    preparing = false;
    // The playback view takes over tile work and touch handling after this handoff.
    stopPriming?.();
    if (!ready) { playback?.dispose(); painter.dispose(); releaseCity(); }
  }
}
