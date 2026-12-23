// Where people stand in four Pompeian sanctuaries, in metres of each temple's own frame: u runs from the temple down its
// steps, v across. Altars, steps, doors and colonnades are the drawn ones (pompeii-landmark-forum.ts, -district.ts, -isis.ts).
// Attested (Mau 1899): the altar before the steps of each temple; at the Temple of Isis the priest beside it, two priests
// and a priestess above the steps, and the worshippers in the court (p. 177, from a painting at Herculaneum and from
// Apuleius). Inferred: every single place, and how many people came.
import { landmarkBaseY, landmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { isisPoint } from "./pompeii-landmark-isis-plan.ts";
import { streetLevel } from "./pompeii-street-level.ts";
import type { Body } from "./pompeii-venue-crowd.ts";
import { APOLLO, CAPITOLIUM, ISIS_TEMPLE, VENUS, type VenueId } from "./pompeii-venue-schedule.ts";
import type { Point2 } from "./street-path-types.ts";

export type UV = readonly [u: number, v: number];
export type TempleRole = "priest" | "server" | "worshipper" | "visitor";
export interface TemplePlace {
  readonly role: TempleRole;
  readonly at: UV;
  readonly to: UV;
  readonly activity: string;
  readonly body?: Body;
  /** The points walked by between the gate and the place, gate first. */
  readonly by: readonly UV[];
}
export interface TempleSite {
  readonly venue: VenueId;
  readonly places: readonly TemplePlace[];
  /** A wall stands on all four sides of the court. */
  readonly closed?: boolean;
  /** Middle of the altar's top, its height in metres over the floor there, and the way its long side runs. */
  readonly altar: { readonly at: UV; readonly top: number; readonly long: "u" | "v" };
  point(b: MapBuilding, at: UV): Point2;
  /** Height of the floor over a point, world units. */
  floor(map: CityMap, b: MapBuilding, at: UV): number;
}

const place = (role: TempleRole, at: UV, to: UV, activity: string, by: readonly UV[], body?: Body): TemplePlace => ({ role, at, to, activity, by, ...(body && { body }) });

/** Half circles of worshippers round an altar on the side away from the temple, the nearest first. They come along the axis `gate` ends on. */
function round(altar: UV, radii: readonly number[], halfTurn: number, gapM: number, gate: readonly UV[], turnIn: number): TemplePlace[] {
  const outer = radii.at(-1)! + 0.65, on = (r: number, a: number): UV => [altar[0] + Math.cos(a) * r, altar[1] + Math.sin(a) * r];
  return radii.flatMap((r, ring) => {
    const n = Math.floor((2 * halfTurn * r) / gapM);
    return Array.from({ length: n }, (_, i) => {
      const a = -halfTurn + ((i + (ring % 2 ? 0.25 : 0.75)) / n) * 2 * halfTurn, steps = Math.max(1, Math.ceil(Math.abs(a - turnIn) / 0.2));
      const walk = Array.from({ length: steps + 1 }, (_, k) => on(outer, turnIn + ((a - turnIn) * k) / steps));
      return place("worshipper", on(r, a), altar, "listening", [...gate, ...walk]);
    });
  });
}
/** A priest before the altar with two servers at its ends and a flute player: the least a Roman sacrifice needed (inferred). */
const party = (altar: UV, gate: readonly UV[], priest: Body, reach = 1.9): TemplePlace[] => {
  const [u, v] = altar, front: UV = [u + reach + 0.9, v];
  return [
    place("priest", [u + reach, v], altar, "checking", [...gate, front], priest),
    place("server", [u + 0.3, v - reach - 0.4], altar, "listening", [...gate, front, [u + reach + 0.3, v - reach - 0.6]], "man"),
    place("server", [u + 0.3, v + reach + 0.4], altar, "listening", [...gate, front, [u + reach + 0.3, v + reach + 0.6]], "man"),
    place("server", [u - 0.7, v + reach + 0.9], altar, "talking", [...gate, front, [u + reach + 0.3, v + reach + 0.9]], "man"),
  ];
};
const visitors = (gate: readonly UV[], spots: readonly (readonly [at: UV, to: UV, via?: readonly UV[]])[]): TemplePlace[] =>
  spots.map(([at, to, via = []], i) => place("visitor", at, to, i % 3 === 1 ? "talking" : "scanning", [...gate, ...via]));

/** Frame of a temple whose steps go down to the south: +u from the temple to its steps. */
const facingSouth = (b: MapBuilding, [u, v]: UV): Point2 => {
  const f = landmarkFrame(b.rings[0] ?? []), s = f.u[1] >= 0 ? 1 : -1;
  return f.at((s * u) / M, (s * v) / M);
};
const courtFloor = (map: CityMap, b: MapBuilding): number => landmarkBaseY(map, b) + 0.14;

const APOLLO_ALTAR: UV = [15, 0.5], APOLLO_GATE: readonly UV[] = [[26.2, 0.6], [23.4, 0.6]];
/** No door is drawn in the wall round the court of Venus, so people come out from under the roof of its north colonnade. */
const VENUS_ALTAR: UV = [20.4, 4.35], VENUS_GATE: readonly UV[] = [[22.9, -23.4], [22.9, -8]];
const JUPITER_ALTAR: UV = [14.25, 0.2];
/** The Capitolium's landing and the flight at each end of it, as drawn: foot, top, five steps, height of the landing. */
const LANDING = { foot: 17.52, top: 13.5, steps: 5, end: 16.42, halfV: 3.6, height: 1.28 * 0.54 } as const;
const upFlight = (side: 1 | -1): readonly UV[] => [[30, side * 5.4], [LANDING.foot + 0.5, side * 5.4], [14.4, side * 5.4], [14.4, side * 3]];
const capitoliumFloor = (map: CityMap, b: MapBuilding, [u, v]: UV): number => {
  const base = landmarkBaseY(map, b);
  if (Math.abs(v) <= LANDING.halfV && u < LANDING.end) return base + LANDING.height;
  if (u >= LANDING.foot || Math.abs(v) <= LANDING.halfV) return streetLevel(map, ...facingSouth(b, [u, v]));
  const step = Math.floor(((LANDING.foot - u) / (LANDING.foot - LANDING.top)) * LANDING.steps);
  return base + (LANDING.height * (Math.min(step, LANDING.steps - 1) + 1)) / LANDING.steps;
};
const ISIS_ALTAR: UV = [2.7, 3.05], ISIS_DOOR: readonly UV[] = [[9.75, -13], [9.75, -8.2], [9.75, 0]];
const ISIS_ROWS: readonly number[] = [4.75, 5.75, 6.75], ISIS_SEATS: readonly number[] = [2.35, 1.75, 1.15, 0.55];

/** Out of the cella, whose doors a priest opens from within before the service (Mau p. 176). */
const CELLA: readonly UV[] = [[-3.4, 0], [-1.2, 0]];

const isisWorshippers: TemplePlace[] = ISIS_ROWS.flatMap((u) => ISIS_SEATS.flatMap((v) => [-1, 1].map((side) =>
  place("worshipper", [u, v * side], [0, 0], "listening", [...ISIS_DOOR, [7.4, 0], [u + 0.5, 0], [u + 0.5, v * side]]))));
/** Rows of men on the pavement of the Forum before the steps. */
const forumRows: TemplePlace[] = [20.2, 21.3, 22.4].flatMap((u, row) => [0, 1, 2, 3, 4, 5].map((k) => {
  const v = (k - 2.5) * 1.05 + (row % 2) * 0.4 + 0.2;
  return place("worshipper", [u, v], JUPITER_ALTAR, "listening", [[34, v], [u + 0.6, v]], "man");
}));

export const TEMPLE_SITES: readonly TempleSite[] = [
  {
    venue: APOLLO, point: facingSouth, floor: courtFloor, altar: { at: [15.48, 0.72], top: 1.3, long: "v" },
    places: [
      ...party(APOLLO_ALTAR, APOLLO_GATE, "man"), ...round(APOLLO_ALTAR, [3.8, 4.7, 5.5], 1.6, 0.85, APOLLO_GATE.slice(0, 1), 0),
      ...visitors(APOLLO_GATE, [[[18.6, 7.4], [18, 11], [[21, 5]]], [[19.4, 7.9], [18.6, 7.4], [[21, 6]]], [[5, -9.2], [5, -7], [[20.5, -7], [13.6, -8.6]]], [[-4, 9.3], [-4, 7], [[20.5, 8], [13, 9]]], [[12.6, 6.8], [9, 2], [[20.5, 6.5]]]]),
    ],
  },
  {
    venue: VENUS, point: facingSouth, floor: courtFloor, altar: { at: [20.24, 4.29], top: 1.27, long: "v" },
    places: [
      ...party(VENUS_ALTAR, VENUS_GATE, "woman"), ...round(VENUS_ALTAR, [4.4, 5.5, 6.6], 1.6, 0.95, VENUS_GATE, -Math.PI / 2 + 0.2),
      ...visitors(VENUS_GATE, [[[33.5, -14], [40, -14], [[28, -12]]], [[33.5, -13.2], [40, -12], [[28, -11]]], [[33.5, 15], [40, 15], [[31, -6]]], [[12.6, -9.5], [8, 0]], [[33.4, 3], [40, 3], [[31, -6]]]]),
    ],
  },
  {
    // The altar stands on a landing between two flights; priest and servers go up to it, the others stand in the Forum.
    venue: CAPITOLIUM, point: facingSouth, floor: capitoliumFloor, altar: { at: [14.29, 0], top: 1.3, long: "v" },
    places: [
      place("priest", [15.75, 0.2], JUPITER_ALTAR, "checking", [...upFlight(1), [15.7, 2.4]], "man"), place("server", [14.3, 2.2], JUPITER_ALTAR, "listening", upFlight(1), "man"),
      place("server", [14.3, -1.8], JUPITER_ALTAR, "listening", upFlight(-1), "man"), place("server", [15.5, 2.8], JUPITER_ALTAR, "talking", upFlight(1), "man"), ...forumRows,
    ],
  },
  {
    venue: ISIS_TEMPLE, closed: true, point: (_b, at) => isisPoint(...at), altar: { at: ISIS_ALTAR, top: 1.4, long: "u" },
    floor: (map, b, [u, v]) => (v < -10.7 ? streetLevel(map, ...isisPoint(u, v)) : landmarkBaseY(map, b) + 0.08 + (u < 1.3 && u > -5.2 && Math.abs(v) < 4 ? 2.15 : 0.02) / M),
    places: [
      // The priest at the altar has the temple at his right, as Mau describes the block he stood on (p. 174).
      place("priest", [3.45, 2.05], ISIS_ALTAR, "checking", [...ISIS_DOOR, [7.4, 0], [4.25, 1.2], [4.15, 2.05]], "man"),
      place("priest", [0.3, 0], [9, 0], "listening", CELLA, "man"), place("priest", [0.45, -1.7], [9, -1], "waving", CELLA, "man"), place("priest", [0.45, 1.7], [9, 1], "waving", CELLA, "woman"),
      ...isisWorshippers,
      ...visitors(ISIS_DOOR, [[[4.9, -1.2], [0, 0], [[7.4, 0], [6, -0.4]]], [[9.9, 0.4], [11.9, 0]], [[-1.5, -8.4], [-1.5, -4], [[9.75, -8.3]]], [[2.6, -8], [0, -3], [[9.75, -8.4]]]]),
    ],
  },
];
