// Inside a great church whose nave is its plan's hall (city-map-landmarks.ts): the floor of grave slabs, the
// rows of pillars between nave and aisles, the timber barrel vault on its ribs and tie beams, chairs or benches
// facing the pulpit, the organ on its gallery against the west wall, and at the Oude Kerk the screened choir at the
// east end, at the Westerkerk Rembrandt's memorial. Fixtures in the plan frame about its origin, heights above the
// floor, as footprint-floor.ts draws them.
import { citySolids, type CitySolids, inFootprint, orientedBox, placeFixture, ringArea, toPlan } from "../../../shared/layout/index.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { lathe } from "./amsterdam-landmark-kit.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { MapBuilding } from "./city-map-data.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import type { LandmarkLook } from "./skin-amsterdam-landmarks.ts";

export interface ChurchInterior {
  look: LandmarkLook;
  // Where the organ stands against the west wall, in the world, and the pillars' distance either side of the hall's
  // middle line (none for a church without them) and their spacing along it.
  organ: Point2;
  pillars: number;
  bay: number;
  // Round pillars (a Gothic church) or square piers (a Renaissance one).
  round: boolean;
  // The east end's length screened off as a choir (0 for none), and a memorial on the north wall.
  choir: number;
  memorial?: string;
  // Painted shutters either side of the organ case, and long benches instead of rows of chairs.
  shutters: boolean;
  benches: boolean;
}

const FLOOR = .135;

/** The church's floor of fixtures: one floor, the nave being its hall. */
export function churchFixtures(frame: PlaceFrame, spec: ChurchInterior): FloorFixtures[] {
  const m = citySolids(), { layout } = frame, [z0, z1] = layout.hall, mid = (z0 + z1) / 2, height = (frame.levels[1] ?? 6) - (frame.levels[0] ?? 0);
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  // Which way the plan's x runs in the world: +1 when it runs east, so the west end is the hall's start.
  const east = Math.cos(frame.yaw) >= 0 ? 1 : -1;
  const [organX, , organZ] = toPlan(frame, [spec.organ[0], 0, spec.organ[1]]), organ: Point2 = [organX - frame.x, organZ - frame.z];
  const [r0, r1] = layout.hallRun, westEnd = organ[0], eastEnd = east > 0 ? r1 : r0;
  const along = (from: number, to: number, step: number): number[] => {
    const count = Math.max(0, Math.floor(Math.abs(to - from) / step)), lo = Math.min(from, to);
    return Array.from({ length: count }, (_, i) => lo + (i + .5) * Math.abs(to - from) / count);
  };
  const { look } = spec, labels: FloorFixtures["labels"] = [];

  // Grave slabs over the whole hall, in rows across it.
  for (let x = r0, row = 0; x < r1; x += .56, row++) for (let z = z0 + .05, k = 0; z + .98 < z1; z += 1.04, k++) {
    if (!inside(x + .28, z + .5) || !inside(x + .02, z) || !inside(x + .54, z + .98)) continue;
    m.face([[x + .02, FLOOR, z], [x + .54, FLOOR, z], [x + .54, FLOOR, z + .98], [x + .02, FLOOR, z + .98]],
      look.slabs[(row * 3 + k * 7 + (row * k) % 5) % look.slabs.length]!);
  }
  // Pillars, and the vault: a rib over the nave at each pillar pair and over each aisle, with a tie beam across.
  const spring = Math.min(height * .58, 6.5), crown = Math.min(height - .25, spring + spec.pillars * .95);
  const xs = spec.pillars ? along(Math.min(westEnd, eastEnd) + 1.2, Math.max(westEnd, eastEnd) - .6, spec.bay) : [];
  for (const x of xs) {
    for (const side of [-1, 1]) {
      const z = mid + side * spec.pillars;
      if (!inside(x, z)) continue;
      if (spec.round) {
        lathe(m, x, z, [[.42, FLOOR], [.42, .35], [.3, .45], [.3, spring - .4], [.42, spring - .25], [.42, spring]], 8, look.marble);
      } else m.box(x, FLOOR, z, .75, spring, .75, look.plaster);
    }
    if (!inside(x, mid - spec.pillars) || !inside(x, mid + spec.pillars)) continue;
    rib(m, x, mid, spec.pillars, spring, crown, look.vault);
    for (const side of [-1, 1]) {
      const outer = side > 0 ? z1 - .1 : z0 + .1, half = Math.abs(outer - (mid + side * spec.pillars)) / 2;
      if (half > .8 && inside(x, outer)) rib(m, x, (outer + mid + side * spec.pillars) / 2, half, spring, Math.min(height - .25, spring + half * .9), look.vault);
    }
    m.box(x, spring - .1, mid, .16, .16, spec.pillars * 2, look.oak);
  }
  // The vault's ridge and wall plates run the hall's length.
  if (xs.length) {
    const lo = Math.min(...xs), hi = Math.max(...xs);
    m.box((lo + hi) / 2, crown, mid, hi - lo, .1, .18, look.oak);
    for (const side of [-1, 1]) m.box((lo + hi) / 2, spring, mid + side * spec.pillars, hi - lo, .12, .14, look.oak);
  }

  // Seats in rows either side of the middle aisle, from the organ toward the choir or pulpit end.
  const choirStart = eastEnd - east * spec.choir, seatsFrom = westEnd + east * 2.6, seatsTo = choirStart - east * 1.4;
  for (const x of along(seatsFrom, seatsTo, .62)) for (const side of [-1, 1]) {
    const reach = Math.min(spec.pillars ? spec.pillars - .55 : (z1 - z0) / 2 - .6, 3.4);
    const seats = spec.benches ? [[.55 + (reach - .55) / 2, reach - .55]] : along(.55, reach, .42).map((z) => [z, .36]);
    for (const [z = 0, length = 0] of seats) {
      const zz = mid + side * z;
      if (length < .3 || !inside(x, zz)) continue;
      if (placeFixture(m, "pew", [x, FLOOR, zz], east > 0 ? 0 : Math.PI,
        { scale: [length / 2, .5, .625], colors: { wood: look.bench, "wood-dark": look.oak } })) continue;
      m.box(x, FLOOR, zz, .3, .22, length, look.bench);
      m.box(x - east * .14, FLOOR + .22, zz, .05, .25, length, look.bench);
    }
  }
  // The pulpit against a pillar on the north side, its sounding board over it.
  const north = Math.cos(frame.yaw) > 0 ? -1 : 1, pulpitX = (seatsFrom + seatsTo) / 2 + east * 1.2;
  const pz = mid + north * Math.max(.9, (spec.pillars || (z1 - z0) / 2 - .4) - .55);
  lathe(m, pulpitX, pz, [[.16, FLOOR], [.16, 1.1], [.45, 1.2], [.45, 1.75], [.5, 1.8]], 6, look.oak);
  lathe(m, pulpitX, pz, [[.6, 2.8], [.6, 2.9], [.3, 3.1], [0, 3.3]], 6, look.oak);
  labels.push({ name: "Pulpit", at: [pulpitX, 2.2, pz] });

  organCase(m, organ, east, (z1 - z0) * .32, Math.min(height - .4, spring + 2.6), spec);
  labels.push({ name: "Organ", at: [organ[0] + east * .6, Math.min(height - .4, spring + 2.6) + .3, organ[1]] });
  labels.push({ name: "Nave", at: [(seatsFrom + seatsTo) / 2, .6, mid] });
  if (spec.choir > 0) {
    // The choir screen across the hall with its gate, stalls along both sides and the table at the east end.
    for (const side of [-1, 1]) m.box(choirStart, FLOOR, mid + side * ((z1 - z0) / 4 + .45), .14, 1.5, (z1 - z0) / 2 - .9, look.oak);
    m.box(choirStart, FLOOR + 1.5, mid, .16, .18, z1 - z0 - .2, look.gold);
    for (const x of along(choirStart + east * .6, eastEnd - east * 2.2, .9)) for (const side of [-1, 1])
      if (inside(x, mid + side * 1.6)) m.box(x, FLOOR, mid + side * 1.6, .7, .55, .45, look.oak);
    m.box(eastEnd - east * 1.6, FLOOR, mid, .8, .5, 2, look.oak);
    labels.push({ name: "Choir", at: [(choirStart + eastEnd) / 2, .8, mid] });
  }
  if (spec.memorial) {
    const x = (seatsFrom + seatsTo) / 2 - east * 2, z = mid + north * ((z1 - z0) / 2 - .08);
    if (inside(x, z - north * .2)) {
      m.box(x, 1.2, z, .9, 1.1, .08, look.marble);
      m.box(x, 1.3, z - north * .05, .6, .7, .04, look.inlay);
      labels.push({ name: spec.memorial, at: [x, 2.6, z - north * .4] });
    }
  }
  return [{ faces: m.faces, labels }];
}

// A rib of the barrel vault across the hall at x: a pointed arch from either springing to the crown.
function rib(m: CitySolids, x: number, z: number, half: number, spring: number, crown: number, color: string): void {
  const steps = 8, at = (t: number): [number, number] => {
    const a = t * Math.PI;
    return [z - Math.cos(a) * half, spring + Math.sin(a) * (crown - spring)];
  };
  for (let i = 0; i < steps; i++) {
    const [za, ya] = at(i / steps), [zb, yb] = at((i + 1) / steps), w = .08;
    m.face([[x - w, ya, za], [x + w, ya, za], [x + w, yb, zb], [x - w, yb, zb]], color, .9);
  }
}

// The organ against the west wall: a gallery on columns, the case in towers with pipes in front, gilded crests and,
// at the Westerkerk, the painted shutters opened either side.
function organCase(m: CitySolids, [x, z]: Point2, east: number, width: number, top: number, spec: ChurchInterior): void {
  const { look } = spec, gallery = Math.min(2.4, top * .35), face = x + east * .9;
  m.box(x + east * .5, gallery, z, 1.2, .25, width + .6, look.oak);
  for (const side of [-1, 1]) m.box(x + east * 1, FLOOR, z + side * width / 2, .18, gallery, .18, look.marble);
  const towers: [number, number, number][] = [[0, width * .2, top], [-.33, width * .16, top * .85], [.33, width * .16, top * .85],
    [-.5, width * .1, top * .72], [.5, width * .1, top * .72]];
  for (const [offset, w, h] of towers) {
    const tz = z + offset * width;
    if (placeFixture(m, "organ", [x + east * .3, gallery + .25, tz], east > 0 ? 0 : Math.PI,
      { scale: [w, (h - gallery - .13) / 2, .825], colors: { wood: look.oak, steel: look.pipes, brass: look.gold } })) continue;
    m.box(x + east * .3, gallery + .25, tz, .6, h - gallery - .25, w, look.oak);
    for (let k = 0; k < 4; k++) m.box(face - east * .3, gallery + .45, tz + (k - 1.5) * w / 4.5, .05, (h - gallery) * (.55 + .08 * (k % 2)), w / 6, look.pipes);
    m.box(x + east * .3, h, tz, .66, .12, w + .1, look.gold);
  }
  lathe(m, x + east * .3, z, [[.25, top + .12], [.25, top + .3], [0, top + .65]], 6, look.gold);
  if (!spec.shutters) return;
  for (const side of [-1, 1]) for (const [k, color] of look.paint.slice(0, 2).entries()) {
    const zz = z + side * (width * (.62 + k * .2)), y = gallery + .4;
    const panel: Point3[] = [[face, y, zz - .45], [face + east * .25, y, zz + .45], [face + east * .25, top * .85, zz + .45], [face, top * .85, zz - .45]];
    m.face(panel, color, .95);
  }
}

// The span of some parts across an axis: from, to.
export function spanAcross(pieces: readonly MapBuilding[], [ux, uz]: Point2): [number, number] {
  const values = pieces.flatMap((p) => (p.rings[0] ?? []).map(([x, z]) => -x * uz + z * ux));
  return [Math.min(...values), Math.max(...values)];
}
export const pointAcross = ([ux, uz]: Point2, at: Point2, v: number): Point2 => {
  const now = -at[0] * uz + at[1] * ux;
  return [at[0] - uz * (v - now), at[1] + ux * (v - now)];
};

// A hall church's plan: its nave (the largest gabled part) sets the axis, its body (the largest part standing) the
// hall's width, and the organ stands at the west end of the hall.
/** A hall church's plan: its nave the hall along the church's axis, the organ at its west end and the given furnishing. */
export function hallChurch(pieces: readonly MapBuilding[], b: MapBuilding, eave: number, church: Omit<LandmarkPlan, "axis" | "hall" | "eave" | "fixtures">,
  furnish: Omit<ChurchInterior, "organ" | "pillars">): LandmarkPlan {
  const largest = (list: readonly MapBuilding[]): MapBuilding | undefined => [...list].sort((p, q) => ringArea(q.rings[0] ?? []) - ringArea(p.rings[0] ?? []))[0];
  const nave = largest(pieces.filter((p) => p.roof === "gabled")), body = largest(pieces.filter((p) => p.top > 3)) ?? b;
  const axis = orientedBox((nave ?? body).rings[0] ?? []).u, [lo, hi] = spanAcross([body], axis), through = pointAcross(axis, body.centre, (lo + hi) / 2);
  const ends = (body.rings[0] ?? []).map(([x, z]) => x * axis[0] + z * axis[1]), west = axis[0] >= 0 ? Math.min(...ends) : Math.max(...ends);
  const along = through[0] * axis[0] + through[1] * axis[1], organ: Point2 = [through[0] + axis[0] * (west - along + Math.sign(along - west) * .5),
    through[1] + axis[1] * (west - along + Math.sign(along - west) * .5)];
  return { ...church, eave, axis, hall: { width: hi - lo - .1, through }, fixtures: (frame) => churchFixtures(frame, { ...furnish, organ, pillars: (hi - lo) * .24 }) };
}
