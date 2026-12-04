// The drawn form of city solids: the six-float vertex buffer (position and colour, a negative blue for lamps)
// and the vertex spans of each agent figure. Layout records the faces; this file only derives the buffers.
import { citySolids, faceCorners } from "../layout/city-solids.ts";
import type { CitySolids } from "../layout/city-solids.ts";
import type { OutfitId } from "@noopolis/model";
import type { DetailSource } from "./detail-tiles.ts";

export { anchorsOnly, appendFloorMesh, illuminated, materialRgb, projectRobotBodies } from "../layout/city-solids.ts";
export type { CitySolids, Lamp, Material, MeshFace, MeshOwner, MeshSink, Paint, Posture, SeatedBody } from "../layout/city-solids.ts";

export interface CityMesh extends CitySolids {
  readonly vertices: number[];
  readonly figures: Map<string, [number, number][]>;
  // A body model's reach from its origin, set by the robot and vehicle builders for culling.
  radius?: number;
  // The outfit a skin dresses each agent in, by person id, for the detailed bodies drawn over this scene.
  outfits?: ReadonlyMap<string, OutfitId>;
  // A static model drawn solid before the scene's own (a real map around it).
  backdrop?: Backdrop;
}

// A real map around a scene: everything flat or plain in the six-float vertices, and the walls whose windows the
// shader draws in ten-float facade vertices (facade-shader.ts). `detail` builds the street-level detail of the
// tiles near the camera once the view is zoomed in (detail-tiles.ts).
export interface Backdrop {
  readonly flats: Float32Array;
  readonly facades: Float32Array;
  readonly detail?: DetailSource;
  // The vertices a building the view opens takes in the two arrays, left out while it is open.
  holeOf?(id: string): BackdropHole | null;
}
// Vertex ranges [from, to) of the flat and facade arrays.
export interface BackdropHole { flats: (readonly [number, number])[]; facades: (readonly [number, number])[] }

// Extends solids in place with buffers that follow their faces. Faces are only ever appended, so each read
// converts the faces added since the last one; the solids keep their identity, owners and shell spans.
export function asMesh<T extends CitySolids>(solids: T): T & CityMesh {
  if ("vertices" in solids) return solids as T & CityMesh;
  const vertices: number[] = [], figures = new Map<string, [number, number][]>();
  let done = 0;
  const update = (): void => {
    const { faces } = solids;
    for (; done < faces.length; done++) {
      const face = faces[done];
      if (!face) continue;
      const { points, figure } = face;
      if (figure) {
        const start = vertices.length / 6, spans = figures.get(figure) || [], last = spans.at(-1);
        const end = start + (points.length - 2) * 3;
        if (last && last[1] === start) last[1] = end;
        else spans.push([start, end]);
        figures.set(figure, spans);
      }
      if (!faceCorners(points)) continue;
      const [r, g, b] = face.paint.rgb;
      // A negative blue carries the lamp flag in the existing six-float vertex.
      const blue = face.paint.emissive ? -1 - b : b;
      const first = points[0];
      if (!first) continue;
      for (let i = 1; i + 1 < points.length; i++)
        for (const p of [first, points[i], points[i + 1]]) if (p) vertices.push(...p, r, g, blue);
    }
  };
  return Object.defineProperties(solids, {
    vertices: { get: (): number[] => (update(), vertices) },
    figures: { get: (): Map<string, [number, number][]> => (update(), figures) },
  }) as T & CityMesh;
}

export const cityMesh = (): CityMesh => asMesh(citySolids());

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
