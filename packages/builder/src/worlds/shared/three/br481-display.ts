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
export interface DisplayMount { at: Vec3; right: Vec3; width: number; height?: number; rake?: number; ink?: Vec3; short?: boolean }

const AMBER: Vec3 = [1.72,1.33,-3.18]; // Warm, self-lit amber in the body colour encoding.

// Add only the front caps of the city's existing type to the indexed car body.
// No extra draw, canvas, texture request or per-frame layout.
export function mountDestination(text: string, mounts: readonly DisplayMount[], unit: number,
  vertices: number[], uv: number[], indices: number[], shortText?: string): void {
  const layoutCache = new Map<string, { ink: ReturnType<typeof cityMesh>; width: number }>();
  const glyphSet = (line: string, height: number) => {
    const key = `${height}|${line}`;
    let cached = layoutCache.get(key);
    if (!cached) {
      const ink = cityMesh();
      cached = { ink, width: drawSignLine(ink, line, { height, depth: 0 }) };
      layoutCache.set(key, cached);
    }
    return cached;
  };
  for (const { at, right, width: aperture, height, rake = 0, ink: [r, g, b] = AMBER, short } of mounts) {
    const line = short && shortText ? shortText : text;
    const h = height ?? .209;
    const { ink, width } = glyphSet(line, h);
    if (!(width > 0)) continue;
    const fit = Math.min(.95, aperture / width);
    const midY = height === undefined ? .1 : h * .48;
    const drawn = new Map<Point, number>();
    function vertex(point: Point): number {
      const known = drawn.get(point);
      if (known !== undefined) return known;
      const i = vertices.length / 6;
      const x = point[0]! * fit, y = point[1]! - midY;
      vertices.push((at[0] + right[0] * x - rake * y) * unit, (at[1] + y) * unit, (at[2] + right[2] * x) * unit, r, g, b);
      uv.push(.0625, .125, .79, 0);
      drawn.set(point, i);
      return i;
    }
    for (const { points } of ink.faces) {
      const a = vertex(points[0]!);
      for (let i = 2; i < points.length; i++) indices.push(a, vertex(points[i - 1]!), vertex(points[i]!));
    }
  }
}
