// The drawn form of city solids: the six-float vertex buffer (position and colour, a negative blue for lamps)
// and the vertex spans of each agent figure. Layout records the faces; this file only derives the buffers.
import { finishInk } from "./ancient-ink.ts";
import { citySolids, faceCorners } from "../layout/index.ts";
import type { BodyGait, CitySolids, AxisView, MeshFace, MeshSkin } from "../layout/index.ts";
import type { CityPlates, OutfitId } from "@noopolis/model";
import type { LiveLooks } from "../../core/index.ts";
import type { LightMap, TileSource } from "./map-tiles.ts";
import type { AncientMaterial, HorizonDraw, HouseColorSpec, RoofPhotoSpec, ShopFrontSpec, StreetSurface, SunkenWater, VenueSpec } from "./scene-frame.ts";
import type { PaintingAtlasSpec } from "./ancient-inscriptions-atlas.ts";
import type { PhotoFacadeAtlasSpec } from "./photo-facade-types.ts";
import type { TreeSource } from "./tree-field.ts";

export { anchorsOnly, appendFloorMesh, illuminated, materialRgb, projectRobotBodies, selfLit } from "../layout/index.ts";
export type { CitySolids, Lamp, Material, MeshFace, MeshOwner, MeshSink, Paint, Posture, SeatedBody } from "../layout/index.ts";

// Floors of this size prepare their packed GPU data before appearing on screen.
export const largeFloorFaces = 16_384;

export interface CityMesh extends CitySolids {
  readonly vertices: number[];
  readonly figures: Map<string, [number, number][]>;
  // Derives the buffers of up to `faces` more faces ahead of a read, for a caller that spreads the work over steps;
  // true once every face is in.
  deriveVertices(faces: number, packed?: boolean): boolean;
  // A floor prepared for display can go straight into its GPU format.
  readonly packedVertices?: Float32Array | undefined;
  // Hands that GPU format over and keeps no copy; asked again, makes the same from the faces.
  takeVertices?(): Float32Array;
  // The models it joins as they are, so their bounds are its own.
  readonly joins?: readonly CityMesh[] | undefined;
  // A body model's reach from its origin, set by the robot and vehicle builders for culling.
  radius?: number;
  // How a body look's model moves (body-gait.ts); unset for robots and vehicles.
  gait?: BodyGait;
  // How an idle body look's model was fitted to its furniture and how tall its legs stand: scale, dx, dy, leg height
  // (body-idle-pose.ts). Unset for a model in its own frame.
  idleFrame?: readonly number[];
  // Smooth normals, three floats per vertex, for a close-up body model lit as a rounded surface (look-smooth.ts).
  normals?: Float32Array;
  surfaceData?: Float32Array;
  // Instanced assets may share vertices between triangles. Baked scene spans remain unindexed.
  triangleIndices?: Uint16Array | Uint32Array;
  // How a person look's model is skinned to its skeleton (body-skeleton.ts), for a body posed at rest.
  skin?: MeshSkin;
  // The outfit a skin dresses each agent in, by person id, for the detailed bodies drawn over this scene.
  outfits?: ReadonlyMap<string, OutfitId>;
  // The body look each agent wears, by id, when the world picks any but the robot (looks only).
  looks?: LiveLooks;
  // A static model drawn solid before the scene's own (a real map around it).
  backdrop?: Backdrop;
}

// A real map around a scene, as tiles in levels of detail the painter streams in (map-tiles.ts): flat and plain parts
// in six-float vertices, walls in ten-float facade vertices whose windows the shader draws.
export interface BuildingPrism {
  key: string | number;
  // The detailed tile can split one house into wings. They share one slicing plane.
  whole?: { key: number; top: number; parts: readonly { key: number; floor: number }[] };
  ring: readonly (readonly [number, number])[];
  box: readonly [number, number, number, number];
  floor: number;
  ceiling: number;
  top: number;
  span?: readonly [number, number];
}

export interface BuildingSection { building: BuildingPrism; height: number }

export interface Backdrop {
  nearbyBuildings?(box: BuildingPrism["box"]): readonly BuildingPrism[];
  readonly tiles: TileSource;
  readonly refines?: TileSource;
  /** Runs once the tiles of a refining backdrop have finished streaming over the previous ones. */
  readonly onRefined?: () => void;
  // The L1 radius around the origin that holds all of it.
  readonly reach: number;
  // The ground (left, right, near, far) it draws past the world, when the view may zoom out to all of it (a paged city).
  readonly extent?: readonly [number, number, number, number];
  // The ground it covers, as six-float triangles (where the weather falls).
  readonly land: Float32Array;
  // The map buildings (by index) a view building takes, left out of the tiles while the view opens it.
  buildingsOf(id: string): readonly number[];
  // A map building with every part it draws it by, the ones a survey added too.
  partsOf?(building: number): readonly number[];
  // The buildings standing between the camera and an open floor, other than the `opened` ones.
  ghosts?(focus: BackdropFocus, view: AxisView, opened: readonly number[]): readonly number[];
  // Their contours as line segments in six-float vertices.
  ghostLines?(buildings: readonly number[]): Float32Array;
  // The night light of its lamps and windows. A view is supplied after dusk.
  light?(view?: AxisView): LightMap | null;
  // True when the map carries 3D terrain elevation (uses depth-tested ground rendering instead of flat stencil).
  readonly hasTerrain?: boolean;
  // Water sunk below the street, drawn through openings at street level (flat maps only).
  readonly sunken?: SunkenWater;
  // Facade shader style mode (0 = default, 1 = classical Roman brick/stucco masonry with ground tabernae).
  readonly facadeMode?: number;
  readonly ancientMaterial?: AncientMaterial;
  readonly streetSurface?: StreetSurface;
  readonly trafficCity?: string;
  // Optional far regional horizon terrain drawn before the city in its own depth pass.
  horizon?(): HorizonDraw | null;
  // Its trees as instances, when it draws them so rather than in its tiles (tree-field.ts); built on first ask.
  trees?(): TreeSource | null;
  readonly usesTreeAtlas?: boolean;
  // False while the view still has planting work to do before it can swap tree fields.
  prepareTrees?(ms: number, day?: number): boolean;
  // Optional ancient wall/floor paintings & inscription atlas spec (streamed via tile paintings/decals buffers).
  readonly paintings?: PaintingAtlasSpec;
  // True for Amsterdam canal-ring backdrops that use seasonal yard ground and aerial canal reflections.
  readonly amsterdamSurface?: boolean;
  // The finished models that stand in it and what draws them, in a city that has such a scene (Doral).
  readonly venue?: VenueSpec;
  // The number plates its vehicles wear in the Detailed look; without them they keep the models' yellow ones.
  readonly plates?: CityPlates | undefined;
  // Optional real-photo house facades atlas spec (Detailed look only, loaded lazily by distance).
  photoFacades?(): PhotoFacadeAtlasSpec | undefined;
  /** What the detailed ground shader gains for this city, once its code is in. */
  readonly groundPatch?: () => ((source: string) => string) | undefined;
  readonly houseColors?: HouseColorSpec;
  readonly shopFronts?: ShopFrontSpec;
  readonly roofPhotos?: RoofPhotoSpec;
}
// The open floor of a building in the cutaway: its footprint (x, z), the floor's height, optional sub-regions for
// multi-hall underground cutaways, and optionally a focused agent point.
export interface BackdropFocus {
  ring: readonly (readonly [number, number])[];
  floor: number;
  regions?: readonly { readonly ring: readonly (readonly [number, number])[]; readonly floor: number }[] | undefined;
  agent?: readonly [number, number, number] | undefined;
}

// Writes a face as triangles in six-float vertices from `offset` on; where the next one starts.
function writeFace(face: MeshFace, target: number[] | Float32Array, offset: number): number {
  const { points } = face;
  if (!faceCorners(points)) return offset;
  const [red, g, b] = face.paint.rgb, { way } = face.paint, r = finishInk(red, face.paint.finish);
  // The way of a grain goes with green and blue as the lay of a roof does (roof-cover-chunks.ts).
  const round = way === undefined ? 0 : 2 * way, lies = way === undefined ? 0 : 2;
  // A negative blue carries the lamp flag in the existing six-float vertex (-1 - b warm lamp, -3 - b self-coloured glow).
  const blue = face.paint.emissive ? (face.paint.selfLit ? -3 - b : -1 - b) : b + lies;
  // A negative green marks a window's view out (an outlook), lit by the daylight outside.
  const green = face.paint.outlook ? -1 - g : g + round;
  const first = points[0];
  if (!first) return offset;
  // A fan of triangles from the first corner, written straight in without per-face closures.
  const fx = first[0] ?? 0, fy = first[1] ?? 0, fz = first[2] ?? 0;
  const shade = face.paint.emissive || face.paint.outlook ? undefined : face.shade;
  if (shade) {
    const s0 = shade[0] ?? 1;
    for (let i = 1; i + 1 < points.length; i++) {
      const p1 = points[i]!, p2 = points[i + 1]!, s1 = shade[i] ?? 1, s2 = shade[i + 1] ?? 1;
      target[offset++] = fx; target[offset++] = fy; target[offset++] = fz;
      target[offset++] = finishInk(red * s0, face.paint.finish); target[offset++] = g * s0 + round; target[offset++] = b * s0 + lies;
      target[offset++] = p1[0] ?? 0; target[offset++] = p1[1] ?? 0; target[offset++] = p1[2] ?? 0;
      target[offset++] = finishInk(red * s1, face.paint.finish); target[offset++] = g * s1 + round; target[offset++] = b * s1 + lies;
      target[offset++] = p2[0] ?? 0; target[offset++] = p2[1] ?? 0; target[offset++] = p2[2] ?? 0;
      target[offset++] = finishInk(red * s2, face.paint.finish); target[offset++] = g * s2 + round; target[offset++] = b * s2 + lies;
    }
    return offset;
  }
  for (let i = 1; i + 1 < points.length; i++) {
    const p1 = points[i]!, p2 = points[i + 1]!;
    target[offset++] = fx; target[offset++] = fy; target[offset++] = fz; target[offset++] = r; target[offset++] = green; target[offset++] = blue;
    target[offset++] = p1[0] ?? 0; target[offset++] = p1[1] ?? 0; target[offset++] = p1[2] ?? 0; target[offset++] = r; target[offset++] = green; target[offset++] = blue;
    target[offset++] = p2[0] ?? 0; target[offset++] = p2[1] ?? 0; target[offset++] = p2[2] ?? 0; target[offset++] = r; target[offset++] = green; target[offset++] = blue;
  }
  return offset;
}

// Extends solids in place with buffers that follow their faces. Faces are only ever appended, so each read
// converts the faces added since the last one; the solids keep their identity, owners and shell spans.
export function asMesh<T extends CitySolids>(solids: T): T & CityMesh {
  if ("vertices" in solids) return solids as T & CityMesh;
  const vertices: number[] = [], figures = new Map<string, [number, number][]>();
  let done = 0, offset = 0, packed: Float32Array | undefined, taken = false;
  const reset = (): void => { packed = undefined; taken = false; offset = done = 0; figures.clear(); };
  const update = (limit = Infinity, pack = false): boolean => {
    if (packed ? packed.length !== solids.vertexCount * 6 : taken && done !== solids.faces.length) reset();
    if (done === solids.faces.length) return true;
    if (!packed) offset = vertices.length;
    if (pack && !packed && done === 0 && !vertices.length) packed = new Float32Array(solids.vertexCount * 6);
    const target = packed ?? vertices;
    const { faces } = solids, end = Math.min(faces.length, done + limit);
    for (; done < end; done++) {
      const face = faces[done];
      if (!face) continue;
      const { points, figure } = face;
      if (figure) {
        const start = offset / 6, spans = figures.get(figure) || [], last = spans.at(-1);
        const end = start + (points.length - 2) * 3;
        if (last && last[1] === start) last[1] = end;
        else spans.push([start, end]);
        figures.set(figure, spans);
      }
      offset = writeFace(face, target, offset);
    }
    return done >= faces.length;
  };
  return Object.defineProperties(solids, {
    vertices: { get: (): number[] => {
      // Editable meshes keep their original double precision, including a floor requested later for editing.
      if (packed || taken) reset();
      update();
      return vertices;
    } },
    packedVertices: { get: () => done === solids.faces.length && packed?.length === solids.vertexCount * 6 ? packed : undefined },
    takeVertices: { value: (): Float32Array => {
      update(Infinity, true);
      if (vertices.length) return new Float32Array(vertices);
      let whole = packed;
      if (!whole) {
        whole = new Float32Array(solids.vertexCount * 6);
        let at = 0;
        for (const face of solids.faces) at = writeFace(face, whole, at);
      }
      packed = undefined; taken = true;
      return whole;
    } },
    figures: { get: (): Map<string, [number, number][]> => (update(), figures) },
    deriveVertices: { value: update },
  }) as T & CityMesh;
}

export const cityMesh = (): CityMesh => asMesh(citySolids());

/** Lets a draw leave out what these owners' faces show, as it leaves out figures: their spans join the mesh's figures. */
export function hideableOwners(mesh: CityMesh, owners: ReadonlySet<string>): void {
  const { figures } = mesh;
  let at = 0;
  for (const id of owners) figures.set(id, []);
  for (const { points, owner } of mesh.faces) {
    const start = at;
    at += faceCorners(points);
    const spans = owner && at > start && owners.has(owner) ? figures.get(owner) : undefined, last = spans?.at(-1);
    if (last?.[1] === start) last[1] = at;
    else spans?.push([start, at]);
  }
}

// Vertex ranges of a mesh section that remain after the hidden figures are removed.
export function visibleSpans(figures: ReadonlyMap<string, readonly (readonly [number, number])[]> | null | undefined,
  hidden: Iterable<string> | null | undefined, first: number, end: number): [number, number][] {
  const cuts: (readonly [number, number])[] = [];
  for (const id of hidden || []) for (const span of figures?.get(id) || []) cuts.push(span);
  cuts.sort((a, b) => a[0] - b[0]);
  const spans: [number, number][] = [];
  let at = first;
  for (const [from, to] of cuts) {
    if (to <= at || from >= end) continue;
    if (from > at) spans.push([at, from]);
    at = Math.max(at, to);
  }
  if (at < end) spans.push([at, end]);
  return spans;
}
