// The real map of Amsterdam's old centre around a scene, as a quadtree of tiles in four levels the scene painter
// streams in (shared/three/map-tiles.ts):
// - ground, 192-unit tiles at every zoom: the ground, canals with their quay edges, land cover, streets with their
//   sidewalks and junctions, and rails, in seven-float ground vertices drawn layer by layer (city-ground.ts),
//   and the bridges' parapets in six-float vertices (x, y, z, r, g, b);
// - blocks, 192-unit tiles from afar: each building as a plain block with a flat roof (city-backdrop-blocks.ts);
// - houses, 96-unit tiles nearer, each block tile standing in for its four until they are built: every building the
//   scene does not draw itself as a place, with gables, spires and party walls cut down, with trees drawn separately as instances (city-tree-field.ts);
// - detail, 48-unit tiles zoomed in: street-level detail (city-detail.ts).
// Walls go apart as ten-float facade vertices whose windows the shader draws, the red-light streets' ground floors
// glowing red. After dusk the street lamps and red windows light the ground and walls round them from a light map
// baked once (city-backdrop-light.ts). Each tile records the vertices every building takes, so a building opened in the cutaway, and those
// standing in front of it, can be left out of the solid city.
import { WAY_BRIDGE } from "../layout/city-map-format.ts";
import { BRIDGE_Y, GROUND_Y, VIADUCT_TRACK_Y, WATER_Y } from "../layout/city-map-levels.ts";
import { waterLevel } from "../layout/city-canal-level.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { findCityById } from "../layout/city-registry.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { cityMonumentTop } from "../layout/city-monument-builders.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { mapBuildingIndex } from "../layout/city-map-visit.ts";
import { findUndergroundStation, UNDERGROUND_PREFIX } from "../layout/city-map-underground.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import type { Backdrop, BuildingPrism, HorizonDraw, TileData, TileLevel, TileSpan, TileSource } from "../../../shared/three/index.ts";
import { amsterdamStreetAssetMask, amsterdamStreetAssetsPending, phoneTier, preloadAmsterdamStreetAssets, terrainGroundFloats } from "../../../shared/three/index.ts";
import { loadStreetIndex, streetDataEnabled, streetIndex, streetIndexPending } from "../layout/city-street-tiles.ts";
import { chosenLook, finishSteps, renderLook, type WorkSteps } from "../../../core/index.ts";
import { drawBuildingsInSteps, shellOf, type BuildingOptions } from "./city-backdrop-buildings.ts";
import { ancientFinishes } from "../layout/ancient-finishes.ts";
import { houseInteriors } from "./city-house-interiors.ts";
import { landmarkColumnLevel } from "./city-landmark-columns.ts";
import { detailedRome, laySlopes, MOST_RISE } from "./rome-roofs.ts";
import { drawRomanFronts } from "./rome-street-dressing.ts";
import { drawAncientLamps } from "./ancient-night.ts";
import { hasAncientNight } from "./ancient-props.ts";
import { drawClassicalNearDetails } from "./city-backdrop-ancient.ts";
import { landmarkOwner, warmLandmarks } from "./city-backdrop-landmarks.ts";
import { drawPortenoBuildingDetails, paintedFronts, streetFronts } from "./city-backdrop-porteno.ts";
import { drawCaminito } from "./city-caminito.ts";
import { drawBlocksInSteps } from "./city-backdrop-blocks.ts";
import { backdropGhosts, ghostLines } from "./city-backdrop-ghosts.ts";
import { BackdropIndex, GROUND_TILE, HOUSE_TILE } from "./city-backdrop-index.ts";
import { bakeLight } from "./city-backdrop-light.ts";
import { cityTreeField, remapReplanted } from "./city-tree-field.ts";
import { cityYardTreeField, yardSkipMapTrees } from "./city-yard-trees.ts";
import { joinedTrees } from "./city-paged-trees.ts";
import { drawYardStructuresInSteps } from "./city-yards-draw.ts";
import { yardLook } from "./city-yards-late.ts";
import { pompeiiGardenSkipMapTrees, pompeiiGardenTreeField } from "./pompeii-garden-trees.ts";
import { drawBridgeStructures } from "./city-bridge-structures.ts";
import { drawParapets } from "./city-bridge-parapets.ts";
import { drawBridgeArches, drawQuayWalls } from "./city-quay-walls.ts";
import { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";
import { drawTerrainFallbackLand } from "./city-backdrop-terrain.ts";
import { cityRange, plainHorizon } from "./city-range.ts";
import { buildHorizonDrawInSteps, horizonInLook } from "./city-backdrop-horizon.ts";
import { cityDetail } from "./city-detail.ts";
import { detailDressing } from "./city-detail-dressing.ts";
import { TILE as DETAIL_TILE } from "./city-detail-index.ts";
import { drawGroundInSteps } from "./city-ground.ts";
import { attachGroundTriangles, releaseOtherGroundTriangles } from "./city-ground-triangles.ts";
import { AMSTERDAM_CANAL_GROUND, AMSTERDAM_GROUND, groundPalette, Layer } from "./city-ground-layers.ts";
import { ancientPaintingLevels, ancientPaintingSpec } from "./city-paintings.ts";
import { hasPhotoFacades, isPhotoFacadeLoading, photoFacadeGeneration, photoFacadeLevels, photoFacadeSpec } from "./city-photo-facades.ts";
import { photoFacadeRestoredEdges, photoHouseRings, photoHousesLast } from "./city-photo-state.ts";
import { drawRailViaducts } from "./city-rail-viaduct.ts";
import { isSurveyed, surveyedTrees, surveyGroundPatch, sweepSurvey } from "./city-survey.ts";
import { surveyFarLevels } from "./city-survey-far.ts";
import { withYardTrees } from "./city-survey-trees.ts";
import { realDoral } from "./doral-look.ts";
import { doralDrawing } from "./doral-parts.ts";

export { shellPaint, skippedBuilding } from "./city-backdrop-buildings.ts";

// Canvas pixels per unit from which the houses replace the blocks.
export const HOUSES_FROM = 1.5;
// The highest a tree reaches over the ground.
const CROWN = 6.5;
/** How high street detail reaches: the catenary masts, or an elevated viaduct deck where a rail bridge or viaduct shops stand. */
export function streetDetailCeiling(map: CityMap): number {
  const elevated = map.rails.some((rail) => rail.kind === "rail" && (rail.flags & WAY_BRIDGE)) || !!cityStreetscape(map.city)?.viaductShops?.length;
  // Berlin's station halls stand on the viaduct: Friedrichstraße's roof ends 16.7 m above its rails.
  const overTracks = map.city === "berlin" && renderLook() === "detailed" ? 7.1 : 5.5;
  return Math.max(elevated ? Math.max(GROUND_Y + 3.6, VIADUCT_TRACK_Y + overTracks) : GROUND_Y + 3.6, GROUND_Y + cityMonumentTop(map.city)) +
    map.maxGroundOffset;
}

type BackdropOptions = BuildingOptions & { streamed?: boolean; framed?: boolean; interiors?: ReadonlyMap<string, number> | undefined };

/** The map's backdrop, leaving out the buildings in `skip` (and any outline's parts when the outline is in it). */
export function cityBackdrop(map: CityMap, skip: ReadonlySet<number>, options: BackdropOptions = {}): Backdrop {
  const index = new BackdropIndex(map, skip, options.streamed);
  const prisms = new WeakMap<MapBuilding, BuildingPrism>();
  const wholeHouses = new WeakMap<MapBuilding, NonNullable<BuildingPrism["whole"]>>();
  function wholeHouse(b: MapBuilding) {
    const outline = index.outlineOf(b);
    if (!outline) return undefined;
    let whole = wholeHouses.get(outline);
    if (!whole) {
      const parts = [outline, ...(outline.parts ?? []).flatMap(id => index.building(id) ?? [])];
      whole = { key: outline.index, top: GROUND_Y + Math.max(...parts.map(p => p.top)),
        parts: parts.map(p => ({ key: p.index, floor: GROUND_Y + p.base })) };
      wholeHouses.set(outline, whole);
    }
    return whole;
  }
  const top = index.top;
  // A district added past the city's first box leaves the depth range, and so the look of every earlier view, as it was.
  const [l, r, n, f] = map.core ?? map.bounds;
  const maxTerrain = map.maxGroundOffset;
  const hasBridgeRail = map.rails.some((rail) => rail.kind === "rail" && (rail.flags & WAY_BRIDGE));
  const groundCeiling = (hasBridgeRail ? Math.max(BRIDGE_Y + 0.4, VIADUCT_TRACK_Y + 2.5) : BRIDGE_Y + 0.4) + maxTerrain + (map.hasTerrain ? 1.2 : 0);
  const detailCeiling = streetDetailCeiling(map);
  const streetscape = cityStreetscape(map.city), classical = streetscape?.buildingDressing === "classical-masonry";
  const facadeMode = realDoral(map.city) ? -1 : classical ? 1 : streetscape?.altbauFronts ? 2 : streetscape?.balconies ? 3 : 0;
  const ancientMaterial = ancientFinishes(map.city)?.profile;
  const buildingDetail = classical || streetscape?.portenoPavement;
  const effectiveDetailCeiling = buildingDetail ? GROUND_Y + top : detailCeiling;
  const nearDetails = buildingDetail
    ? (sink: BackdropSink, column: number, row: number, spans: Map<number, TileSpan>): void => {
      const x0 = index.left + column * DETAIL_TILE, z0 = index.near + row * DETAIL_TILE;
      const x1 = x0 + DETAIL_TILE, z1 = z0 + DETAIL_TILE;
      const tileBuildings = index.housesIn([x0, x1, z0, z1]).filter(
        (b) => b.centre[0] >= x0 && b.centre[0] < x1 && b.centre[1] >= z0 && b.centre[1] < z1,
      );
      if (classical) {
        drawClassicalNearDetails(sink, map, tileBuildings, spans);
        if (hasAncientNight(map.city)) drawAncientLamps(sink, map, [x0, x1, z0, z1]);
        if (ancientMaterial === 1 && index.detail) drawRomanFronts(sink, map, index.detail, tileBuildings);
        return;
      }
      if (!index.detail) return;
      for (const building of tileBuildings) {
        const outline = index.outlineOf(building);
        if (landmarkOwner(map, building, outline)) continue;
        const shell = shellOf(building, outline, map.city), avenues = index.red.get(building.index);
        const start = sink.floats / 6;
        if (paintedFronts(map)?.has(building.index)) drawCaminito(sink, index.detail, building, shell.gable?.eave ?? shell.platform?.eave ?? shell.top);
        else drawPortenoBuildingDetails(sink, undefined, map.city, shell, streetFronts(index.detail, shell, avenues), avenues, index.detail);
        if (start < sink.floats / 6) spans.set(building.index, [start, sink.floats / 6, 0, 0]);
      }
    }
    : undefined;
  // Canals below their quays open at street level onto water drawn at its own depth (flat maps); the walls, hulls and
  // houseboats standing in it reach down to just under it.
  const water = waterLevel(map.city), low = Math.min(GROUND_Y, water - 0.05), sunken = !map.hasTerrain && water < WATER_Y ? { layer: Layer.water, lift: WATER_Y - water } : undefined;
  const extent = options.streamed || options.framed ? undefined : cityRange(map.bounds);
  const horizonSource = map.horizon ?? (extent && plainHorizon(extent));
  let horizonWork = horizonSource && buildHorizonDrawInSteps(map, horizonSource);
  let horizon: HorizonDraw | null = null;
  const doral = doralDrawing(map.city);
  const paintings = ancientPaintingSpec(map);
  const usesPhotoFacades = hasPhotoFacades(map.city), hasStreet = map.city === "amsterdam";
  const hasRoofModels = map.buildings.some((b) => Boolean(b.roofModel)), plainBlocks = !chosenLook() && phoneTier();
  const splitViaduct = map.city === "berlin" && !chosenLook() && renderLook() === "detailed";
  const streetGen = (): number => streetDataEnabled(map.city) ? index.syncStreet() + amsterdamStreetAssetMask() * 4 : 0;
  let streaming = false;
  const groundTriangles = map.hasTerrain
    ? attachGroundTriangles(map, index, (key) => groundOnly(map, index, key), () => streaming)
    : (releaseOtherGroundTriangles(map), undefined);
  const levels: TileLevel[] = [
      {
        keepOnRoofChange: true, size: GROUND_TILE, from: 0, floor: low, ceiling: groundCeiling,
        box: (column, row) => index.groundBoxes.get(index.keyAt(GROUND_TILE, column, row)) ?? null,
        build: (column, row) => finishSteps(groundTile(map, index, index.keyAt(GROUND_TILE, column, row), column, row, groundTriangles, !splitViaduct)),
        buildInSteps: (column, row) => {
          streaming = true;
          return groundTile(map, index, index.keyAt(GROUND_TILE, column, row), column, row, groundTriangles, !splitViaduct);
        },
        ...(hasStreet && { drawnFrom: () => streetDataEnabled(map.city) && Boolean(streetIndex(map.city)) }),
      },
      {
        ...(plainBlocks && { keepOnRoofChange: true }),
        size: GROUND_TILE, from: 0, until: HOUSES_FROM, floor: low, ceiling: GROUND_Y + top,
        shadowTop: () => GROUND_Y + top,
        box: (column, row) => index.blockBoxes.get(index.keyAt(GROUND_TILE, column, row)) ?? null,
        build: (column, row) => finishSteps(blockTile(map, index, index.keyAt(GROUND_TILE, column, row), plainBlocks)),
        buildInSteps: (column, row) => blockTile(map, index, index.keyAt(GROUND_TILE, column, row), plainBlocks),
        ...(hasRoofModels && !plainBlocks && { buildFastInSteps: (column, row) => blockTile(map, index, index.keyAt(GROUND_TILE, column, row), true) }),
      },
      {
        size: HOUSE_TILE, from: HOUSES_FROM, standIn: 1, floor: low, ceiling: GROUND_Y + Math.max(top, CROWN + maxTerrain),
        shadowTop: (column, row) => (index.houseTops.get(index.keyAt(HOUSE_TILE, column, row)) ?? low) + (detailedRome(map.city) ? MOST_RISE : 0),
        box: (column, row) => index.houseBoxes.get(index.keyAt(HOUSE_TILE, column, row)) ?? null,
        build: (column, row) => finishSteps(houseTile(map, index, index.keyAt(HOUSE_TILE, column, row), options)),
        buildInSteps: (column, row) => houseTile(map, index, index.keyAt(HOUSE_TILE, column, row), options),
        // A house beside a photographed one leaves its wall whole where the photo stands further back.
        drawnFrom: (column, row) => {
          if (map.city === "rome") return detailedRome(map.city);
          const photos = photoFacadeRestoredEdges(map.city), key = index.keyAt(HOUSE_TILE, column, row), box = photos && index.houseBoxes.get(key);
          const hasPhoto = box && [...photos.keys()].some((b) => {
            const [l, r, n, f] = map.buildings[b]!.box;
            return l < box[1] + 0.1 && r > box[0] - 0.1 && n < box[3] + 0.1 && f > box[2] - 0.1;
          });
          const street = hasStreet && streetDataEnabled(map.city) ? index.lateHouseTag(key) : 0;
          return street ? (hasPhoto ? `${photoFacadeGeneration()}:${street}` : street) : hasPhoto ? photos : false;
        },
      },
      cityDetail(() => {
        if (!index.detail) throw new Error("The backdrop's index is still being built");
        return index.detail;
      }, effectiveDetailCeiling, detailDressing(map, index, low, nearDetails), doral?.detailFrom),
      ...surveyFarLevels(map),
      ...(map.city === "pompeii" ? [houseInteriors(index, options.interiors), landmarkColumnLevel(map, index.left, index.near, DETAIL_TILE, GROUND_Y + top)] : []),
      ...ancientPaintingLevels(map, index),
      ...photoFacadeLevels(map, index, HOUSES_FROM),
  ];
  if (splitViaduct) {
    const elev = cityRailElevation(map), farViaduct = levels.length;
    const viaductBox = (column: number, row: number) => {
      const key = index.keyAt(GROUND_TILE, column, row), items = index.ground.get(key);
      return items && (items.rails.some((i) => elev.isElevatedRail(i))
        || items.cover.some((i) => map.cover[i]!.kind === "platform" && elev.platformYAt(map.cover[i]!) !== undefined))
        ? index.groundBoxes.get(key) ?? null : null;
    };
    levels.push(
      { keepOnRoofChange: true, size: GROUND_TILE, from: 0, until: HOUSES_FROM, floor: low, ceiling: groundCeiling,
        box: viaductBox, build: (column, row) => viaductTile(map, index, index.keyAt(GROUND_TILE, column, row), false) },
      { keepOnRoofChange: true, size: GROUND_TILE, from: HOUSES_FROM, standIn: farViaduct, floor: low, ceiling: groundCeiling,
        box: viaductBox, build: (column, row) => viaductTile(map, index, index.keyAt(GROUND_TILE, column, row), true) },
    );
  }
  const tiles: TileSource = {
    left: index.left, near: index.near, width: index.width, depth: index.depth,
    ...(map.hasTerrain && { groundFloats: terrainGroundFloats }),
    ...(map.city === "rome" && { generation: () => Number(detailedRome(map.city)) }),
    ...((usesPhotoFacades || hasStreet) && {
      generation: () => (usesPhotoFacades ? photoFacadeGeneration() : 0) + streetGen() * 1024,
      arriving: () => (usesPhotoFacades && isPhotoFacadeLoading(map.city)) || (hasStreet && (streetIndexPending(map.city) || amsterdamStreetAssetsPending())),
    }),
    ...(hasStreet && { approach: () => { if (!chosenLook() && streetDataEnabled(map.city)) { void loadStreetIndex(map.city); void preloadAmsterdamStreetAssets(); } } }),
    ...(isSurveyed(map.city) && { sweep: (idleMs) => { sweepSurvey(idleMs); } }),
    prepare() {
      if (horizonWork) {
        const next = horizonWork.next();
        if (!next.done) return false;
        horizon = next.value;
        horizonWork = undefined;
      }
      return index.prepare();
    },
    idle: warmLandmarks(map, skip, 2.5),
    levels,
  };
  const land = new BackdropSink(1 << 10);
  const palette = groundPalette(map.city), city = findCityById(map.city);
  if (map.hasTerrain) drawTerrainFallbackLand(land, map, palette.land.color);
  else land.polygon([map.outline], GROUND_Y, palette.land.color);

  let trees: ReturnType<typeof cityTreeField> | undefined;
  const buildTrees = (): ReturnType<typeof cityTreeField> => {
    if (trees !== undefined) return trees;
    if (realDoral(map.city)) return (trees = null); // Its scene draws the measured trees (doral-aerial-layer.ts).
    if (map.city === "pompeii") {
      const street = cityTreeField(map, pompeiiGardenSkipMapTrees(map));
      const garden = pompeiiGardenTreeField(map);
      const sources = [street, garden].filter((s): s is NonNullable<typeof s> => s !== null);
      return (trees = joinedTrees(sources));
    }
    const street = withYardTrees(map, cityTreeField(map, yardSkipMapTrees(map), remapReplanted(map, () => surveyedTrees(map.city))));
    const yard = cityYardTreeField(map);
    const look = yardLook(map), sources = [street, yard, look?.cityYardPlants(map) ?? null].filter((s): s is NonNullable<typeof s> => s !== null);
    const joined = sources.length > 1 ? joinedTrees(sources) : sources[0] ?? null;
    return (trees = look && joined ? look.withTileYards(map, joined, cityYardTreeField) : joined);
  };
  return {
    tiles,
    land: land.result(),
    reach: Math.max(-l, r) + Math.max(-n, f) + GROUND_Y + top + maxTerrain,
    ...(map.hasTerrain && { hasTerrain: true }),
    ...(sunken && { sunken }),
    ...(city && city.definition.era !== "ancient" && { trafficCity: map.city, streetSurface: {
      waterY: map.hasTerrain ? WATER_Y : water, waterLayer: Layer.water,
      quayGreen: palette.quayShadow.color[1], dutchBrick: palette === AMSTERDAM_GROUND || palette === AMSTERDAM_CANAL_GROUND,
      ...(map.city === "amsterdam" && { planarWater: true }),
    } }),
    groundPatch: () => doral ? doral.lawns : surveyGroundPatch(map.city),
    ...(map.city === "amsterdam" && { amsterdamSurface: true }),
    ...((map.city === "amsterdam" || map.city === "berlin") && {
      houseColors: { city: map.city, bounds: map.bounds, polygons: () => map.buildings, ...(facadeMode === 2 && { ironRails: true }) },
    }),
    ...(map.city === "berlin" && { shopFronts: { city: map.city, bounds: map.bounds } }),
    ...(map.city === "amsterdam" && { roofPhotos: { city: map.city } }),
    ...(city?.definition.plates && { plates: city.definition.plates }),
    ...(facadeMode && { facadeMode }),
    ...(ancientMaterial && { ancientMaterial }),
    ...(paintings && { paintings }),
    ...(doral && { venue: { open: doral.scene } }),
    ...(usesPhotoFacades && { photoFacades: () => photoFacadeSpec(map.city) }),
    ...(extent && { extent }),
    ...(horizonSource && { horizon: () => (horizon = horizonInLook(horizon)) }),
    ...((map.trees.length || map.yards?.trees.length || map.city === "pompeii") && { trees: buildTrees }),
    nearbyBuildings: box => index.housesIn(box).map(b => {
      const known = prisms.get(b);
      if (known) return known;
      const { floor, top } = shellOf(b, index.outlineOf(b), map.city);
      const whole = wholeHouse(b), ground = whole ? GROUND_Y + index.outlineOf(b)!.base : floor;
      const prism = { key: b.index, ring: b.rings[0]!, box: b.box, floor, top, ceiling: Math.min(whole?.top ?? top, ground + 1.25),
        ...(whole && { whole }) };
      prisms.set(b, prism);
      return prism;
    }),
    partsOf: (building) => [building, ...index.building(building)?.parts ?? []],
    buildingsOf(id) {
      const interior = options.interiors?.get(id);
      if (interior !== undefined) return [interior, ...index.building(interior)?.parts ?? []];
      if (id.startsWith(UNDERGROUND_PREFIX)) {
        const station = findUndergroundStation(map.city, { stationId: id });
        if (!station) return [];
        const hidden = new Set<number>();
        for (let i = 0; i < map.trees.length; i++) {
          const t = map.trees[i]!;
          if (inFootprint(t, [station.footprint])) hidden.add(-(i + 1));
        }
        // Lift surface buildings standing directly over the excavated pit (just as an opened building hides its own shell)
        // so they neither block the pit nor linger as floating wireframe cages across the open station.
        for (const b of map.buildings) {
          if (b.hidden || b.outline) continue;
          const whole = b.partOf !== undefined ? map.buildings[b.partOf] : b;
          if (!whole || !inFootprint(whole.centre, [station.footprint])) continue;
          hidden.add(whole.index);
          for (const part of whole.parts ?? []) hidden.add(part);
        }
        return [...hidden];
      }
      const building = index.building(mapBuildingIndex(id) ?? -1);
      return building ? [building.index, ...building.parts ?? []] : [];
    },
    ghosts: (focus, view, opened) => backdropGhosts(index, focus, view, new Set(opened)),
    ghostLines: (buildings) => ghostLines(index, buildings),
    light: view => view && options.streamed ? bakeLight(map, index.red) : index.light,
  };
}

function* groundOnly(map: CityMap, index: BackdropIndex, key: number): WorkSteps<{ ground: Float32Array; layers: number[] } | undefined> {
  const items = index.ground.get(key);
  if (!items || !index.detail) return undefined;
  return yield* drawGroundInSteps(map, index.detail, items, index.coverAt);
}

function* groundTile(
  map: CityMap, index: BackdropIndex, key: number, column: number, row: number,
  groundTriangles?: ReturnType<typeof attachGroundTriangles>, withViaduct = true,
): WorkSteps<TileData> {
  const items = index.ground.get(key), sink = new BackdropSink(items?.rails.length ? 1 << 14 : 1 << 12, map.city);
  if (!items || !index.detail) return { flats: sink.result() };
  const spans = new Map<number, TileSpan>();
  drawParapets(sink, items.ways.map((i) => map.ways[i]!), map.city, map, items.cover.map((i) => map.cover[i]!));
  if (withViaduct) drawRailViaducts(sink, map, items.rails, items.cover, index.detail, spans);
  drawQuayWalls(sink, map, items.water.map((i) => map.water[i]!));
  drawBridgeArches(sink, map, items.ways);
  drawBridgeStructures(sink, map, items.ways);
  yield;
  const drawn = yield* drawGroundInSteps(map, index.detail, items, index.coverAt);
  groundTriangles?.ingest(column, row, drawn.ground, drawn.layers);
  return { flats: sink.result(), props: sink.props, ...(spans.size && { spans }), ...drawn };
}

function viaductTile(map: CityMap, index: BackdropIndex, key: number, detailed: boolean): TileData {
  const items = index.ground.get(key), sink = new BackdropSink(1 << 14, map.city);
  if (!items || !index.detail) return { flats: sink.result() };
  const spans = new Map<number, TileSpan>();
  drawRailViaducts(sink, map, items.rails, items.cover, index.detail, spans, detailed);
  return { flats: sink.result(), castsShadow: true, ...(spans.size && { spans }) };
}

function* blockTile(map: CityMap, index: BackdropIndex, key: number, fast = false): WorkSteps<TileData> {
  const sink = new BackdropSink(1 << 16), facades = new FacadeSink(1 << 16), spans = new Map<number, TileSpan>();
  yield* drawBlocksInSteps(sink, facades, index.blocks.get(key) ?? [], spans,
    b => index.blockRings.get(b.index) ?? [], map.city, index.outlineOf, map, fast);
  return { block: true, flats: sink.result(), facades: facades.result(), spans };
}

function* houseTile(map: CityMap, index: BackdropIndex, key: number, options: BuildingOptions): WorkSteps<TileData> {
  const sink = new BackdropSink(1 << 16, map.city), facades = new FacadeSink(1 << 16), spans = new Map<number, TileSpan>();
  const owned = photoHousesLast(map.city, index.houses.get(key) ?? []);
  if (owned.length) {
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const { box } of owned) [x0, x1, z0, z1] = [Math.min(x0, box[0]), Math.max(x1, box[1]), Math.min(z0, box[2]), Math.max(z1, box[3])];
    const around = index.housesIn([x0 - 0.1, x1 + 0.1, z0 - 0.1, z1 + 0.1]);
    yield* drawBuildingsInSteps(sink, { facades, red: index.red, screens: index.screens, spans }, owned, around, index.outlineOf,
      hasPhotoFacades(map.city) ? { ...options, ringsBeside: (b) => photoHouseRings(map.city, b) } : options, map);
  }
  const sheds = index.yardSheds.get(key);
  if (sheds?.length) {
    yield;
    yield* drawYardStructuresInSteps(sink, map, sheds, [], []);
    const extensions = yardLook(map)?.yardExtensions(map, sheds);
    if (extensions?.length) {
      const around = extensions.flatMap(({ box }) => index.housesIn([box[0] - 0.1, box[1] + 0.1, box[2] - 0.1, box[3] + 0.1]));
      yield* drawBuildingsInSteps(sink, { facades, red: index.red }, extensions, [...new Set(around)], index.outlineOf, options, map);
    }
  }
  const flats = detailedRome(map.city) ? laySlopes(sink.result()) : sink.result();
  return { flats, ...(sink.props.length && { props: sink.props }), facades: facades.result(), spans, landmarks: sink.landmarks };
}
