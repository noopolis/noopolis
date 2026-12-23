// The people of four Pompeian sanctuaries by the clock: a priest with servers at the altar and worshippers round it while
// an offering or a service runs, coming in before it and leaving after it, and a few visitors in the court in between.
// The hours and what each rests on are data in pompeii-venue-schedule.ts, the places in pompeii-temple-sites.ts.
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { landmarkBaseY, landmarkFrame } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { TEMPLE_SITES, type TemplePlace, type TempleRole, type TempleSite } from "./pompeii-temple-sites.ts";
import { alongWay, dressedId, leg, wayMinutes, wayOf, WALK_PACE_M, type CrowdFigure, type MovingPerson, type VenueCrowd, type Way } from "./pompeii-venue-crowd.ts";
import { ISIS_TEMPLE, type VenueId, type VenueState } from "./pompeii-venue-schedule.ts";
import type { Point3 } from "./street-path-types.ts";

type Outfits = Parameters<typeof dressedId>[1];
const DRESS: Readonly<Record<TempleRole, Outfits>> = {
  priest: ["toga", "stola-palla"], server: ["tunica-servus"],
  worshipper: ["toga", "tunica-citizen", "tunica-poor", "tunica-femina", "stola-palla"], visitor: ["tunica-citizen", "tunica-poor", "tunica-femina", "stola-palla"],
};
const LINEN: Outfits = ["sacerdos-linen"];

export interface TempleFigure extends CrowdFigure { readonly way: Way | undefined }
const tables = new WeakMap<MapBuilding, readonly TempleFigure[]>();

/** Everyone with a place in the sanctuary. The rank gives the order they come in, and go in reverse: priests first, then from the altar outwards. */
export function templeFigures(site: TempleSite, map: CityMap, b: MapBuilding): readonly TempleFigure[] {
  const hit = tables.get(b);
  if (hit) return hit;
  const at3 = (at: TemplePlace["at"]): Point3 => { const [x, z] = site.point(b, at); return [x, site.floor(map, b, at), z]; };
  const crowd = site.places.filter((p) => p.role !== "visitor").length;
  let order = 0;
  const list = site.places.map((p, i): TempleFigure => {
    const id = dressedId(`${site.venue}.${p.role}.${i}`, p.role === "priest" && site.venue === ISIS_TEMPLE ? LINEN : DRESS[p.role], p.body);
    const at = at3(p.at), [tx, tz] = site.point(b, p.to);
    const stops = [...p.by, p.at], line = stops.flatMap((q, k): Point3[] => {
      const from = stops[k - 1];
      if (!from) return [at3(q)];
      const n = Math.max(1, Math.ceil(Math.hypot(q[0] - from[0], q[1] - from[1]) / 0.25));
      return Array.from({ length: n }, (_, j) => at3([from[0] + ((q[0] - from[0]) * (j + 1)) / n, from[1] + ((q[1] - from[1]) * (j + 1)) / n]));
    });
    return {
      id, zone: p.role, at, heading: Math.atan2(tz - at[2], tx - at[0]), posture: "standing", activity: p.activity,
      rank: p.role === "visitor" ? 1 : 0.11 + (0.83 * order++) / crowd, way: p.by.length ? wayOf([leg(line, { walled: true })]) : undefined,
    };
  });
  tables.set(b, list);
  return list;
}

/** Those on their way in or out while the place fills or empties: the minute their rank and the filling cross, and the walk before or after it. */
function onTheWay(list: readonly TempleFigure[], minute: number, state: VenueState, rule: string | undefined, emit: (p: MovingPerson) => void): void {
  const e = state.entry;
  if (!e || (rule !== "ramp-up" && rule !== "ramp-down")) return;
  const arriving = rule === "ramp-up", span = e.endMin - e.startMin;
  for (const { id, rank, way, zone } of list) {
    if (!way || zone === "visitor") continue;
    const hour = e.startMin + (arriving ? (rank - 0.1) / 0.85 : 1 - rank) * span, since = arriving ? hour - minute : minute - hour;
    if (since < 0 || since > wayMinutes(way)) continue;
    const walked = (since * WALK_PACE_M) / M, spot = alongWay(way, arriving ? way.length - walked : walked, !arriving);
    if (spot) emit({ id, ...spot });
  }
}

/** Minutes one visitor stays, and from one visitor to the next at the same place. */
const VISIT_MIN = 13, EVERY_MIN = 24;
/** Visitors in the open court: each comes, stands for a while and goes, one after another at each place. */
function comeAndGo(list: readonly TempleFigure[], minute: number, state: VenueState, emit: (p: MovingPerson) => void): void {
  const e = state.entry;
  if (!e || state.phase !== "open-court") return;
  list.filter((f) => f.zone === "visitor").forEach((f, i, all) => {
    const { way } = f, since = minute - e.startMin - (i * EVERY_MIN) / all.length, turn = Math.floor(since / EVERY_MIN);
    if (!way || since < 0 || e.startMin + (i * EVERY_MIN) / all.length + (turn + 1) * EVERY_MIN > e.endMin) return;
    const t = since - turn * EVERY_MIN, walk = wayMinutes(way), pace = WALK_PACE_M / M;
    const spot = t < walk ? alongWay(way, t * pace) : t > walk + VISIT_MIN ? alongWay(way, (t - walk - VISIT_MIN) * pace, true) : { at: f.at as Point3, heading: f.heading, activity: f.activity, walled: true };
    if (spot) emit({ id: f.id, ...spot });
  });
}

const templeCrowd = (site: TempleSite): VenueCrowd => ({
  figures: (map, b) => templeFigures(site, map, b).filter((f) => f.zone !== "visitor"),
  // The precinct wall: the box of a court with a wall all round, else a round as wide as the court is, low enough that a
  // street eye looks over nothing but the wall's top.
  shell(map, b) {
    const f = landmarkFrame(b.rings[0] ?? []), top = landmarkBaseY(map, b) + 2 / M;
    return site.closed ? [f.cx, f.cz, f.halfU, top, f.u[0], f.u[1], f.halfU / f.halfV, 1] : [f.cx, f.cz, Math.min(f.halfU, f.halfV), top];
  },
  density: { priest: 1, server: 1, worshipper: 1 }, actorZone: "none",
  moving(map, b, minute, state, data, emit) {
    const list = templeFigures(site, map, b);
    onTheWay(list, minute, state, data.venues[state.venue]?.fills[state.phase], emit);
    comeAndGo(list, minute, state, emit);
  },
});
export const TEMPLE_CROWDS: Readonly<Record<VenueId, VenueCrowd>> = Object.fromEntries(TEMPLE_SITES.map((site) => [site.venue, templeCrowd(site)]));
