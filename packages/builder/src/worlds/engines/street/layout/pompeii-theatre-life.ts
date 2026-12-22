// The people of the Large Theatre by the clock: spectators seated by cavea zone (ima, media, summa, tribunalia and the
// orchestra), and actors on the pulpitum only while a performance runs. The numbers of seats come from the same rows
// the bowl is drawn with (pompeii-theatre-frame.ts), so a figure sits on a tread that exists.
// Zone filling is INFERRED: Mau 1899 p.143 gives about 5000 places and nothing on how full a show was. Seating by rank
// is attested for Rome (decurions on the ima ledges and in the orchestra, Mau p.143; magistrates and priestesses on the
// tribunalia, Mau p.145), and applied to Pompeii by inference. The audience drawn is a sample, one figure per 1.5 m of row.
import { landmarkBaseY } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import {
  CAVEA, CAVEA_ROWS, CHAIR_H, orchestraChairs, STAIR_ANGLES, STAIR_HALF, THEATRE_ORG_U, THEATRE_ORG_V, theatreFrame, type CaveaZone,
} from "./pompeii-theatre-frame.ts";
import { TRIBUNAL_SEAT, tribunalSpots } from "./pompeii-theatre-passages.ts";
import { STAGE_TOP, THEATRE_PLINTH } from "./pompeii-theatre-ad79.ts";
import { ASSUMED_DAY, LARGE_THEATRE, POMPEII_VENUE_DATA, AMPHITHEATRE, CENTRAL_BATHS, FORUM_BATHS, STABIAN_BATHS, venueBuilding, venueState, type VenueData, type VenueId, type VenueState } from "./pompeii-venue-schedule.ts";
import { AMPHITHEATRE_CROWD } from "./pompeii-amphitheatre-life.ts";
import { CENTRAL_CROWD, FORUM_CROWD, STABIAN_CROWD } from "./pompeii-bath-life.ts";
import { TEMPLE_CROWDS } from "./pompeii-temple-life.ts";
import { dressedId, figurePose, hash01, movingPose, type CrowdFigure, type VenueCrowd } from "./pompeii-venue-crowd.ts";
import type { NightPose } from "./red-window-figures.ts";

export type { CrowdFigure, VenueCrowd } from "./pompeii-venue-crowd.ts";

export type TheatreZone = CaveaZone | "orchestra" | "tribunalia" | "stage";

export interface TheatreFigure extends CrowdFigure {
  readonly zone: TheatreZone;
}

/** How full each zone is at the peak of a show. Inferred; the lower rows fill first, the gallery last. */
export const ZONE_DENSITY: Readonly<Record<TheatreZone, number>> = {
  ima: 0.95, diazoma: 0, media: 0.6, summa: 0.5, orchestra: 0.9, tribunalia: 1, stage: 1,
};
/** Metres of row one drawn spectator stands for. */
export const SEAT_SPACING_M = 1.5;
const UNIT_M = 2.4;

type Outfits = Parameters<typeof dressedId>[1];
/** Dress by place, as seating by rank asks: togas in front, tunics above, households and women in the gallery; players in costume. */
const WEARS: Readonly<Record<TheatreZone, Outfits>> = {
  orchestra: ["toga"], ima: ["toga", "tunica-citizen"], diazoma: ["tunica-citizen"], media: ["tunica-citizen", "toga", "tunica-opifex", "worker-cloak"],
  summa: ["tunica-femina", "stola-palla", "tunica-poor", "tunica-servus"], tribunalia: ["toga"], stage: ["histrio"],
};

const tables = new WeakMap<MapBuilding, readonly TheatreFigure[]>();

/** Every place a figure can stand in the theatre, built once per building. */
export function theatreFigures(map: CityMap, b: MapBuilding): readonly TheatreFigure[] {
  const hit = tables.get(b);
  if (hit) return hit;
  const fr = theatreFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b) + THEATRE_PLINTH;
  const list: TheatreFigure[] = [];
  const worldAt = (su: number, sv: number, y: number): [number, number, number] => { const [x, z] = fr.at(su, sv); return [x, y0 + y, z]; };
  const org = fr.at(THEATRE_ORG_U, THEATRE_ORG_V);
  const facing = (x: number, z: number): number => Math.atan2(org[1] - z, org[0] - x);
  const push = (base: string, zone: TheatreZone, su: number, sv: number, y: number, heading: number, step?: number, activity = "listening", wears = WEARS[zone]): void => {
    const id = dressedId(base, wears);
    list.push({ id, zone, at: worldAt(su, sv, y), heading, posture: step === undefined ? "standing" : "seated", activity, rank: hash01(base), step });
  };
  CAVEA_ROWS.forEach((row, ri) => {
    if (row.zone === "diazoma") return;
    const rm = (row.f0 + row.f1) / 2, radius = fr.rMax * rm;
    const count = Math.max(8, Math.floor((Math.PI * radius * UNIT_M) / SEAT_SPACING_M));
    const g = STAIR_HALF / radius + 0.04;
    for (let k = 0; k < count; k++) {
      const a = ((k + 0.5) / count) * Math.PI;
      if (STAIR_ANGLES.some((s) => Math.abs(s - a) < g)) continue;
      const [su, sv] = fr.polar(rm, a), [x, z] = fr.at(su, sv);
      push(`theatre.${row.zone}.${ri}.${k}`, row.zone, su, sv, row.y, facing(x, z), row.y - row.below);
    }
  });
  // The orchestra: chairs of the decurions in three arcs inside the horseshoe (Mau p.143).
  orchestraChairs(fr).forEach(({ arc, su, sv }, i, all) => {
    const [x, z] = fr.at(su, sv), k = i - all.findIndex((c) => c.arc === arc);
    push(`theatre.orchestra.${arc}.${k}`, "orchestra", su, sv, CAVEA.orchestraY + CHAIR_H, facing(x, z), CHAIR_H);
  });
  // The tribunalia over the parodoi: the magistrate who gave the play on one, the priestesses on the other (Mau p.145).
  tribunalSpots(fr).forEach((s, i) => {
    const [x, z] = fr.at(s.su, s.sv);
    push(`theatre.tribunalia.${i}`, "tribunalia", s.su, s.sv, s.y, facing(x, z), TRIBUNAL_SEAT, undefined, s.side > 0 ? ["stola-palla"] : undefined);
  });
  // The actors on the pulpitum, facing the cavea: seven players spread along the stage (Mau p.146).
  const stageFace = Math.atan2(fr.at(0, 3.9)[1] - fr.at(0, 2.9)[1], fr.at(0, 3.9)[0] - fr.at(0, 2.9)[0]);
  for (let i = 0; i < 7; i++) {
    const su = (i - 3) * Math.min(3.2, fr.stageLen / 9) + (i % 2 ? 0.4 : -0.4), sv = 2.7 + (i % 3) * 0.3;
    push(`theatre.actor.${i}`, "stage", su, sv, STAGE_TOP, stageFace + (i % 2 ? 0.25 : -0.2), undefined, i % 3 === 0 ? "talking" : "listening");
  }
  tables.set(b, list);
  return list;
}

/** The figures present at a clock reading. A zone fills by its density; the actor zone is present only while actors are. */
export function theatreCast<F extends CrowdFigure>(
  table: readonly F[], state: VenueState, density: Readonly<Record<string, number>> = ZONE_DENSITY, actorZone = "stage",
): F[] {
  if (state.phase === "closed") return [];
  return table.filter((f) => (f.zone === actorZone ? state.actors : f.rank < state.fill * (density[f.zone] ?? 0)));
}

/** Counts by zone at a clock reading, for the audits. */
export function theatreCounts(map: CityMap, b: MapBuilding, minute: number): Record<TheatreZone | "audience" | "actors", number> {
  const state = venueState(LARGE_THEATRE, { minute, warm: true, day: ASSUMED_DAY });
  const counts = { ima: 0, diazoma: 0, media: 0, summa: 0, orchestra: 0, tribunalia: 0, stage: 0, audience: 0, actors: 0 };
  for (const f of theatreCast(theatreFigures(map, b), state)) {
    counts[f.zone]++;
    if (f.zone === "stage") counts.actors++;
    else counts.audience++;
  }
  return counts;
}

type Shell = readonly [number, number, number, number];
const shells = new WeakMap<MapBuilding, Shell>();

/** The drum as a cylinder (centre x, z, radius, wall top, world units): what hides the audience from an eye outside. */
function theatreShell(map: CityMap, b: MapBuilding): Shell {
  const hit = shells.get(b);
  if (hit) return hit;
  const fr = theatreFrame(b.rings[0] ?? []), [x, z] = fr.at(THEATRE_ORG_U, THEATRE_ORG_V);
  const shell = [x, z, fr.rMax, landmarkBaseY(map, b) + THEATRE_PLINTH + CAVEA.rimY] as const;
  shells.set(b, shell);
  return shell;
}

export const VENUE_CROWDS: Readonly<Record<VenueId, VenueCrowd>> = {
  [LARGE_THEATRE]: { figures: theatreFigures, shell: theatreShell, density: ZONE_DENSITY, actorZone: "stage" },
  [AMPHITHEATRE]: AMPHITHEATRE_CROWD,
  [STABIAN_BATHS]: STABIAN_CROWD, [FORUM_BATHS]: FORUM_CROWD, [CENTRAL_BATHS]: CENTRAL_CROWD,
  ...TEMPLE_CROWDS,
};

/** Pushes every venue's people for the clock minute as scenery poses. Pompeii only; other cities draw nothing here. */
export function venueLifePoses(
  map: CityMap, minute: number, emit: (pose: NightPose) => void, data: VenueData = POMPEII_VENUE_DATA, crowds: Readonly<Record<VenueId, VenueCrowd>> = VENUE_CROWDS,
): void {
  if (map.city !== "pompeii" || minute < 0) return;
  for (const [venue, crowd] of Object.entries(crowds)) {
    const b = venueBuilding(map, venue, data);
    if (!b) continue;
    const state = venueState(venue, { minute, warm: true }, data), shell = crowd.shell(map, b), shut = crowd.closedOnly ? { closedOnly: b.index } : {};
    for (const f of theatreCast(crowd.figures(map, b), state, crowd.density, crowd.actorZone)) {
      emit({ ...figurePose(f), venue, ...shut, ...(f.zone === crowd.actorZone ? {} : { shell }) });
    }
    crowd.moving?.(map, b, minute, state, data, (person) => emit({ ...movingPose(person), venue, ...shut, ...(person.walled && { shell }), ...(person.indoors && { indoors: b.index }) }));
  }
}
