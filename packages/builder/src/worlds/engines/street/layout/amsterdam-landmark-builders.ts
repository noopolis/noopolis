// The great buildings of Amsterdam's map drawn as themselves rather than as plain masses: the Oude Kerk, the Paleis op
// de Dam, the Nieuwe Kerk, the Westerkerk and its tower, the Zuiderkerk, the Ronde Lutherse Kerk. Each has its exterior (amsterdam-landmark-*.ts) and, when it is opened, its
// own program inside: a church's nave is its plan's hall, running from the organ to the choir between its chapels;
// the palace's hall is the Burgerzaal between its courtyards, the Vierschaar under it and the chambers round it.
// Structure only: the colours are the skin's (skin-amsterdam-landmarks.ts). cities/amsterdam/city.json names them
// (`landmarks`) and areas.geo.json gives the mapped name each is found by.
import { orientedBox, ringArea } from "../../../shared/layout/index.ts";
import { churchFixtures, type ChurchInterior } from "./amsterdam-landmark-church-interior.ts";
import { centreOf } from "./amsterdam-landmark-kit.ts";
import { drawOudeKerk, oudeKerkParts } from "./amsterdam-landmark-oude-kerk.ts";
import { drawPaleis, PALEIS_CORNICE } from "./amsterdam-landmark-paleis.ts";
import { paleisFixtures } from "./amsterdam-landmark-paleis-interior.ts";
import { drawNieuweKerk, nieuweKerkParts } from "./amsterdam-landmark-nieuwe-kerk.ts";
import { drawWesterkerk, drawWestertoren, WESTERTOREN_TOP } from "./amsterdam-landmark-westerkerk.ts";
import { drawZuiderkerk, ZUIDERTOREN_TOP, zuiderkerkParts } from "./amsterdam-landmark-zuiderkerk.ts";
import { drawRondeLutherse, RONDE_LUTHERSE_TOP, rondeLutherseDrum } from "./amsterdam-landmark-ronde-lutherse.ts";
import { STOPERA } from "./amsterdam-landmark-stopera.ts";
import { NRC_GEBOUW } from "./amsterdam-landmark-nrc.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import type { LandmarkPlan, MapLandmark } from "./city-landmark-types.ts";
import { room } from "./city-map-rooms.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";
import { NIEUWE_KERK_LOOK, OUDE_KERK_LOOK, PALEIS_LOOK, RONDE_LUTHERSE_LOOK, WESTERKERK_LOOK, ZUIDERKERK_LOOK } from "./skin-amsterdam-landmarks.ts";

const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];
const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom => room(...names[slot % names.length]!);
// A place's own rooms on a church's or palace's floor, renamed for what they are there.
const renamed = (rooms: readonly (readonly StreetRoom[])[], names: Readonly<Record<string, string>>): StreetRoom[] =>
  rooms.flat().map((r) => names[r.type ?? ""] && !r.name.startsWith(names[r.type ?? ""]!) ? { ...r, name: names[r.type ?? ""]! } : r);

// The span of some parts across an axis: from, to.
function spanAcross(pieces: readonly MapBuilding[], [ux, uz]: Point2): [number, number] {
  const values = pieces.flatMap((p) => (p.rings[0] ?? []).map(([x, z]) => -x * uz + z * ux));
  return [Math.min(...values), Math.max(...values)];
}
const pointAcross = ([ux, uz]: Point2, at: Point2, v: number): Point2 => {
  const now = -at[0] * uz + at[1] * ux;
  return [at[0] - uz * (v - now), at[1] + ux * (v - now)];
};

const OUDE_KERK: MapLandmark = {
  draw: drawOudeKerk,
  onParts: true,
  plan(map, b, own) {
    const { ground, shaft } = oudeKerkParts(map, b);
    // The three parallel aisles under the long roofs are the hall: from the tower to the choir.
    const aisles = ground.filter((p) => ringArea(p.rings[0] ?? []) > 80).sort((p, q) => ringArea(q.rings[0] ?? []) - ringArea(p.rings[0] ?? []));
    const axis = orientedBox(aisles[0]?.rings[0] ?? b.rings[0] ?? []).u, [lo, hi] = spanAcross(aisles.length ? aisles : [b], axis);
    const through = pointAcross(axis, b.centre, (lo + hi) / 2);
    const tower = shaft ? centreOf(shaft.rings[0] ?? []) : b.centre, westward = axis[0] < 0 ? axis : [-axis[0], -axis[1]] as Point2;
    const side = shaft ? Math.sqrt(ringArea(shaft.rings[0] ?? [])) : 0, organ: Point2 = [tower[0] - westward[0] * (side / 2 + .4), tower[1] - westward[1] * (side / 2 + .4)];
    const onAxis = pointAcross(axis, organ, (lo + hi) / 2);
    return {
      floors: [renamed(own, { office: "Consistory", "spare-office": "Consistory", meeting: "Chapter house", breakroom: "Verger's room",
        reception: "Visitors' desk" })],
      spare: cycle([["chapel", "Lady Chapel"], ["chapel", "Iron Chapel"], ["storage", "Sacristy"], ["chapel", "St Sebastian's Chapel"],
        ["chapel", "Holy Sepulchre Chapel"], ["chapel", "Baptistery"], ["storage", "Kerkhuisje"]]),
      storeys: 1, eave: b.top, axis, hall: { width: hi - lo, through }, finish: OUDE_KERK_LOOK.finish, what: "The oldest church in the city",
      fixtures: (frame) => churchFixtures(frame, { look: OUDE_KERK_LOOK, organ: onAxis, pillars: (hi - lo) / 6, bay: 2.6, round: true,
        choir: 8, shutters: false, benches: false }),
    };
  },
};

// The palace's rooms by floor, as Van Campen's plans name them: under the Burgerzaal the bank's vaults, the guard and
// the cells; round it the courts and chambers of the city's government; above them the armoury and the archives.
const PALEIS_ROOMS: readonly (readonly (readonly [string, string])[])[] = [
  [["archive", "Bank of Amsterdam vaults"], ["spare-office", "Guard room"], ["archive", "Treasury"], ["storage", "Prison cells"],
    ["spare-office", "Assay office"], ["archive", "Secretarie archive"], ["spare-office", "Court clerks"], ["spare-office", "Gatekeeper"]],
  [["meeting", "Council Chamber"], ["meeting", "Mayors' Chamber"], ["meeting", "Aldermen's Court"], ["meeting", "Orphans' Chamber"],
    ["archive", "Thesaurie"], ["meeting", "Bankruptcy Chamber"], ["meeting", "Insurance Chamber"], ["meeting", "Marriage Chamber"],
    ["meeting", "Petty Affairs"], ["meeting", "Burgomasters' Cabinet"], ["archive", "Map room"]],
  [["storage", "Armoury"], ["meeting", "Upper gallery"], ["archive", "City archive"], ["meeting", "Guild room"], ["storage", "Attic stores"]],
];

const PALEIS: MapLandmark = {
  draw: drawPaleis,
  onParts: true,
  plan(_map, b, own) {
    // The Burgerzaal runs between the two courtyards, across the line joining them.
    const [c1, c2] = [centreOf(b.rings[1] ?? []), centreOf(b.rings[2] ?? [])], d = Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) || 1;
    const axis: Point2 = [-(c2[1] - c1[1]) / d, (c2[0] - c1[0]) / d], across: Point2 = [(c2[0] - c1[0]) / d, (c2[1] - c1[1]) / d];
    const reach = (ring: readonly Point2[], centre: Point2): number =>
      Math.min(...ring.map(([x, z]) => Math.abs((x - centre[0]) * across[0] + (z - centre[1]) * across[1])));
    const middle: Point2 = [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2];
    const gap = b.rings.length > 2 ? Math.max(3, Math.min(reach(b.rings[1] ?? [], middle), reach(b.rings[2] ?? [], middle)) * 2 - .2) : 6;
    return {
      floors: [[room("tribunal", "Vierschaar", 2)], renamed(own, { office: "Secretarie", "spare-office": "Secretarie",
        reception: "Mayors' anteroom", breakroom: "Messengers' room", meeting: "Magistrates' Chamber" }), []],
      spare: (floor, slot) => cycle(PALEIS_ROOMS[Math.min(floor, 2)]!)(floor, slot),
      storeys: 3, eave: PALEIS_CORNICE, axis, hall: { width: gap, through: middle }, finish: PALEIS_LOOK.finish,
      what: "The town hall of the Golden Age, now the Royal Palace",
      fixtures: (frame) => paleisFixtures(frame, PALEIS_LOOK),
    };
  },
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

const WESTERKERK: MapLandmark = {
  draw: drawWesterkerk,
  onParts: true,
  plan(map, b, own) {
    const pieces = piecesOf(map, b);
    return hallChurch(pieces, b, Math.max(...pieces.map((p) => p.top)) - 2, {
      floors: [renamed(own, {})], spare: cycle([["storage", "Consistory room"], ["chapel", "Baptistery"], ["storage", "Sacristy"]]),
      storeys: 1, finish: WESTERKERK_LOOK.finish, what: "A Protestant hall church of 1631",
    }, { look: WESTERKERK_LOOK, bay: 3.4, round: false, choir: 0, memorial: "Rembrandt memorial", shutters: true, benches: true });
  },
};

const NIEUWE_KERK: MapLandmark = {
  draw: drawNieuweKerk,
  onParts: true,
  top: 23,
  plan(map, b, own) {
    const { high, low } = nieuweKerkParts(map, b);
    return hallChurch([...high, ...low], b, (high[0]?.top ?? b.top) - 6, {
      floors: [renamed(own, { office: "Consistory", "spare-office": "Consistory", meeting: "Chapter house", reception: "Visitors' desk" })],
      spare: cycle([["chapel", "Choir chapel"], ["storage", "Sacristy"], ["chapel", "Baptistery"], ["storage", "Royal waiting room"]]),
      storeys: 1, finish: NIEUWE_KERK_LOOK.finish, what: "The church on the Dam where the kings are inaugurated",
    }, { look: NIEUWE_KERK_LOOK, bay: 2.8, round: true, choir: 8, memorial: "De Ruyter's tomb", shutters: false, benches: true });
  },
};

const ZUIDERKERK: MapLandmark = {
  draw: drawZuiderkerk,
  onParts: true,
  top: ZUIDERTOREN_TOP + 1,
  plan(map, b, own) {
    const { hall, ridge } = zuiderkerkParts(map, b);
    return hallChurch([hall], b, ridge - 2, {
      floors: [renamed(own, {})], spare: cycle([["storage", "Consistory room"], ["storage", "Sacristy"], ["chapel", "Baptistery"]]),
      storeys: 1, finish: ZUIDERKERK_LOOK.finish, what: "The first church built for the Reformed faith, 1611",
    }, { look: ZUIDERKERK_LOOK, bay: 3.2, round: false, choir: 0, shutters: true, benches: true });
  },
};

const WESTERTOREN: MapLandmark = {
  draw: drawWestertoren,
  // The vane on its crown is the highest any landmark reaches.
  top: WESTERTOREN_TOP + 1,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [[room("storage", "Tower hall")]], spare: cycle([["storage", "Bell chamber"], ["storage", "Clock room"]]), storeys: 1, eave: 5,
      axis: u, hall: { width: 1, through: b.centre }, finish: WESTERKERK_LOOK.finish, fixtures: () => [], what: "The Westertoren",
    };
  },
};

// The round church under its dome: the hall is the round space under the drum, the organ against its west wall, the
// rooms of the hotel's conference hall round it.
const RONDE_LUTHERSE: MapLandmark = {
  draw: drawRondeLutherse,
  onParts: true,
  top: RONDE_LUTHERSE_TOP,
  plan(map, b, own) {
    const { c, r } = rondeLutherseDrum(map, b), axis = orientedBox(b.rings[0] ?? []).u, organ: Point2 = [c[0] - axis[0] * (r - .6), c[1] - axis[1] * (r - .6)];
    return {
      floors: [renamed(own, { meeting: "Koepelzaal", reception: "Hotel desk", office: "Event office", "spare-office": "Event office" })],
      spare: cycle([["meeting", "Koepelzaal foyer"], ["storage", "Consistory room"], ["storage", "Sacristy"]]),
      storeys: 1, eave: 9, axis, hall: { width: r * 1.6, through: c }, finish: RONDE_LUTHERSE_LOOK.finish,
      what: "The round Lutheran church of 1671 under its copper dome, now a conference hall",
      fixtures: (frame) => churchFixtures(frame, { look: RONDE_LUTHERSE_LOOK, organ, pillars: 0, bay: 3, round: true, choir: 0, shutters: false, benches: false }),
    };
  },
};

/** Amsterdam's builders, by the name city.json gives them (amsterdam/<name>). */
export const amsterdamLandmarks: Readonly<Record<string, MapLandmark>> = {
  "amsterdam/oude-kerk": OUDE_KERK,
  "amsterdam/paleis": PALEIS,
  "amsterdam/westerkerk": WESTERKERK,
  "amsterdam/westertoren": WESTERTOREN,
  "amsterdam/nieuwe-kerk": NIEUWE_KERK,
  "amsterdam/zuiderkerk": ZUIDERKERK,
  "amsterdam/stopera": STOPERA,
  "amsterdam/nrc-gebouw": NRC_GEBOUW,
  "amsterdam/ronde-lutherse-kerk": RONDE_LUTHERSE,
};
