// Berlin's eight bespoke landmarks mapped by the names in packages/registry/cities/berlin/city.json:
// Brandenburger Tor, Reichstagsgebaeude, Berliner Fernsehturm, Berliner Dom, Rotes Rathaus, Altes Museum,
// Konzerthaus Berlin and Berlin Hauptbahnhof.
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";
import { centreOf } from "./amsterdam-landmark-kit.ts";
import {
  BRANDENBURGER_ATTIC, drawBrandenburgerTor, drawReichstag, drawRotesRathaus, metres, REICHSTAG_CORNICE,
  ROTES_RATHAUS_CORNICE,
} from "./berlin-landmark-civic.ts";
import { drawAltesMuseum, drawBerlinerDom, drawKonzerthaus } from "./berlin-landmark-culture.ts";
import {
  altesMuseumFixtures, berlinerDomFixtures, brandenburgerTorFixtures, fernsehturmFixtures, hauptbahnhofFixtures,
  konzerthausFixtures, reichstagFixtures, rotesRathausFixtures,
} from "./berlin-landmark-interiors.ts";
import { drawFernsehturm, drawHauptbahnhof } from "./berlin-landmark-modern.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import {
  ALTES_MUSEUM_FINISH, BERLINER_DOM_FINISH, BRANDENBURGER_TOR_FINISH, FERNSEHTURM_FINISH, KONZERTHAUS_FINISH,
  REICHSTAG_FINISH, ROTES_RATHAUS_FINISH,
} from "./skin-berlin-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const HAUPTBAHNHOF_FINISH: InteriorFinish = {
  floors: { "ticket-hall": "#d5d0c6", "shop-floor": "#cfc9bc", cafe: "#c7beb0", waiting: "#c9c4ba", passage: "#bdb8ae" },
  hall: ["#d8d3c9", "#968f83"],
};

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

function courtyardSpan(rings: readonly (readonly Point2[])[], fallback: Point2): { axis: Point2; through: Point2; gap: number } {
  const [c1, c2] = [centreOf(rings[1] ?? []), centreOf(rings[2] ?? [])];
  const d = Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) || 1;
  const axis: Point2 = [-(c2[1] - c1[1]) / d, (c2[0] - c1[0]) / d], across: Point2 = [(c2[0] - c1[0]) / d, (c2[1] - c1[1]) / d];
  const middle: Point2 = rings.length > 2 ? [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2] : fallback;
  const reach = (ring: readonly Point2[]): number =>
    Math.min(...ring.map(([x, z]) => Math.abs((x - middle[0]) * across[0] + (z - middle[1]) * across[1])));
  const gap = rings.length > 2 ? Math.max(3, Math.min(reach(rings[1] ?? []), reach(rings[2] ?? [])) * 2 - .4) : 6;
  return { axis, through: middle, gap };
}

const BRANDENBURGER_TOR: MapLandmark = {
  top: 27 / CITY_UNIT,
  draw: drawBrandenburgerTor,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [[room("reception", "Besucherinfo", 2), room("chapel", "Raum der Stille", 2)]],
      spare: cycle([["storage", "Torwache"], ["gallery", "Ausstellung"]]),
      storeys: 1, eave: BRANDENBURGER_ATTIC, axis: u, hall: { width: 1.5, through: b.centre },
      finish: BRANDENBURGER_TOR_FINISH, what: "Langhans' neoclassical triumphal gate at Pariser Platz",
      fixtures: brandenburgerTorFixtures,
    };
  },
};

const REICHSTAG_ROOMS: readonly (readonly (readonly [string, string])[])[] = [
  [["office", "Fraktionsbuero"], ["meeting", "Westfoyer"], ["meeting", "Ostfoyer"], ["office", "Abgeordnetenbuero"]],
  [["meeting", "Pressegalerie"], ["gallery", "Dachterrasse"], ["gallery", "Kuppelzugang"]],
];

const REICHSTAG: MapLandmark = {
  top: 48 / CITY_UNIT,
  draw: drawReichstag,
  plan(_map, b) {
    const { axis, through, gap } = courtyardSpan(b.rings, b.centre);
    return {
      floors: [
        [room("council", "Plenarsaal", 3), room("meeting", "Westfoyer", 2), room("meeting", "Ostfoyer", 2)],
        [room("meeting", "Besuchertribuene", 2), room("gallery", "Dachterrasse", 2)],
      ],
      spare: (floor, slot) => cycle(REICHSTAG_ROOMS[Math.min(floor, 1)]!)(floor, slot),
      storeys: 2, eave: REICHSTAG_CORNICE, axis, hall: { width: Math.min(14, gap), through },
      finish: REICHSTAG_FINISH, what: "Seat of the German Bundestag under Norman Foster's glass dome",
      fixtures: reichstagFixtures,
    };
  },
};

const FERNSEHTURM: MapLandmark = {
  top: 368 / CITY_UNIT + 2,
  draw: drawFernsehturm,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("reception", "Eingangshalle", 2), room("spare-office", "Kasse", 2)],
        [room("cafe", "Sphere Restaurant", 2)],
      ],
      spare: cycle([["gallery", "Aussichtsetage"], ["lobby", "Foyer"], ["dining", "Telecafe"]]),
      storeys: 2, eave: metres(10), axis: u, hall: { width: 4.4, through: b.centre },
      finish: FERNSEHTURM_FINISH, what: "Berlin's 368m television tower at Alexanderplatz",
      fixtures: fernsehturmFixtures,
    };
  },
};

const BERLINER_DOM: MapLandmark = {
  top: 99 / CITY_UNIT,
  draw: drawBerlinerDom,
  plan(_map, b) {
    const { v } = orientedBox(b.rings[0] ?? []);
    const axis: Point2 = v[0] > 0 ? v : [-v[0], -v[1]];
    return {
      floors: [
        [room("chapel", "Tauf- und Traukirche", 2), room("storage", "Kaisertreppenhaus", 2)],
        [room("gallery", "Dommuseum", 2)],
      ],
      spare: cycle([["chapel", "Seitenkapelle"], ["storage", "Sakristei"], ["gallery", "Emporengalerie"]]),
      storeys: 2, eave: metres(28), axis, hall: { width: 11, through: b.centre },
      finish: BERLINER_DOM_FINISH, what: "Neo-Baroque Protestant cathedral on Museumsinsel",
      fixtures: berlinerDomFixtures,
    };
  },
};

const ROTES_RATHAUS: MapLandmark = {
  top: 78 / CITY_UNIT,
  draw: drawRotesRathaus,
  plan(_map, b) {
    const { v } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("reception", "Eingangshalle", 2), room("archive", "Stadtarchiv", 2)],
        [room("council", "Senatssaal", 3), room("meeting", "Wappensaal", 2), room("archive", "Ratsbibliothek", 2)],
      ],
      spare: cycle([["office", "Senatskanzlei"], ["meeting", "Beratungssaal"], ["archive", "Archiv"]]),
      storeys: 2, eave: ROTES_RATHAUS_CORNICE, axis: v, hall: { width: 5.5, through: b.centre },
      finish: ROTES_RATHAUS_FINISH, what: "Red brick town hall of Berlin with its 74m clock tower",
      fixtures: rotesRathausFixtures,
    };
  },
};

const ALTES_MUSEUM: MapLandmark = {
  top: 24 / CITY_UNIT,
  draw: drawAltesMuseum,
  plan(_map, b) {
    const { axis, through, gap } = courtyardSpan(b.rings, b.centre);
    return {
      floors: [
        [room("reception", "Kassenhalle", 2), room("gallery", "Antikensammlung", 2)],
        [room("gallery", "Skulpturensaal", 2), room("storage", "Depot", 2)],
      ],
      spare: cycle([["gallery", "Antikensammlung"], ["gallery", "Vasenkammer"], ["storage", "Archiv"]]),
      storeys: 2, eave: metres(18.6), axis, hall: { width: Math.min(7.5, gap), through },
      finish: ALTES_MUSEUM_FINISH, what: "Schinkel's classical museum and Pantheon rotunda on Lustgarten",
      fixtures: altesMuseumFixtures,
    };
  },
};

const KONZERTHAUS: MapLandmark = {
  top: 33 / CITY_UNIT,
  draw: drawKonzerthaus,
  plan(_map, b) {
    const { v } = orientedBox(b.rings[0] ?? []);
    const axis: Point2 = v[0] > 0 ? v : [-v[0], -v[1]];
    return {
      floors: [
        [room("lobby", "Vestibuel", 2), room("meeting", "Werner-Otto-Saal", 2)],
        [room("theater", "Kleiner Saal", 2), room("breakroom", "Musikclub", 2)],
      ],
      spare: cycle([["meeting", "Probenraum"], ["storage", "Garderobe"], ["lobby", "Foyer"]]),
      storeys: 2, eave: metres(20), axis, hall: { width: 8.5, through: b.centre },
      finish: KONZERTHAUS_FINISH, what: "Schinkel's neoclassical concert hall on Gendarmenmarkt",
      fixtures: konzerthausFixtures,
    };
  },
};

const HAUPTBAHNHOF: MapLandmark = {
  top: 47 / CITY_UNIT,
  draw: drawHauptbahnhof,
  plan(map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    const concourse: StreetRoom[] = [
      room("ticket-hall", "Reisezentrum", 3), room("shop-floor", "Einkaufspassage", 2),
      room("cafe", "Bahnhofscafe"), room("waiting", "Wartehalle", 2),
      room("passage", "Weststeg", 2), room("passage", "Oststeg", 2),
    ];
    return {
      floors: [concourse, [room("waiting", "Stadtbahnhalle", 2)]],
      spare: cycle([["shop-floor", "Ladengalerie"], ["cafe", "Bistro"], ["spare-office", "DB Betrieb"]]),
      storeys: 2, eave: metres(12), axis: u, hall: { width: 8, through: b.centre },
      finish: HAUPTBAHNHOF_FINISH, what: "Berlin's glass-and-steel crossing main railway station",
      fixtures: (frame) => hauptbahnhofFixtures(map, b, frame, concourse),
    };
  },
};

/** Berlin's eight bespoke landmark builders, keyed by city.json landmark id (`berlin/<name>`). */
export const berlinLandmarks: Readonly<Record<string, MapLandmark>> = {
  "berlin/brandenburger-tor": BRANDENBURGER_TOR,
  "berlin/reichstag": REICHSTAG,
  "berlin/fernsehturm": FERNSEHTURM,
  "berlin/berliner-dom": BERLINER_DOM,
  "berlin/rotes-rathaus": ROTES_RATHAUS,
  "berlin/altes-museum": ALTES_MUSEUM,
  "berlin/konzerthaus": KONZERTHAUS,
  "berlin/hauptbahnhof": HAUPTBAHNHOF,
};
