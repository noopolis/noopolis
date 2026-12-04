// The real map of Amsterdam's old centre as one static vertex buffer the scene renderer draws before the scene's
// own mesh: ground, canals with their quay edges, land cover, streets and bridges, rails, every building the scene
// does not draw itself as a place, and the elms. Six floats per vertex (x, y, z, r, g, b), three per triangle; the
// walls go apart as facade vertices whose windows the shader draws, the red-light streets' ground floors glowing red.
// Zoomed in, the view adds the street-level detail of the tiles near the camera (amsterdam-detail.ts).
import { GROUND_Y, WATER_Y, coverY } from "../layout/amsterdam-map-levels.ts";
import type { CoverKind } from "../layout/amsterdam-map-format.ts";
import type { AmsterdamMap } from "../layout/amsterdam-map-data.ts";
import { AMSTERDAM_WATER } from "../layout/skin-amsterdam.ts";
import { drawBuildings, type BuildingOptions } from "./amsterdam-backdrop-buildings.ts";
import { drawQuays, drawRails, drawTrees, drawWays } from "./amsterdam-backdrop-lines.ts";
import { BackdropSink, FacadeSink, rgb, type Rgb } from "./amsterdam-backdrop-sink.ts";
import { redLightFronts } from "../layout/amsterdam-red-light.ts";
import { amsterdamDetail } from "./amsterdam-detail.ts";
import type { Backdrop, BackdropHole } from "../../../shared/three/city-mesh.ts";
import { mapBuildingIndex } from "../layout/amsterdam-map-visit.ts";

export { shellPaint, skippedBuilding } from "./amsterdam-backdrop-buildings.ts";

const GROUND = rgb("#776a60");
const WATER = rgb(AMSTERDAM_WATER);
const COVER: Record<CoverKind, Rgb> = {
  square: rgb("#9c8d7e"),
  parking: rgb("#66625e"),
  grass: rgb("#647f47"),
  garden: rgb("#58733f"),
  trees: rgb("#4a6a3e"),
  flowerbed: rgb("#76683f"),
  playground: rgb("#a8916c"),
  pitch: rgb("#5a8446"),
  platform: rgb("#8d8780"),
  pier: rgb("#6b5848"),
  bridge: rgb("#7b6a5d"),
  construction: rgb("#958667"),
};

/** The map's backdrop, leaving out the buildings in `skip` (and any outline's parts when the outline is in it). */
export function amsterdamBackdrop(map: AmsterdamMap, skip: ReadonlySet<number>, options: BuildingOptions = {}): Backdrop {
  const sink = new BackdropSink(), facades = new FacadeSink();
  sink.polygon([map.outline], GROUND_Y, GROUND);
  for (const rings of map.water) sink.polygon(rings, WATER_Y, WATER);
  drawQuays(sink, map.water);
  for (const cover of map.cover) sink.polygon(cover.rings, coverY(cover.kind), COVER[cover.kind]);
  drawWays(sink, map);
  drawRails(sink, map);
  const spans = new Uint32Array((map.buildings.reduce((top, b) => Math.max(top, b.index), -1) + 1) * 4);
  drawBuildings(sink, { facades, red: redLightFronts(map), spans }, map.buildings, skip, options);
  drawTrees(sink, map.trees);
  return { flats: sink.result(), facades: facades.result(), detail: amsterdamDetail(map), holeOf: (id) => holeOf(map, spans, id) };
}

// The vertices a map building (or the parts it is mapped in) takes in the backdrop, by its view id.
function holeOf(map: AmsterdamMap, spans: Uint32Array, id: string): BackdropHole | null {
  const index = mapBuildingIndex(id) ?? -1, at = map.buildings[index];
  // The whole map lists buildings by index; a map cut down for a test finds them.
  const building = at?.index === index ? at : map.buildings.find((b) => b.index === index);
  if (!building) return null;
  const hole: BackdropHole = { flats: [], facades: [] };
  for (const index of building.parts?.length ? building.parts : [building.index]) {
    const [a = 0, b = 0, c = 0, d = 0] = spans.subarray(index * 4, index * 4 + 4);
    if (b > a) hole.flats.push([a, b]);
    if (d > c) hole.facades.push([c, d]);
  }
  return hole.flats.length || hole.facades.length ? hole : null;
}
