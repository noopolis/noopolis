// The street scales models against a 1.22-unit adult. Café plans and the kit are in
// metres. Convert once, keeping the slab datum and the seated pelvis in model units.
import { anchorsOnly, type MeshSink } from "./city-solids.ts";
import { FLOOR } from "./furniture.ts";
import { furnishCafe } from "./plan-furnish-cafe.ts";
import { robotSeatHeight } from "./robot-measures.ts";
import { MODEL_PER_METRE as k } from "./vehicle-sizes.ts";
import type { VenueArea, VenueFurnished } from "./venue-kit.ts";
import type { Person } from "@noopolis/model";

const up = (y: number): number => FLOOR + (y - FLOOR) * k;

function metricSink(m: MeshSink): MeshSink {
  if (m.face === anchorsOnly.face && !m.fixture) return m;
  return {
    ...m,
    face: (points, color, light, shade) => m.face(points.map(([x = 0, y = 0, z = 0]) => [x * k, up(y), z * k]), color, light, shade),
    ground: (x, z, w, d, y, color) => m.ground(x * k, z * k, w * k, d * k, up(y), color),
    box: (x, y, z, w, h, d, color, yaw) => m.box(x * k, up(y), z * k, w * k, h * k, d * k, color, yaw),
    oval: (x, y, z, w, d, color, n) => m.oval(x * k, up(y), z * k, w * k, d * k, color, n),
    crown: (x, y, z, r, h, color) => m.crown(x * k, up(y), z * k, r * k, h * k, color),
    fixture: f => m.fixture?.({ ...f, at: [f.at[0]! * k, up(f.at[1]!), f.at[2]! * k], scale: f.scale.map(v => v * k) }),
  };
}

export function cafeInModel(a: VenueArea, people: readonly Person[]): VenueFurnished {
  const cafe = furnishCafe({ m: metricSink(a.m), x: a.x / k, w: a.w / k, back: a.back / k, front: a.front / k },
    { type: "cafe", name: "", people: [...people] });
  return {
    seats: cafe.seats.map(s => ({ ...s, x: s.x * k, z: s.z * k, aisleX: s.aisleX * k, at: [s.x * k, 0, s.z * k] })),
    guests: cafe.guests.map(g => {
      const [x, y, z] = g.at;
      return { ...g, unit: k, at: [x * k, g.seated ? up(y + robotSeatHeight) - robotSeatHeight : 0, z * k] };
    }),
  };
}
