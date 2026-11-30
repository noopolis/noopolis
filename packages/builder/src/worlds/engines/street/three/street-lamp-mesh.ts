import type { CityMesh } from "../../../shared/three/city-mesh.ts";
import { lampGround } from "../layout/street-light-surfaces.ts";
import type { LampFace } from "../layout/street-light-surfaces.ts";
import type { LampSurface, Point3 } from "../layout/street-path-types.ts";

// Mark the actual top face as it is drawn. Lawn, water and furniture can cover
// these faces; only the uppermost surface beneath a light receives its colour.
function markPavement(mesh: CityMesh, first: number): void {
  const face = mesh.faces[first];
  if (face) face.pavement = true;
}

export function pavingBox(mesh: CityMesh, ...args: Parameters<CityMesh["box"]>): void {
  const first = mesh.faces.length;
  mesh.box(...args);
  markPavement(mesh, first);
}

export function pavingGround(mesh: CityMesh, ...args: Parameters<CityMesh["ground"]>): void {
  const first = mesh.faces.length;
  mesh.ground(...args);
  markPavement(mesh, first);
}

// A mesh corner is always three numbers.
const corner = (p: readonly number[]): Point3 => [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];

// The surfaces within a radius of a point, for placing a lamp on the ground beneath it.
export function lampSurfaces(mesh: CityMesh): (x: number, z: number, radius: number) => LampSurface[] {
  const faces = mesh.faces.map((f): LampFace => ({ points: f.points.map(corner), pavement: !!f.pavement, paint: f.paint }));
  return lampGround({ faces });
}
