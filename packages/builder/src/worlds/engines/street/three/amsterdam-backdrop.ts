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
import type { Backdrop } from "../../../shared/three/city-mesh.ts";

export { skippedBuilding } from "./amsterdam-backdrop-buildings.ts";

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
  drawBuildings(sink, { facades, red: redLightFronts(map) }, map.buildings, skip, options);
  drawTrees(sink, map.trees);
  return { flats: sink.result(), facades: facades.result(), detail: amsterdamDetail(map) };
}
