// The lights of an opened room, read from its own triangles (six floats a vertex, city-mesh.ts): every small warm
// luminaire (a negative blue above -2.5, city-solids.ts lamp, no edge longer than a shade) is a lamp, and the glazing that looks out (a negative
// green, city-solids.ts outlook) lets the daylight in. Only a room that looks out through such glazing is lit this way;
// any other keeps the even indoor light (shader-chunks.ts indoorLight). A room's lights are worked out once per model.

// The most lights a room carries (room-light-chunks.ts loops over them for each indoor pixel).
export const ROOM_LIGHTS = 32;
const MAX_WINDOWS = 16;
// The cells lights gather in, in world units: a pendant's few faces in one, a stretch of glazing in another.
const LAMP_CELL = 0.5, WINDOW_CELL = 2.4;
// A luminaire's longest edge, in world units: a lit pane of glazing in the shell is no lamp.
const SHADE = 0.6;
// How far under its shade a lamp's light starts, in world units.
const UNDER_SHADE = 0.12;

// Four floats a light: x, y, z, then its kind and strength: a lamp's share (positive), a window's (negative).
export interface RoomLight { lights: Float32Array; count: number }

interface Cell { x: number; y: number; z: number; n: number }

function gather(cells: Map<string, Cell>, size: number, x: number, y: number, z: number): void {
  const key = Math.floor(x / size) + "/" + Math.floor(z / size) + "/" + Math.floor(y / size);
  const cell = cells.get(key);
  if (cell) { cell.x += x; cell.y += y; cell.z += z; cell.n++; }
  else cells.set(key, { x, y, z, n: 1 });
}

const centres = (cells: Map<string, Cell>): Cell[] =>
  [...cells.values()].map(({ x, y, z, n }) => ({ x: x / n, y: y / n, z: z / n, n }));

// Merges the nearest two centres until no more than `most` remain and none stand closer than `apart`, so a long run of
// glazing stays spread round the room and a shade split between two cells is one lamp.
function thin(points: Cell[], most: number, apart = 0): Cell[] {
  const kept = [...points];
  for (;;) {
    let best = Infinity, a = 0, b = 1;
    for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) {
      const p = kept[i]!, q = kept[j]!, d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
      if (d < best) { best = d; a = i; b = j; }
    }
    if (kept.length <= most && best >= apart * apart) break;
    const p = kept[a]!, q = kept[b]!, n = p.n + q.n;
    kept[a] = { x: (p.x * p.n + q.x * q.n) / n, y: (p.y * p.n + q.y * q.n) / n, z: (p.z * p.n + q.z * q.n) / n, n };
    kept.splice(b, 1);
  }
  return kept;
}

export function roomLightOf(vertices: Float32Array, ancient = false): RoomLight | null {
  const lamps = new Map<string, Cell>(), windows = new Map<string, Cell>();
  const at = (i: number, axis: number): number => vertices[i + axis]!;
  const edge = (i: number, j: number): number => Math.hypot(at(i, 0) - at(j, 0), at(i, 1) - at(j, 1), at(i, 2) - at(j, 2));
  for (let i = 0; i + 17 < vertices.length; i += 18) {
    const g = at(i, 4), b = at(i, 5), lamp = g >= 0 && b < 0 && b > -2.5;
    if (g >= 0 && !lamp) continue;
    if (lamp && Math.max(edge(i, i + 6), edge(i + 6, i + 12), edge(i, i + 12)) > SHADE) continue;
    const x = (at(i, 0) + at(i + 6, 0) + at(i + 12, 0)) / 3, y = (at(i, 1) + at(i + 6, 1) + at(i + 12, 1)) / 3,
      z = (at(i, 2) + at(i + 6, 2) + at(i + 12, 2)) / 3;
    gather(lamp ? lamps : windows, lamp ? LAMP_CELL : WINDOW_CELL, x, y, z);
  }
  if (!windows.size) {
    if (!ancient || !lamps.size) return null;
    const oils = thin(centres(lamps), ROOM_LIGHTS, SHADE);
    const lights = new Float32Array(ROOM_LIGHTS * 4);
    let count = 0;
    for (const { x, y, z } of oils) lights.set([x, y, z, 2], count++ * 4);
    return { lights, count };
  }
  const glass = thin(centres(windows), MAX_WINDOWS), shades = thin(centres(lamps), ROOM_LIGHTS - glass.length, SHADE);
  const lights = new Float32Array(ROOM_LIGHTS * 4);
  let count = 0;
  const add = (x: number, y: number, z: number, kind: number): void => {
    lights.set([x, y, z, kind], count++ * 4);
  };
  for (const { x, y, z } of shades) add(x, y - UNDER_SHADE, z, 1);
  for (const { x, y, z } of glass) add(x, y, z, -16 / glass.length);
  return { lights, count };
}
