// Where an eye-level camera stands to watch named things in an open room (a reception desk and its plant), worked out
// from the fixtures the floor really holds. The eye stands back from the first fixture, on the side away from the
// others and a little to one side, so the first is in front and the rest behind or beside it, and looks at the middle of them.
import { metres, OPS_DESK, RECEPTION_DESK } from "../../../shared/layout/index.ts";

export interface EyeFixture { name: string; id?: string | undefined; at: readonly number[] }
export interface EyeAim { at: [number, number, number]; yaw: number; tilt: number }

// What the eye-level look watches: a front desk (by the id its room's furnishing gives it).
const DESKS = [RECEPTION_DESK, OPS_DESK];
const BACK = 4.2, SIDE = .45, EYE = 1.65, GAZE = 1.0, MIN_APART = .5, MAX_APART = 24;
const x = (p: readonly number[]): number => p[0] ?? 0;
const y = (p: readonly number[]): number => p[1] ?? 0;
const z = (p: readonly number[]): number => p[2] ?? 0;

/** The stance for the first of `desks` the floor holds (by id, or by kit name when a fixture has none) and the `plant` nearest it, or undefined when the floor lacks either, they stand on one spot, or are too far apart for one picture. `metre` is world units per metre. */
export function eyeAim(fixtures: readonly EyeFixture[], desks: readonly string[], plant: string, metre: number): EyeAim | undefined {
  const first = desks.find((name) => fixtures.some((f) => (f.id ?? f.name) === name)), rest = [plant];
  const called = (name: string): EyeFixture[] => fixtures.filter((f) => (f.id ?? f.name) === name);
  const anchor = called(first ?? "")[0];
  if (!anchor || !rest.length) return undefined;
  const others = rest.map((name) => called(name)
    .sort((a, b) => Math.hypot(x(a.at) - x(anchor.at), z(a.at) - z(anchor.at)) - Math.hypot(x(b.at) - x(anchor.at), z(b.at) - z(anchor.at)))[0]);
  if (others.some((f) => !f)) return undefined;
  const near = others.filter((f): f is EyeFixture => !!f);
  const mx = near.reduce((s, f) => s + x(f.at), 0) / near.length, mz = near.reduce((s, f) => s + z(f.at), 0) / near.length;
  const dx = x(anchor.at) - mx, dz = z(anchor.at) - mz, apart = Math.hypot(dx, dz);
  if (apart < MIN_APART * metre || apart > MAX_APART * metre) return undefined;
  // Off to one side of the line from the plant, so the desk stands to one side of the view and the plant, far beyond it, to the other.
  const c = Math.cos(SIDE), s = Math.sin(SIDE), ux = (dx * c - dz * s) / apart, uz = (dx * s + dz * c) / apart;
  const base = y(anchor.at), eye: [number, number, number] = [x(anchor.at) + ux * BACK * metre, base, z(anchor.at) + uz * BACK * metre];
  const gx = (x(anchor.at) + mx) / 2 - eye[0], gz = (z(anchor.at) + mz) / 2 - eye[2];
  return { at: eye, yaw: Math.atan2(-gx, -gz), tilt: Math.atan2((EYE - GAZE) * metre, Math.hypot(gx, gz)) };
}

/** The stance an eye-level camera takes at a front desk and its plant, from a floor's fixtures: the one pose the feed stands in and the map's cone points along. `scale` is the drawing's body scale. */
export const deskAim = (fixtures: readonly EyeFixture[], scale: number): EyeAim | undefined => eyeAim(fixtures, DESKS, "plant", metres(1) * scale);
