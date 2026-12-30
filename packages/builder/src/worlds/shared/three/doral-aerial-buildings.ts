// The houses under the air picture: walls from the ground to the measured eave and a roof that carries the picture.
import { BufferGeometry, Color, Float32BufferAttribute, ShapeUtils, Vector2, type MeshBasicMaterial } from "three";
import { CITY_UNIT } from "@noopolis/model";
import { AX0, AX1, AZ0, AZ1, GROUND_Y } from "./doral-aerial-geo.ts";
import type { Rect } from "./doral-aerial-ground.ts";

export interface RoofPolySpec {
  readonly idx: number;
  readonly eave10: number;
  readonly ridge10: number;
  readonly ring10: readonly number[];
}

type Corner = readonly [x: number, y: number, z: number];
const STUCCO = new Color(0xd8c39a), TOWN = new Color(0xc9c3b6);

function geometry(pos: number[], extra: number[], name: "uv" | "color", size: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute(name, new Float32BufferAttribute(extra, size));
  return g;
}

/** A four-corner house with a real ridge gets a hip roof along its long side, any other outline a level roof. */
function roofTriangles(pts: readonly Vector2[], eave: number, ridge: number): Corner[][] {
  const at = (p: Vector2, y: number): Corner => [p.x, y, p.y];
  if (pts.length === 4 && ridge - eave > 0.9 / CITY_UNIT) {
    const long = pts[0]!.distanceTo(pts[1]!) >= pts[1]!.distanceTo(pts[2]!) ? 0 : 1;
    const [a, b, c, d] = [0, 1, 2, 3].map(i => pts[(i + long) % 4]!) as [Vector2, Vector2, Vector2, Vector2];
    const inset = Math.min(0.5, (0.5 * b.distanceTo(c)) / Math.max(0.01, a.distanceTo(b)));
    const west = a.clone().lerp(d, 0.5), east = b.clone().lerp(c, 0.5);
    const r0 = at(west.clone().lerp(east, inset), ridge), r1 = at(east.clone().lerp(west, inset), ridge);
    const [ea, eb, ec, ed] = [at(a, eave), at(b, eave), at(c, eave), at(d, eave)];
    return [[ea, eb, r1], [ea, r1, r0], [ec, ed, r0], [ec, r0, r1], [eb, ec, r1], [ed, ea, r0]];
  }
  const level = eave + (ridge - eave) * 0.5;
  return ShapeUtils.triangulateShape([...pts], []).map(t => t.map(i => at(pts[i]!, level)));
}

/** Roofs with planar coordinates in the picture over the resort or the town around it, and plain walls shaded by the side they face. */
export function buildAerialHouses(polys: readonly RoofPolySpec[], town?: Rect): { roofs: BufferGeometry; walls: BufferGeometry } | null {
  const [x0, z0, x1, z1] = town ?? [AX0, AZ0, AX1, AZ1], paint = town ? TOWN : STUCCO;
  const roofPos: number[] = [], uv: number[] = [], wallPos: number[] = [], wallCol: number[] = [], wallAt: number[] = [];
  for (const spec of polys) {
    const pts: Vector2[] = [];
    for (let i = 0; i + 1 < spec.ring10.length; i += 2) pts.push(new Vector2(spec.ring10[i]! / 10, spec.ring10[i + 1]! / 10));
    if (pts.length > 2 && pts[0]!.distanceToSquared(pts[pts.length - 1]!) < 1e-4) pts.pop();
    if (pts.length < 3) continue;
    const eave = GROUND_Y + spec.eave10 / 10 / CITY_UNIT, ridge = GROUND_Y + Math.max(spec.ridge10, spec.eave10) / 10 / CITY_UNIT;
    const roof = roofTriangles(pts, eave, ridge), side = ShapeUtils.isClockWise(pts) ? -1 : 1;
    for (const corner of roof.flat()) {
      roofPos.push(...corner);
      uv.push((corner[0] - x0) / (x1 - x0), 1 - (corner[2] - z0) / (z1 - z0));
    }
    const top = roof[0]![0]![1];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!, q = pts[(i + 1) % pts.length]!, run = p.distanceTo(q);
      if (run < 1e-4) continue;
      const nx = side * (q.y - p.y) / run, nz = -side * (q.x - p.x) / run;
      const sun = Math.max(0, nx * 0.68 + nz * 0.32);
      for (const [v, y] of [[p, GROUND_Y], [q, GROUND_Y], [q, top], [p, GROUND_Y], [q, top], [p, top]] as const) {
        const shade = (0.44 + 0.52 * sun) * (y === GROUND_Y ? 0.8 : 1);
        wallPos.push(v.x, y, v.y);
        wallAt.push((v === p ? 0 : run) * CITY_UNIT, (y - GROUND_Y) * CITY_UNIT, (top - GROUND_Y) * CITY_UNIT);
        wallCol.push(paint.r * shade, paint.g * shade, paint.b * shade);
      }
    }
  }
  if (!roofPos.length) return null;
  const walls = geometry(wallPos, wallCol, "color", 3);
  walls.setAttribute("wallAt", new Float32BufferAttribute(wallAt, 3)); // metres along, metres up, height of the wall
  return { roofs: geometry(roofPos, uv, "uv", 2), walls };
}

/** Rows of windows with pale frames on the walls, by metres along the wall and metres up it. In the evening a third of them is lit. */
export function withWindows(mat: MeshBasicMaterial): MeshBasicMaterial {
  const display = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    display(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 wallAt;\nvarying vec3 vWall;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWall = wallAt;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWall;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 cell = vec2(fract(vWall.x / 3.6), fract(vWall.y / 3.3));
        float row = step(vWall.y, vWall.z - 0.9) * step(floor(vWall.y / 3.3) * 3.3 + 3.1, vWall.z);
        vec2 frame = step(vec2(0.24, 0.20), cell) * step(cell, vec2(0.76, 0.80)), glass = step(vec2(0.29, 0.25), cell) * step(cell, vec2(0.71, 0.75));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.18, frame.x * frame.y * row);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vec3(0.030, 0.042, 0.055), 0.9 * glass.x * glass.y * row);
        float home = fract(sin(dot(vec3(floor(vWall.x / 3.6), floor(vWall.y / 3.3), floor(vWall.z * 7.0)), vec3(12.99, 78.23, 37.72))) * 43758.55);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.58, 0.22) * (0.45 + 1.2 * fract(home * 9.0)), smoothstep(0.25, 0.7, uDoralNight) * step(home, 0.36) * glass.x * glass.y * row);`);
  };
  return mat;
}
