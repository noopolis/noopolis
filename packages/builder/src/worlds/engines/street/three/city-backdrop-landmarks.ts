// The great landmarks of the map in the backdrop (layout/city-map-landmarks.ts): a landmark not taken by a place
// (the Westerkerk and its tower) draws as its own model instead of plain walls. Its parts draw nothing of their own;
// the tile that holds its first part draws the whole model, under that part's span, so the building a cutaway opens
// leaves with it. The model's faces go in as flat triangles, their light already in their colour, its foot on the ground.
import { finishInk, type TileProp } from "../../../shared/three/index.ts";
import { buildingFinishes } from "../layout/ancient-finishes.ts";
import { citySolids, type CitySolids, type MeshFace, type SolidInstance } from "../../../shared/layout/index.ts";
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

interface BuiltLandmark { readonly tris: Float32Array; readonly props: readonly TileProp[] }

// Each landmark's triangles and instanced sub-models, built once per map: a tile built again finds them ready.
const built = new WeakMap<MapBuilding, BuiltLandmark>();
// Canonical GPU-instanced sub-model prototypes shared across all landmarks (e.g. repeated classical statues).
const propModels = new Map<string, { readonly near: Float32Array; readonly far: Float32Array }>();

// A material tag belongs to the whole triangle, including the cached models on streamed tiles.
// Instanced TileProps (trafficPass=true) skip roofInk decoding, so callers pass useFinish=false for pure RGB.
export const solidTriangles = (m: CitySolids, clampGround = true, useFinish = true): Float32Array =>
  faceTriangles(m.faces, clampGround, useFinish);

export function faceTriangles(faces: readonly MeshFace[], clampGround = true, useFinish = true): Float32Array {
  const out: number[] = [];
  for (const { points, paint } of faces) {
    const [r, g, b] = paint.rgb;
    const blue = paint.emissive ? (paint.selfLit ? -3 - b : -1 - b) : b;
    const red = useFinish ? finishInk(r, paint.finish) : r;
    for (let i = 1; i + 1 < points.length; i++)
      for (const p of [points[0]!, points[i]!, points[i + 1]!])
        out.push(p[0] ?? 0, clampGround ? Math.max(GROUND_Y, p[1] ?? 0) : (p[1] ?? 0), p[2] ?? 0, red, g, blue);
  }
  return new Float32Array(out);
}

function appendTransformed(out: number[], verts: Float32Array, inst: SolidInstance): void {
  const c = Math.cos(inst.yaw), s = Math.sin(inst.yaw), k = inst.scale;
  const [ax, ay, az] = inst.at;
  for (let i = 0; i + 5 < verts.length; i += 6) {
    const px = verts[i]! * k, py = verts[i + 1]! * k, pz = verts[i + 2]! * k;
    out.push(ax + c * px - s * pz, Math.max(GROUND_Y, ay + py), az + s * px + c * pz, verts[i + 3]!, verts[i + 4]!, verts[i + 5]!);
  }
}

function prototypeOf(inst: SolidInstance, finishes: CitySolids["finishes"]): { readonly near: Float32Array; readonly far: Float32Array } {
  let pair = propModels.get(inst.key);
  if (!pair) {
    const nearM = citySolids();
    nearM.finishes = finishes;
    inst.buildNear(nearM);
    const near = solidTriangles(nearM, false, false);
    let far = near;
    if (inst.buildFar) {
      const farM = citySolids();
      farM.finishes = finishes;
      inst.buildFar(farM);
      far = solidTriangles(farM, false, false);
    }
    pair = { near, far };
    propModels.set(inst.key, pair);
  }
  return pair;
}

// A landmark's triangles and GPU-instanced repeated sub-models (count >= 2 in the landmark; 1-off sculptures bake
// inline into the landmark's flat mesh so they never add an extra instanced draw call).
function landmarkBuilt(map: CityMap, whole: MapBuilding): BuiltLandmark {
  let entry = built.get(whole);
  if (!entry) {
    const m = citySolids();
    m.finishes = buildingFinishes(map.city, whole)?.palette;
    m.instances = [];
    withPlainColumns(() => mapLandmark(map, whole)?.draw(m, map, whole));
    const counts = new Map<string, number>();
    for (const inst of m.instances) counts.set(inst.key, (counts.get(inst.key) ?? 0) + 1);
    const props: TileProp[] = [];
    const inline: number[] = [];
    for (const inst of m.instances) {
      const pair = prototypeOf(inst, m.finishes);
      if ((counts.get(inst.key) ?? 0) >= 2) {
        props.push({
          ...pair,
          at: inst.at,
          scale: inst.scale,
          yaw: inst.yaw,
          building: whole.index,
          masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: 1, ...(inst.keepFar && { keepFar: true }) },
        });
      } else {
        appendTransformed(inline, pair.near, inst);
      }
    }
    const base = solidTriangles(m);
    let tris = base;
    if (inline.length) {
      tris = new Float32Array(base.length + inline.length);
      tris.set(base, 0);
      tris.set(inline, base.length);
    }
    entry = { tris, props };
    built.set(whole, entry);
  }
  return entry;
}

/** One step of building backdrop-only landmark models before a tile asks for them, skipping society places in `skip`
 *  (which live in the base scene mesh, never in backdrop tiles). When `budgetMs > 0`, batches cheap landmarks inside
 *  the frame slice so large multi-district cities finish warming quickly without long tasks. True when none is left. */
export function warmLandmarks(map: CityMap, skip?: ReadonlySet<number>, budgetMs = 0): () => boolean {
  const wholes = map.buildings.filter((b) => b.partOf === undefined && !skip?.has(b.index) && mapLandmark(map, b));
  let next = 0;
  return () => {
    const start = budgetMs > 0 ? globalThis.performance.now() : 0;
    let builtAny = false;
    while (next < wholes.length) {
      const whole = wholes[next++]!;
      if (built.has(whole)) continue;
      landmarkBuilt(map, whole);
      builtAny = true;
      if (budgetMs <= 0 || globalThis.performance.now() - start >= budgetMs) break;
    }
    return next >= wholes.length && (!builtAny || next >= wholes.length);
  };
}

/** Draws a landmark's model and queues its GPU-instanced sub-models (e.g. repeated statues) into the backdrop sink. */
export function drawLandmark(sink: BackdropSink, map: CityMap, whole: MapBuilding): void {
  const entry = landmarkBuilt(map, whole);
  sink.landmarks.push({ start: sink.floats / 6, model: entry.tris });
  sink.append(entry.tris);
  for (const prop of entry.props) sink.props.push(prop);
}
