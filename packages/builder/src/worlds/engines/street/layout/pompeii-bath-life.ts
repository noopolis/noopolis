// The people of the three great baths by the clock: women in the morning in the women's rooms, men in the afternoon in
// the men's rooms, exercise and ball games in the palaestra of the Stabian Baths, talk in the garden court of the Forum
// Baths, attendants, and builders at the Central Baths, which were still going up in AD 79 and had no bathers.
// What is attested and what is inferred is said at the schedule entries and in pompeii-bath-records.ts.
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { landmarkBaseY } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { FORUM_MEN, FORUM_WOMEN, STABIAN_MEN, STABIAN_WOMEN } from "./pompeii-bath-suites.ts";
import { bathersAt, placeAt, tourMinutes, type BathTour } from "./pompeii-bath-tour.ts";
import { alongWay, dressedId, hash01, leg, wayOf, WALK_PACE_M, type Body, type CrowdFigure, type MovingPerson, type VenueCrowd, type VenueShellOf, type Way } from "./pompeii-venue-crowd.ts";
import type { VenueData, VenueState } from "./pompeii-venue-schedule.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

type Outfits = Parameters<typeof dressedId>[1];
type Emit = (person: MovingPerson) => void;
/** The baths' floor inside, and the sand of the open courts, over their base, world units. An opened building stands a hair higher. */
export const OPENED_LIFT = 0.014;
export const bathFloor = (map: CityMap, b: MapBuilding): number => landmarkBaseY(map, b) + 0.12 + OPENED_LIFT + 0.03 / M;
export const COURT_LIFT = 0.075 / M;

/** Bathers keep a plain tunic on in every room; attendants are slaves of the bath. */
const BATHING: Readonly<Record<Body, Outfits>> = { man: ["tunica-poor", "tunica-servus", "tunica-citizen"], woman: ["tunica-femina"] };
const STAFF: Outfits = ["tunica-servus"], BUILDERS: Outfits = ["tunica-opifex", "tunica-servus", "worker-cloak"];

/** Someone who keeps one place while a bath is open: room, metres along and across it, and what they look at. */
interface Attendant { readonly room: string; readonly u: number; readonly v: number; readonly to: readonly [number, number]; readonly activity: string }
export interface Suite { readonly tour: BathTour; readonly body: Body; readonly from: string; readonly until: string; readonly attendants: readonly Attendant[] }

export const STABIAN_SUITES: readonly Suite[] = [
  { tour: STABIAN_WOMEN, body: "woman", from: "women-bathing", until: "women-bathing", attendants: [
    { room: "11", u: 6.6, v: -0.9, to: [0, 0], activity: "listening" }, { room: "9", u: 1.2, v: -2.1, to: [-4, 0], activity: "scanning" }] },
  { tour: STABIAN_MEN, body: "man", from: "men-arriving", until: "men-leaving", attendants: [
    { room: "2", u: 5, v: -1.9, to: [0, 0], activity: "listening" }, { room: "5", u: 4.6, v: 2.6, to: [-7, 0], activity: "scanning" }] },
];
export const FORUM_SUITES: readonly Suite[] = [
  { tour: FORUM_WOMEN, body: "woman", from: "women-bathing", until: "women-bathing", attendants: [{ room: "g", u: -2.4, v: 1.4, to: [0, 0], activity: "listening" }] },
  { tour: FORUM_MEN, body: "man", from: "men-arriving", until: "men-leaving", attendants: [
    { room: "buppercase", u: 0, v: -1.9, to: [0, 0], activity: "listening" }, { room: "euppercase", u: 4.2, v: 2.2, to: [-6, 0], activity: "scanning" }] },
];

const names = new Map<string, string>();
const named = (base: string, wears: Outfits, body: Body): string => {
  let id = names.get(base);
  if (!id) names.set(base, (id = dressedId(base, wears, body)));
  return id;
};

function suitePeople(map: CityMap, b: MapBuilding, minute: number, state: VenueState, data: VenueData, suites: readonly Suite[], emit: Emit): void {
  const floorY = bathFloor(map, b), hours = (type: string) => data.schedule.find((e) => e.venue === state.venue && e.type === type);
  for (const { tour, body, from, until, attendants } of suites) {
    const opens = hours(from)?.startMin, shuts = hours(until)?.endMin;
    if (opens === undefined || shuts === undefined || minute < opens || minute >= shuts) continue;
    const count = Math.floor((shuts - opens - tourMinutes(tour)) / tour.everyMin);
    bathersAt(tour, minute - opens, count, floorY, ({ index, ...spot }) => emit({ id: named(`${tour.id}.${index}`, BATHING[body], body), ...spot, indoors: true }));
    attendants.forEach((a, i) => {
      const [x, z] = placeAt(tour, a.room, a), [tx, tz] = placeAt(tour, a.room, { u: a.to[0], v: a.to[1] });
      emit({ id: named(`${tour.id}.attendant.${i}`, STAFF, body), at: [x, floorY, z], heading: Math.atan2(tz - z, tx - x), activity: a.activity, indoors: true });
    });
  }
}

/** People who stand somewhere in an open court: where, what they look at, and what they do. */
type Spot = readonly [at: Point2, to: Point2, activity: string, lift?: number];
const ring = (c: Point2, metres: number, count: number, turn: number, activity: string): Spot[] =>
  Array.from({ length: count }, (_, i): Spot => { const a = turn + (i / count) * Math.PI * 2; return [[c[0] + (Math.cos(a) * metres) / M, c[1] + (Math.sin(a) * metres) / M], c, activity]; });
/** Bathers stand on the bottom of the swimming tank, in water to the thigh. */
const TANK: Point2 = [-45.6, 49.6], tank = (along: number, over: number): Point2 => [TANK[0] + (0.296 * along + 0.956 * over) / M, TANK[1] + (0.956 * along - 0.296 * over) / M];
const STABIAN_COURT_SPOTS: readonly Spot[] = [
  ...ring([-39.6, 45.4], 1.9, 3, 0.4, "waving"), ...ring([-38.2, 49.6], 0.62, 2, 0.9, "scanning"), ...ring([-40.6, 52.4], 0.62, 2, 2.2, "scanning"),
  [[-44.0, 46.4], [-42.6, 50.5], "checking"], [[-43.0, 45.6], [-42.6, 50.5], "listening"], [[-42.3, 46.6], [-42.6, 50.5], "listening"],
  ...ring([-41.6, 42.6], 0.75, 3, 0.2, "talking"),
  [tank(3.2, 0.8), tank(0, 0), "talking"], [tank(2.2, -0.7), tank(3.2, 0.8), "listening"], [tank(-1.4, 0.3), tank(3, 0), "listening"], [tank(-3.4, -0.6), tank(0, 0), "scanning"],
];
const FORUM_COURT_SPOTS: readonly Spot[] = [
  ...ring([-153.6, 30.9], 0.7, 3, 0.5, "talking"), ...ring([-160.4, 32.9], 0.62, 2, 1.9, "talking"), ...ring([-155.4, 35.5], 0.7, 3, 2.4, "talking"),
];
/** Gangs at the Central Baths: a stack of brick, a mortar trough, the stylobate, the mason's wall, the dug tank. */
const SITE_SPOTS: readonly Spot[] = [
  [[-65.9, -26.1], [-65.3, -26.1], "checking"], [[-65.3, -25.4], [-65.3, -26.1], "checking"], [[-62.6, -22.9], [-61.3, -22.6], "checking"],
  [[-66.9, -17.2], [-67.6, -17.9], "checking"], [[-66.8, -18.6], [-67.6, -18.2], "checking"], [[-70.3, -21.6], [-70.1, -20.4], "checking"], [[-69.0, -23.6], [-70.4, -24.6], "scanning"],
  [[-66.0, -22.2], [-65.2, -22.5], "talking"], [[-65.9, -23.1], [-66.0, -22.2], "listening"], [[-72.9, -29.4], [-73.8, -29.8], "checking"],
];

const tables = new WeakMap<MapBuilding, readonly CrowdFigure[]>();
const courtFigures = (name: string, spots: readonly Spot[], wears: Outfits) => (map: CityMap, b: MapBuilding): readonly CrowdFigure[] => {
  const hit = tables.get(b);
  if (hit) return hit;
  const y = landmarkBaseY(map, b) + 0.12 + COURT_LIFT;
  const list = spots.map(([[x, z], [tx, tz], activity], i): CrowdFigure => {
    const id = dressedId(`${name}.${i}`, wears, "man");
    return { id, zone: "court", at: [x, y, z], heading: Math.atan2(tz - z, tx - x), posture: "standing", activity, rank: hash01(id) * 0.9 };
  });
  tables.set(b, list);
  return list;
};
/** The walls of the building hide its open court from the street: the court as a round of this radius, `topM` high. */
const courtShell = (x: number, z: number, radius: number, topM: number) => (map: CityMap, b: MapBuilding): VenueShellOf => [x, z, radius, landmarkBaseY(map, b) + 0.12 + topM / M];

/** Two or more people walking up and down a line in an open court. */
const strolls = new WeakMap<MapBuilding, Way>();
function stroll(map: CityMap, b: MapBuilding, minute: number, line: readonly Point2[], people: readonly string[], paceM: number, emit: Emit): void {
  let way = strolls.get(b);
  if (!way) { const y = landmarkBaseY(map, b) + 0.12 + 0.03 / M; strolls.set(b, (way = wayOf([leg(line.map(([x, z]): Point3 => [x, y, z]), { walled: true })], 0.01))); }
  const { length } = way;
  people.forEach((id, i) => {
    const gone = ((minute * paceM) / M + i * length * 0.61) % (length * 2), back = gone > length, spot = alongWay(way, back ? gone - length : gone, back);
    // Side by side with whoever comes the other way: each keeps to the right.
    if (spot) emit({ id, ...spot, at: [spot.at[0] - Math.sin(spot.heading) * 0.13, spot.at[1], spot.at[2] + Math.cos(spot.heading) * 0.13], alpha: 1 });
  });
}
const PORTICO: readonly Point2[] = [[-38.9, 39.5], [-36.9, 42.8], [-34.6, 46.2], [-33.2, 48.7], [-32.5, 50.1]];
const SITE_WAY: readonly Point2[] = [[-66.2, -14.6], [-65.0, -18.0], [-64.4, -21.2], [-66.6, -25.0], [-65.6, -27.4]];
const COURT_MEN: Outfits = ["tunica-poor", "tunica-servus", "tunica-citizen"];
const team = (name: string, count: number, wears: Outfits): readonly string[] => Array.from({ length: count }, (_, i) => named(`${name}.${i}`, wears, "man"));

export const STABIAN_CROWD: VenueCrowd = {
  figures: courtFigures("stabian-baths.court", STABIAN_COURT_SPOTS, COURT_MEN), shell: courtShell(-41, 48, 9.5, 3), density: { court: 1 }, actorZone: "none",
  moving(map, b, minute, state, data, emit) {
    suitePeople(map, b, minute, state, data, STABIAN_SUITES, emit);
    if (state.fill > 0.4) stroll(map, b, minute, PORTICO, team("stabian-baths.stroll", 3, ["toga", "tunica-citizen"]), WALK_PACE_M * 0.7, emit);
  },
};
export const FORUM_CROWD: VenueCrowd = {
  figures: courtFigures("forum-baths.court", FORUM_COURT_SPOTS, ["toga", "tunica-citizen", "tunica-poor"]), shell: courtShell(-156.6, 33, 6.5, 3), density: { court: 1 }, actorZone: "none",
  moving: (map, b, minute, state, data, emit) => suitePeople(map, b, minute, state, data, FORUM_SUITES, emit),
};
export const CENTRAL_CROWD: VenueCrowd = {
  figures: courtFigures("central-baths.site", SITE_SPOTS, BUILDERS), shell: courtShell(-68, -22, 9, 2), density: { court: 1 }, actorZone: "none",
  moving(map, b, minute, state, _data, emit) {
    if (state.fill > 0) stroll(map, b, minute, SITE_WAY, team("central-baths.carrier", 4, BUILDERS), WALK_PACE_M * 0.8, emit);
  },
};
