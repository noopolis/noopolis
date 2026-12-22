import type { Point, Vec3 } from "../layout/index.ts";
import { cityMesh } from "./city-mesh.ts";
import { drawSignLine } from "./city-sign-type.ts";
import type { TrafficPose } from "./traffic-models.ts";

// Regular through services on the mapped Stadtbahn, east then west. All four
// traverse the same central section. Use the train's direction even in a rear cab.
const termini = new Map([
  ["line-s3", ["S3 Erkner", "S3 Spandau"]],
  ["line-s5", ["S5 Strausberg Nord", "S5 Westkreuz"]],
  ["line-s7", ["S7 Ahrensfelde", "S7 Potsdam Hbf"]],
  ["line-s9", ["S9 Flughafen BER", "S9 Spandau"]],
]);

const amsterdamTermini = new Map([
  ["line-sprinter-zaandam", ["Amsterdam Centraal", "Zaandam"]],
  ["line-ic-direct", ["Amsterdam Centraal", "Rotterdam Centraal"]],
  ["line-ic-schiphol", ["Amsterdam Centraal", "Schiphol Airport"]],
]);

export function br481Destination(pose: TrafficPose): string | undefined {
  if (typeof pose.service !== "string" || pose.heading === undefined || !Number.isFinite(pose.heading)) return;
  return termini.get(pose.service)?.[Math.cos(pose.heading) > 0 ? 0 : 1];
}

export function nsSngDestination(pose: TrafficPose): string | undefined {
  if (typeof pose.service !== "string" || pose.heading === undefined || !Number.isFinite(pose.heading)) return;
  return amsterdamTermini.get(pose.service)?.[Math.cos(pose.heading) > 0 ? 0 : 1];
}

// The car supplies the board centres, reading directions, windscreen rake and lamp colour.
export interface DisplayMount { at: Vec3; right: Vec3; width: number; rake?: number; ink?: Vec3 }

const AMBER: Vec3 = [1.72,1.33,-3.18]; // Warm, self-lit amber in the body colour encoding.

// Add only the front caps of the city's existing type to the indexed car body.
// No extra draw, canvas, texture request or per-frame layout.
export function mountDestination(text: string, mounts: readonly DisplayMount[], unit: number,
  vertices: number[], uv: number[], indices: number[]): void {
  const ink = cityMesh();
  const width = drawSignLine(ink,text,{ height: .209, depth: 0 });
  for (const { at, right, width: aperture, rake = 0, ink: [r, g, b] = AMBER } of mounts) {
    const fit = Math.min(.95,aperture/width);
    const drawn = new Map<Point,number>();
    function vertex(point: Point): number {
      const known = drawn.get(point);
      if (known !== undefined) return known;
      const i = vertices.length/6;
      const x = point[0]!*fit, y = point[1]!-.1;
      vertices.push((at[0]+right[0]*x-rake*y)*unit,(at[1]+y)*unit,(at[2]+right[2]*x)*unit,r,g,b);
      uv.push(.0625,.125,.79,0);
      drawn.set(point,i);
      return i;
    }
    for (const { points } of ink.faces) {
      const a = vertex(points[0]!);
      for (let i=2; i<points.length; i++) indices.push(a,vertex(points[i-1]!),vertex(points[i]!));
    }
  }
}
