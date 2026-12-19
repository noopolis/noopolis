// A landmark's exterior frame (centre, long axis u, cross axis v, in metres) read inside its cutaway plan, so an
// interior is authored in the same axes as the exterior draw: Baths of Caracalla with the natatio to the north-east
// and the caldarium to the south-west, a temple along its own axis. Fixture coordinates are plan coordinates about the
// plan origin (the footprint rings' own), so every helper here returns those.
import type { CitySolids, Material, PlaceFrame } from "../../../shared/layout/index.ts";
import { ancientColumn, type AncientOrder } from "./ancient-orders.ts";
import { cap, landmarkFrame, lathe, polygon, type LandmarkFrame } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

/** The floor of every fixture set: just above the generic cutaway floor. */
export const PLAN_FLOOR = 0.136;

/** landmarkFrame turned so +v points south (v[1] > 0): the same normalisation the Aventine exteriors use. */
export function southFrame(outer: readonly [number, number][]): LandmarkFrame {
  const f = landmarkFrame(outer);
  if (f.v[1] >= 0) return f;
  return { ...f, u: [-f.u[0], -f.u[1]], v: [-f.v[0], -f.v[1]], yaw: f.yaw + Math.PI, at: (su, sv) => f.at(-su, -sv) };
}

/** landmarkFrame turned so +u points east (a basilica with its apse to the west): the Caelian Lateran exteriors. */
export function eastFrame(outer: readonly [number, number][]): LandmarkFrame {
  const f = landmarkFrame(outer);
  if (f.u[0] >= 0) return f;
  return { ...f, u: [-f.u[0], -f.u[1]], v: [-f.v[0], -f.v[1]], yaw: f.yaw + Math.PI, at: (su, sv) => f.at(-su, -sv) };
}

export interface PlanKit {
  m: CitySolids;
  /** Half-extent of the footprint along u and v, in metres. */
  halfU: number;
  halfV: number;
  /** A plan point from exterior-frame metres (u along the long axis, v across it, from the footprint centre). */
  at(u: number, v: number): Point2;
  /** An axis-aligned box in exterior metres: centre (u, v), height range h..h + height, size along u and v. */
  box(u: number, v: number, h: number, long: number, wide: number, height: number, color: Material, turn?: number): void;
  /** A wall run from (u0, v0) to (u1, v1), `thick` and `height` metres tall from `h`. */
  wall(u0: number, v0: number, u1: number, v1: number, thick: number, height: number, color: Material, h?: number): void;
  /** A flat slab over u0..u1 and v0..v1 at height h (metres), `thick` thick. */
  slab(u0: number, u1: number, v0: number, v1: number, h: number, color: Material, thick?: number): void;
  /** A round slab (a pool, a rotunda floor) of radius r (metres) about (u, v) at height h. */
  disc(u: number, v: number, r: number, h: number, color: Material, sides?: number): void;
  /** A basin: marble coping round water, u0..u1 by v0..v1 (metres), waterline `rim` metres above the floor. */
  pool(u0: number, u1: number, v0: number, v1: number, coping: Material, water: Material, rim?: number): void;
  /** A column cut off at `height` metres: a flat section, for plans cut above the floor. */
  stub(u: number, v: number, h: number, radius: number, height: number, color: Material): void;
  column(u: number, v: number, h: number, radius: number, height: number, order: AncientOrder, shaft: Material, trim?: Material): void;
  /** The plan heading (radians) of a direction given in exterior metres, for statues and boxes. */
  heading(du: number, dv: number): number;
  /** Metres above the plan floor as scene units. */
  y(h: number): number;
}

/** Reads a plan frame's footprint into the exterior frame the landmark draws with. */
/** `south` reads the frame the way the Aventine baths and port draw it; a temple reads its own raw landmarkFrame. */
export function planKit(frame: PlaceFrame, m: CitySolids, south: boolean | "east" = true): PlanKit {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  const world = (p: Point2): [number, number] => [frame.x + c * p[0] - s * p[1], frame.z + s * p[0] + c * p[1]];
  const ring = (frame.rings[0] ?? []).map(world) as [number, number][];
  const f = south === "east" ? eastFrame(ring) : south ? southFrame(ring) : landmarkFrame(ring);
  const ringOf = ([wx, wz]: Point2): Point2 => [c * (wx - frame.x) + s * (wz - frame.z), -s * (wx - frame.x) + c * (wz - frame.z)];
  const at = (u: number, v: number): Point2 => ringOf(f.at(u / M, v / M));
  const turn = f.yaw - frame.yaw;
  const y = (h: number): number => PLAN_FLOOR + 0.012 + h / M;
  const box: PlanKit["box"] = (u, v, h, long, wide, height, color, extra = 0) => {
    const [x, z] = at(u, v);
    m.box(x, y(h), z, long / M, height / M, wide / M, color, turn + extra);
  };
  return {
    m, halfU: f.halfU * M, halfV: f.halfV * M, at, box, y,
    heading: (du, dv) => turn + Math.atan2(dv, du),
    wall: (u0, v0, u1, v1, thick, height, color, h = 0) => {
      const length = Math.hypot(u1 - u0, v1 - v0);
      if (length < 0.05) return;
      box((u0 + u1) / 2, (v0 + v1) / 2, h, length, thick, height, color, Math.atan2(v1 - v0, u1 - u0));
    },
    slab: (u0, u1, v0, v1, h, color, thick = 0.06) => box((u0 + u1) / 2, (v0 + v1) / 2, h, Math.abs(u1 - u0), Math.abs(v1 - v0), thick, color),
    disc: (u, v, r, h, color, sides = 24) => {
      const [x, z] = at(u, v);
      cap(m, polygon(x, z, r / M, sides), y(h), color);
    },
    pool: (u0, u1, v0, v1, coping, water, rim = 0.5) => {
      const lo = Math.min(u0, u1), hi = Math.max(u0, u1), a = Math.min(v0, v1), b = Math.max(v0, v1), t = 0.7;
      box((lo + hi) / 2, a + t / 2, 0, hi - lo, t, rim + 0.15, coping);
      box((lo + hi) / 2, b - t / 2, 0, hi - lo, t, rim + 0.15, coping);
      box(lo + t / 2, (a + b) / 2, 0, t, b - a - 2 * t, rim + 0.15, coping);
      box(hi - t / 2, (a + b) / 2, 0, t, b - a - 2 * t, rim + 0.15, coping);
      box((lo + hi) / 2, (a + b) / 2, 0, hi - lo - 2 * t, b - a - 2 * t, rim, water);
    },
    stub: (u, v, h, radius, height, color) => {
      const [x, z] = at(u, v);
      lathe(m, x, z, [[radius / M * 1.08, y(h)], [radius / M, y(h) + 0.1], [radius / M * 0.9, y(h + height)]], 10, color);
      cap(m, polygon(x, z, radius / M * 0.9, 10), y(h + height), color);
    },
    column: (u, v, h, radius, height, order, shaft, trim = shaft) => {
      const [x, z] = at(u, v);
      ancientColumn(m, x, y(h), z, radius / M, height / M, order, shaft, trim, turn);
    },
  };
}
