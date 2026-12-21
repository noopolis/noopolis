import { illuminated, type CityMesh, type Material, type MeshSink } from "./city-mesh.ts";
import type { Point } from "../layout/index.ts";

// One ring of a shell: centre x, y, z in metres, then its two radii.
export type Section = readonly [number, number, number, number, number];
type Pair = readonly [number, number];
// The city packs a position and a colour into six floats per vertex. A negative
// red carries the instance's enamel shade to WebGL; the software painter reads tint.
export const instanceEnamel = "#ff00ff";
export const alloy = "#bacac5";
export const graphite = "#354648";
export const joint = "#263838";

export function finishTintedMesh(mesh: CityMesh, radius: number): CityMesh {
  for (const face of mesh.faces) {
    const [red, green, blue] = face.paint.rgb;
    if (red === blue && green === 0) Object.assign(face, { tint: red });
  }
  const vertices = mesh.vertices;
  for (let i = 3; i < vertices.length; i += 6) {
    const red = vertices[i];
    if (red !== undefined && red === vertices[i + 2] && vertices[i + 1] === 0) vertices[i] = red * -1;
  }
  mesh.radius = radius;
  return mesh;
}

const rings = new Map<string, Pair[]>();
// A superellipse gives the rounded corners on a visor, boot or helmet.
export function ringPoints(sides: number, exponent = 1): Pair[] {
  const key = sides + "/" + exponent;
  let points = rings.get(key);
  if (!points) {
    points = Array.from({ length: sides }, (_, index): Pair => {
      const angle = 2 * Math.PI * index / sides;
      const x = Math.cos(angle), y = Math.sin(angle);
      return [Math.sign(x) * Math.abs(x) ** exponent, Math.sign(y) * Math.abs(y) ** exponent];
    });
    rings.set(key, points);
  }
  return points;
}

/** The light a face bakes in from three of its corners, by the way it faces. */
export function surfaceLight(a: Point, b: Point, c: Point): number {
  const [ax = 0, ay = 0, az = 0] = a, [bx = 0, by = 0, bz = 0] = b, [cx = 0, cy = 0, cz = 0] = c;
  const u = [bx - ax, by - ay, bz - az] as const;
  const v = [cx - ax, cy - ay, cz - az] as const;
  const x = u[1] * v[2] - u[2] * v[1];
  const y = u[2] * v[0] - u[0] * v[2];
  const z = u[0] * v[1] - u[1] * v[0];
  const length = Math.hypot(x, y, z) || 1;
  return Math.min(1.12, Math.max(.55, .81 - .27 * (x * .47 + y * .77 - z * .38) / length));
}

// Each section gives a centre in metres followed by its two radii. Y shells
// use X/Z radii, and X shells use Z/Y radii. The robot faces local +X. `shade` darkens (below 1) or lightens it.
export function shell(mesh: MeshSink, axis: "x" | "y", sections: readonly Section[], paint: Material, sides = 10,
  exponent = .77, shade = 1): void {
  const unit = ringPoints(sides, exponent);
  const layers = sections.map(([x, y, z, a, b]) => unit.map(([u, v]): Point =>
    axis === "y" ? [x + u * a, y, z + v * b] : [x, y + v * b, z + u * a]));
  for (let layer = 1; layer < layers.length; layer++) {
    const start = layers[layer - 1] ?? [], end = layers[layer] ?? [];
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      const [sj = [], sk = [], ek = [], ej = []] = [start[j], start[k], end[k], end[j]];
      mesh.face([sj, sk, ek, ej], paint, surfaceLight(sj, sk, ek) * shade);
    }
  }
  const first = layers[0], last = layers.at(-1);
  if (first) mesh.face(first, paint, .70 * shade);
  if (last) mesh.face(last, paint, (axis === "y" ? 1.04 : .97) * shade);
}

export function panel(mesh: MeshSink, x: number, y: number, z: number, width: number, height: number, paint: Material): void {
  const left = z - width / 2, right = z + width / 2;
  const top = y + height / 2, bottom = y - height / 2;
  mesh.face([[x, top, left], [x, top, right], [x, bottom, right], [x, bottom, left]], paint);
}

export function capsule(mesh: MeshSink, x: number, y: number, z: number, width: number, height: number, depth: number,
  paint: Material, sides = 10): void {
  shell(mesh, "x", [
    [x - depth, y, z, width * .81, height * .81],
    [x - depth * .56, y, z, width, height],
    [x, y, z, width * .91, height * .91],
  ], paint, sides, .7);
}

/** Raised tour-guide flag held on the robot's right side so tour leaders stand out above the group. */
export function drawTourGuideFlag(mesh: MeshSink): void {
  mesh.box(0.08, 0.44, 0.25, 0.032, 1.56, 0.032, graphite);
  mesh.box(0.08, 1.99, 0.25, 0.064, 0.064, 0.064, "#f5c965");
  mesh.box(-0.14, 1.56, 0.25, 0.44, 0.38, 0.032, illuminated("#e85d44"));
  mesh.box(-0.14, 1.71, 0.25, 0.445, 0.09, 0.038, illuminated("#fff4d6"));
}
