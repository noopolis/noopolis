// The number plates of a city's vehicles, without a number: their colour, and the blue strip of the countries that have
// one, on the left seen from the plate or on both ends. The fleet's models are painted with a yellow plate of four corners.
import type { CityPlates } from "@noopolis/model";
import { materialRgb } from "./city-mesh.ts";

/** The paint of a plate in the fleet's models. */
export const PLATE_PAINT = "#f3cc63";
export const PLATE_STRIP = 0x123896;
/** How much of a plate one strip takes. */
const STRIP_SHARE = 1 / 8;
/** A point in the plain tile of the vehicles' surface picture: the plate's own tile carries characters. */
const PLAIN = [.0625, .125] as const;

/** Paints the plates of a model, given its plates' corners, and lays their strips a hair in front of them. */
export function fitPlates(vertices: number[], surface: number[], triangles: number[], corners: readonly number[], { color, strip }: CityPlates): void {
  const paint = materialRgb(color), blue = materialRgb("#" + PLATE_STRIP.toString(16)), last = triangles.length;
  for (const front of [1, -1]) {
    const plate = corners.filter((corner) => vertices[corner * 6]! * front > 0);
    for (const corner of plate) {
      vertices.splice(corner * 6 + 3, 3, ...paint);
      surface.splice(corner * 4, 2, ...PLAIN);
    }
    if (!strip || !plate.length) continue;
    const across = plate.map((corner) => vertices[corner * 6 + 2]!), low = Math.min(...across), wide = Math.max(...across) - low;
    // A vehicle drives along +x with z to its right, so the left of its front plate lies at +z.
    for (const side of strip === "both" ? [front, -front] : [front]) {
      const outer = side > 0 ? low + wide : low, made = new Map<number, number>();
      for (const corner of plate) {
        const [x = 0, y = 0, z = 0] = vertices.slice(corner * 6), at = Math.abs(z - outer) < wide / 2 ? outer : outer - side * wide * STRIP_SHARE;
        made.set(corner, vertices.length / 6);
        vertices.push(x + front * wide / 120, y, at, ...blue);
        surface.push(...surface.slice(corner * 4, corner * 4 + 4));
      }
      for (let i = 0; i < last; i += 3) {
        const face = [0, 1, 2].map((k) => made.get(triangles[i + k]!));
        if (face.every((corner) => corner !== undefined)) triangles.push(...face);
      }
    }
  }
}
