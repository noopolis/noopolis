// The great landmarks of the map in the backdrop (layout/city-map-landmarks.ts): a landmark not taken by a place
// (the Westerkerk and its tower) draws as its own model instead of plain walls. Its parts draw nothing of their own;
// the tile that holds its first part draws the whole model, under that part's span, so the building a cutaway opens
// leaves with it. The model's faces go in as flat triangles, their light already in their colour, its foot on the ground.
import { finishInk } from "../../../shared/three/index.ts";
import { buildingFinishes } from "../layout/ancient-finishes.ts";
import { citySolids, type CitySolids, type MeshFace } from "../../../shared/layout/index.ts";
import { withPlainColumns } from "../layout/ancient-column-style.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";

/** The landmark a building belongs to (its own, or its outline's), with the outline it is drawn from. */
export function landmarkOwner(map: CityMap, building: MapBuilding, outline: MapBuilding | undefined): MapBuilding | undefined {
  const whole = outline ?? building;
  return mapLandmark(map, whole) ? whole : undefined;
}

/** Whether this building draws its landmark: the landmark's first part, or the landmark itself when it has none. */
export const drawsLandmark = (building: MapBuilding, whole: MapBuilding): boolean =>
  whole.parts?.length ? whole.parts[0] === building.index : whole === building;

// Each landmark's triangles, built once per map: a tile built again finds them ready.
const built = new WeakMap<MapBuilding, Float32Array>();

// A material tag belongs to the whole triangle, including the cached models on streamed tiles.
export const solidTriangles = (m: CitySolids): Float32Array => faceTriangles(m.faces);

export function faceTriangles(faces: readonly MeshFace[]): Float32Array {
  const out: number[] = [];
  for (const { points, paint } of faces) {
    const [r, g, b] = paint.rgb;
    const blue = paint.emissive ? (paint.selfLit ? -3 - b : -1 - b) : b;
    for (let i = 1; i + 1 < points.length; i++)
      for (const p of [points[0]!, points[i]!, points[i + 1]!]) out.push(p[0] ?? 0, Math.max(GROUND_Y, p[1] ?? 0), p[2] ?? 0, finishInk(r, paint.finish), g, blue);
  }
  return new Float32Array(out);
}

// A landmark's triangles, built the first time anything asks and kept (drawing one runs its whole builder: ten milliseconds
// for the Berliner Dom's six thousand faces, more in a cold page).
function landmarkTriangles(map: CityMap, whole: MapBuilding): Float32Array {
  let triangles = built.get(whole);
  if (!triangles) {
    const m = citySolids();
    m.finishes = buildingFinishes(map.city, whole)?.palette;
    withPlainColumns(() => mapLandmark(map, whole)?.draw(m, map, whole));
    built.set(whole, triangles = solidTriangles(m));
  }
  return triangles;
}

/** One step of building the models of the map's landmarks before a tile asks for them, so the tile that holds one never
 *  spends its own turn on it (a cutaway opening a landmark builds that tile in the frame it opens). True when none is left. */
export function warmLandmarks(map: CityMap): () => boolean {
  const wholes = map.buildings.filter((b) => b.partOf === undefined && mapLandmark(map, b));
  let next = 0;
  return () => {
    while (next < wholes.length) {
      const whole = wholes[next++]!;
      if (built.has(whole)) continue;
      landmarkTriangles(map, whole);
      break;
    }
    return next >= wholes.length;
  };
}

/** Draws a landmark's model into the backdrop sink. */
export function drawLandmark(sink: BackdropSink, map: CityMap, whole: MapBuilding): void {
  sink.append(landmarkTriangles(map, whole));
}
