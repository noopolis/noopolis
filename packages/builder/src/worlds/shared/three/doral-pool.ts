import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from "three";
import { AX0, AX1, AZ0, AZ1, GROUND_Y } from "./doral-aerial-geo.ts";
import { DORAL_METRE_SCALE, DORAL_ORIGIN_BUILDER } from "./doral-entrance-placements.ts";

// Edges on the ground photograph, in metres from the fountain. Keep both basins below the stone coping.
type Plan = readonly (readonly [number, number])[];
const deck: Plan = [
  [-26, 107], [-27, 86], [-21, 65], [-4, 38], [4, 26], [22, 16], [44, 16], [58, 21], [65, 33],
  [58, 42], [57, 54], [42, 60], [32, 71], [19, 55], [9, 60], [-4, 76], [-2, 94], [10, 98],
  [21, 115], [8, 118], [-14, 115],
];
export const basins: Plan[] = [
  [[17, 47], [21, 46], [26, 51], [33, 50], [35, 44], [31, 39], [35, 33], [44, 32], [50, 37],
    [50, 47], [43, 51], [40, 56], [29, 55], [23, 57]],
  [[-17, 76], [-11, 77], [-6, 82], [-11, 94], [-5, 104], [2, 102], [9, 107], [10, 115],
    [0, 115], [-5, 109], [-13, 111], [-9, 102], [-19, 96], [-18, 91], [-11, 86]],
];

function outline(plan: Plan): Vector2[] {
  let ring = plan.map(([x, z]) => new Vector2(x, z));
  for (let k = 0; k < 2; k++) ring = ring.flatMap((p, i) => {
    const next = ring[(i + 1) % ring.length]!;
    return [.22, .78].map(t => p.clone().lerp(next, t));
  });
  return ring;
}

export function poolGeometry(): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], surface: number[] = [];
  function corner(p: Vector2, height: number, kind: number): void {
    const x = DORAL_ORIGIN_BUILDER[0] + p.x * DORAL_METRE_SCALE, z = DORAL_ORIGIN_BUILDER[2] + p.y * DORAL_METRE_SCALE;
    pos.push(x, GROUND_Y + height, z);
    uv.push((x - AX0) / (AX1 - AX0), (AZ1 - z) / (AZ1 - AZ0));
    surface.push(kind);
  }
  function fill(ring: Vector2[], holes: Vector2[][], height: number, kind: number): void {
    const points = [...ring, ...holes.flat()];
    for (const tri of ShapeUtils.triangulateShape(ring, holes)) {
      for (const i of tri.reverse()) corner(points[i]!, height, kind);
    }
  }
  const holes = basins.map(outline);
  fill(outline(deck), holes, .047, 0);
  for (const ring of holes) {
    const lip = ring.map((point, i) => {
      const along = ring[(i + 1) % ring.length]!.clone().sub(ring[(i + ring.length - 1) % ring.length]!).normalize();
      return point.clone().addScaledVector(new Vector2(-along.y, along.x), ShapeUtils.isClockWise(ring) ? -.32 : .32);
    });
    fill(ring, [lip], .047, 1);
    fill(lip, [], .037, 2);
    lip.forEach((p, i) => {
      const next = lip[(i + 1) % lip.length]!;
      corner(p, .047, 1); corner(next, .047, 1); corner(next, .037, 1);
      corner(p, .047, 1); corner(next, .037, 1); corner(p, .037, 1);
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setAttribute("basin", new Float32BufferAttribute(surface, 1));
  geometry.computeVertexNormals();
  return geometry;
}
