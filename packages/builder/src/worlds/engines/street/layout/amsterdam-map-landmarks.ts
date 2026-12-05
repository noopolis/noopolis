// The great buildings of the Amsterdam map drawn as themselves rather than as plain masses: the Oude Kerk, the Paleis
// op de Dam, the Westerkerk and its tower, found by their mapped names. Each has its exterior (amsterdam-landmark-*.ts)
// and, when it is opened, its own program inside: a church's nave is its plan's hall, running from the organ to the
// choir between its chapels; the palace's hall is the Burgerzaal between its courtyards, the Vierschaar under it and
// the chambers round it. Structure only: the colours are the skin's (skin-amsterdam-landmarks.ts).
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { churchFixtures } from "./amsterdam-landmark-church-interior.ts";
import { centreOf } from "./amsterdam-landmark-kit.ts";
import { drawOudeKerk, oudeKerkParts } from "./amsterdam-landmark-oude-kerk.ts";
import { drawPaleis, PALEIS_CORNICE } from "./amsterdam-landmark-paleis.ts";
import { paleisFixtures } from "./amsterdam-landmark-paleis-interior.ts";
import { drawWesterkerk, drawWestertoren, WESTERTOREN_TOP } from "./amsterdam-landmark-westerkerk.ts";
import type { AmsterdamMap, MapBuilding } from "./amsterdam-map-data.ts";
import { room } from "./amsterdam-map-rooms.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";
import { OUDE_KERK_LOOK, PALEIS_LOOK, WESTERKERK_LOOK } from "./skin-amsterdam-landmarks.ts";

/** A landmark's interior: its floors (the place's own rooms placed in its program), the rooms it leaves free, how
 *  many storeys under which eave, the plan's axis and great hall, and what its floors hold besides rooms. */
export interface LandmarkPlan {
  floors: StreetRoom[][];
  spare(floor: number, slot: number): StreetRoom;
  storeys: number;
  eave: number;
  axis: Point2;
  hall: { width: number; through: Point2 };
  finish: InteriorFinish;
  fixtures(frame: PlaceFrame): FloorFixtures[];
  what: string;
}

export interface MapLandmark {
  // Draws the exterior (tagged by the caller); returns the top of its highest point.
  draw(m: CitySolids, map: AmsterdamMap, b: MapBuilding): number;
  plan(map: AmsterdamMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan;
}

const piecesOf = (map: AmsterdamMap, b: MapBuilding): MapBuilding[] =>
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

const WESTERKERK: MapLandmark = {
  draw: drawWesterkerk,
  plan(map, b, own) {
    const pieces = piecesOf(map, b), nave = pieces.filter((p) => p.roof === "gabled").sort((p, q) => ringArea(q.rings[0] ?? []) - ringArea(p.rings[0] ?? []))[0];
    const body = pieces.filter((p) => p.top > 3).sort((p, q) => ringArea(q.rings[0] ?? []) - ringArea(p.rings[0] ?? []))[0] ?? b;
    const axis = orientedBox((nave ?? body).rings[0] ?? []).u, [lo, hi] = spanAcross([body], axis), through = pointAcross(axis, body.centre, (lo + hi) / 2);
    const ends = (body.rings[0] ?? []).map(([x, z]) => x * axis[0] + z * axis[1]), west = axis[0] >= 0 ? Math.min(...ends) : Math.max(...ends);
    const along = through[0] * axis[0] + through[1] * axis[1], organ: Point2 = [through[0] + axis[0] * (west - along + Math.sign(along - west) * .5),
      through[1] + axis[1] * (west - along + Math.sign(along - west) * .5)];
    return {
      floors: [renamed(own, {})], spare: cycle([["storage", "Consistory room"], ["chapel", "Baptistery"], ["storage", "Sacristy"]]),
      storeys: 1, eave: Math.max(...pieces.map((p) => p.top)) - 2, axis, hall: { width: hi - lo - .1, through }, finish: WESTERKERK_LOOK.finish,
      what: "A Protestant hall church of 1631",
      fixtures: (frame) => churchFixtures(frame, { look: WESTERKERK_LOOK, organ, pillars: (hi - lo) * .24, bay: 3.4, round: false, choir: 0,
        memorial: "Rembrandt memorial", shutters: true, benches: true }),
    };
  },
};

const WESTERTOREN: MapLandmark = {
  draw: drawWestertoren,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [[room("storage", "Tower hall")]], spare: cycle([["storage", "Bell chamber"], ["storage", "Clock room"]]), storeys: 1, eave: 5,
      axis: u, hall: { width: 1, through: b.centre }, finish: WESTERKERK_LOOK.finish, fixtures: () => [], what: "The Westertoren",
    };
  },
};

/** The highest any landmark reaches: the Westertoren's vane. */
export const LANDMARK_TOP = WESTERTOREN_TOP + 1;

const LANDMARKS: Readonly<Record<string, MapLandmark>> = {
  "Oude Kerk": OUDE_KERK, "Koninklijk Paleis": PALEIS, Westerkerk: WESTERKERK, Westertoren: WESTERTOREN,
};

/** The landmark a map building is, by its mapped name: an outline drawn by its parts, or a building of its own. */
export const mapLandmark = (b: MapBuilding | undefined): MapLandmark | undefined =>
  b?.name && !b.hidden && b.partOf === undefined ? LANDMARKS[b.name] : undefined;
