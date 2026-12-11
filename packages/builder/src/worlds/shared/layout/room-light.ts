// The light of a home room worked out once, when its floor is laid out (a bake), so an opened floor reads lit and deep
// instead of flat: more daylight near the building's outer walls, where its windows are; the corners and the foot of
// each wall a little darker; the floor darker under and round the furniture (a contact shadow); and each piece darker
// toward its foot. It comes out as a light at every corner (MeshFace shade) that the mesh multiplies the colour by, so
// no shader does any more work. The floor is laid in cells small enough for the light to vary across it. Coordinates
// are the floor's own plan units, y up.
import type { MeshFace, MeshSink } from "./city-solids.ts";
import { clipRing, type Point2, type Rect } from "./footprint-geometry.ts";

// Plan metres (times the floor's scale k): a floor cell's edge, how far daylight reaches in from an outer wall, how far
// a wall's foot and a piece's contact shadow spread, and the height over which a piece brightens to its full light.
const CELL = .6, DAYLIGHT = 2.4, WALL_FOOT = .4, CONTACT = .22, FOOT = .8;
// The lightest and darkest a corner gets.
const WINDOW_GAIN = .24, BASE = .96, WALL_DARK = .16, CONTACT_DARK = .38, FOOT_DARK = .24;
// A face is an occluder over the floor once it rises this far above it and covers this much plan area.
const OCCLUDER_RISE = .25, OCCLUDER_AREA = .03;

export interface RoomLight {
  // The floor's light at a point.
  floor(x: number, z: number): number;
  // A piece of furniture's light at a corner.
  piece(x: number, y: number, z: number): number;
}

function segmentDistance(x: number, z: number, [a, b]: readonly [Point2, Point2]): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = dx * dx + dz * dz;
  const t = length ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / length)) : 0;
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

// A room's light from its clear rectangle, the building's outer walls, the faces of its furniture and the floor's
// height, all in plan units of scale `k`.
export function roomLight([l, r, n, f]: Rect, outer: readonly (readonly [Point2, Point2])[], furniture: readonly (readonly (readonly number[])[])[],
  floorY: number, k: number): RoomLight {
  const occluders: Rect[] = [];
  for (const points of furniture) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity;
    for (const [x = 0, y = 0, z = 0] of points) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); top = Math.max(top, y);
    }
    if (top - floorY > OCCLUDER_RISE * k && (x1 - x0) * (z1 - z0) > OCCLUDER_AREA * k * k) occluders.push([x0, x1, z0, z1]);
  }
  const daylight = (x: number, z: number): number => {
    let near = Infinity;
    for (const edge of outer) near = Math.min(near, segmentDistance(x, z, edge));
    return BASE + WINDOW_GAIN * Math.exp(-near / (DAYLIGHT * k));
  };
  const foot = (d: number): number => 1 - WALL_DARK * Math.exp(-Math.max(0, d) / (WALL_FOOT * k));
  return {
    floor(x, z) {
      let contact = 1;
      for (const [x0, x1, z0, z1] of occluders) {
        const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
        contact = Math.min(contact, 1 - CONTACT_DARK * Math.exp(-d / (CONTACT * k)));
      }
      return daylight(x, z) * foot(Math.min(x - l, r - x)) * foot(Math.min(z - n, f - z)) * contact;
    },
    piece(x, y, z) {
      const rise = Math.min(1, Math.max(0, (y - floorY) / (FOOT * k)));
      return daylight(x, z) * (1 - FOOT_DARK * (1 - rise * rise * (3 - 2 * rise)));
    },
  };
}

// A room's floor parts laid in cells, each corner lit by `light`, at height y.
export function litFloor(sink: MeshSink, parts: readonly (readonly Point2[])[], y: number, color: string, light: RoomLight, k: number): void {
  const cell = CELL * k, faces = sink.faces as readonly MeshFace[];
  for (const part of parts) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of part) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let cx = Math.floor(x0 / cell) * cell; cx < x1; cx += cell)
      for (let cz = Math.floor(z0 / cell) * cell; cz < z1; cz += cell) {
        const piece = clipRing(part, [cx, cx + cell, cz, cz + cell]);
        if (piece.length < 3) continue;
        const count = faces.length;
        sink.face(piece.map(([x, z]) => [x, y, z]), color);
        const face = faces[count];
        if (face) face.shade = piece.map(([x, z]) => light.floor(x, z));
      }
  }
}
