import type { MeshFace, Paint, Point } from "../layout/index.ts";

const endGrain: Paint = { css: "#bca078", rgb: [.74, .63, .47], emissive: false };

// Split at the first ceiling. Keep the lower facade and project only the portion
// above the plane onto it, so sloping roofs and courtyards keep their outlines.
export function sectionFaces(face: MeshFace, height: number): MeshFace[] {
  const lower: Point[] = [], cap: Point[] = [];
  let previous = face.points.at(-1);
  if (!previous) return [];
  for (const point of face.points) {
    const y = point[1]!, last = previous[1]!;
    if ((last > height) !== (y > height)) {
      const t = (height - last) / (y - last);
      const edge = [previous[0]! + t * (point[0]! - previous[0]!), height, previous[2]! + t * (point[2]! - previous[2]!)];
      lower.push(edge); cap.push(edge);
    }
    if (y <= height) lower.push(point);
    else cap.push([point[0]!, height, point[2]!]);
    previous = point;
  }
  const parts: MeshFace[] = [];
  if (lower.length >= 3) parts.push({ ...face, points: lower });
  if (cap.length >= 3) parts.push({ ...face, points: cap, paint: endGrain });
  return parts;
}
