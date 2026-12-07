// The ten great landmarks of Florence's map drawn as themselves rather than plain masses: Duomo and Brunelleschi's
// Dome, Campanile di Giotto, Battistero di San Giovanni, Palazzo Vecchio, Galleria degli Uffizi, Ponte Vecchio,
// Palazzo Pitti, Basilica di Santa Croce, Basilica di Santa Maria Novella, and Firenze Santa Maria Novella station.
// Each pairs its bespoke exterior with its interior room program and fixtures.
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import { drawSantaCroce, drawSantaMariaNovella, SANTA_CROCE_TOP, SMN_BASILICA_TOP } from "./florence-landmark-basilicas.ts";
import { florenceChurchFixtures } from "./florence-landmark-church-interior.ts";
import {
  palazzoVecchioFixtures, pittiFixtures, ponteVecchioFixtures, smnStationFixtures, uffiziFixtures,
} from "./florence-landmark-civic-interior.ts";
import { BATTISTERO_TOP, CAMPANILE_TOP, drawBattistero, drawCampanile, drawDuomo, DUOMO_TOP } from "./florence-landmark-duomo.ts";
import {
  drawPalazzoPitti, drawPalazzoVecchio, drawUffizi, PALAZZO_PITTI_TOP, PALAZZO_VECCHIO_TOP, UFFIZI_TOP,
} from "./florence-landmark-palazzi.ts";
import { drawPonteVecchio, drawSmnStation, PONTE_VECCHIO_TOP, SMN_STATION_TOP } from "./florence-landmark-ponte-smn.ts";
import { PALAZZO_STROZZI } from "./florence-landmark-palazzo-strozzi.ts";
import {
  BATTISTERO_LOOK, CAMPANILE_LOOK, DUOMO_LOOK, PALAZZO_PITTI_LOOK, PALAZZO_VECCHIO_LOOK, PONTE_VECCHIO_LOOK,
  SANTA_CROCE_LOOK, SMN_BASILICA_LOOK, SMN_STATION_LOOK, UFFIZI_LOOK,
} from "./skin-florence-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom => room(...names[slot % names.length]!);

const renamed = (rooms: readonly (readonly StreetRoom[])[], names: Readonly<Record<string, string>>): StreetRoom[] =>
  rooms.flat().map((r) => names[r.type ?? ""] && !r.name.startsWith(names[r.type ?? ""]!) ? { ...r, name: names[r.type ?? ""]! } : r);

function axisOf(b: MapBuilding): { axis: Point2; width: number } {
  const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
  return { axis: u, width: Math.max(2, hi[1] - lo[1]) };
}

const DUOMO: MapLandmark = {
  draw: drawDuomo,
  top: DUOMO_TOP,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Opera del Duomo", "spare-office": "Old Sacristy", meeting: "Chapter Hall",
        reception: "Visitor Entrance", breakroom: "New Sacristy" })],
      spare: cycle([["chapel", "North Tribune"], ["chapel", "East Tribune"], ["chapel", "South Tribune"],
        ["storage", "Old Sacristy"], ["storage", "New Sacristy"], ["chapel", "Santa Reparata Crypt"],
        ["passage", "Dome Staircase"]]),
      storeys: 1, eave: 12, axis, hall: { width: Math.min(20, width * .56), through: b.centre },
      finish: DUOMO_LOOK.finish, what: "Cattedrale di Santa Maria del Fiore and Brunelleschi's Dome",
      fixtures: (frame) => florenceChurchFixtures(frame, { look: DUOMO_LOOK, pillars: 4.5, bay: 3.4 }),
    };
  },
};

const CAMPANILE: MapLandmark = {
  draw: drawCampanile,
  top: CAMPANILE_TOP,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [
        [room("reception", "Ticket Vestibule"), ...renamed(own, { office: "Bellmaster's Desk" })],
        [room("storage", "Lower Vaulted Chamber")],
        [room("meeting", "Intermediate Gallery")],
        [room("storage", "Belfry Chamber")],
        [room("living", "Panoramic Terrace")],
      ],
      spare: cycle([["storage", "Stone Stair Landing"], ["meeting", "Viewing Gallery"]]),
      storeys: 5, eave: 18, axis, hall: { width: Math.max(1.2, width * .3), through: b.centre },
      finish: CAMPANILE_LOOK.finish, what: "Giotto's polychrome marble bell tower",
      fixtures: (frame) => florenceChurchFixtures(frame, { look: CAMPANILE_LOOK, belfry: true }),
    };
  },
};

const BATTISTERO: MapLandmark = {
  draw: drawBattistero,
  top: BATTISTERO_TOP,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Sacristy", reception: "East Portal", meeting: "Matroneum Gallery" })],
      spare: cycle([["chapel", "Scarsella Apse"], ["chapel", "John XXIII Bay"], ["chapel", "Baptismal Font"],
        ["storage", "North Portal"], ["storage", "South Portal"]]),
      storeys: 1, eave: 11, axis, hall: { width: Math.min(9, width * .55), through: b.centre },
      finish: BATTISTERO_LOOK.finish, what: "The Romanesque octagonal Baptistery of San Giovanni",
      fixtures: (frame) => florenceChurchFixtures(frame, { look: BATTISTERO_LOOK, octagonal: true }),
    };
  },
};

const PALAZZO_VECCHIO_ROOMS: readonly (readonly (readonly [string, string])[])[] = [
  [["reception", "Cortile di Michelozzo"], ["spare-office", "Guardroom"], ["reception", "Ticket Hall"],
    ["storage", "Dogana Vault"], ["archive", "Civic Treasury"]],
  [["meeting", "Salone dei Cinquecento"], ["archive", "Studiolo di Francesco I"], ["meeting", "Quartiere di Leone X"],
    ["meeting", "Sala di Cosimo il Vecchio"], ["spare-office", "Chancery"]],
  [["meeting", "Sala dei Gigli"], ["meeting", "Sala delle Udienze"], ["archive", "Sala delle Carte Geografiche"],
    ["chapel", "Cappella dei Priori"], ["meeting", "Quartiere degli Elementi"]],
];

const PALAZZO_VECCHIO: MapLandmark = {
  draw: drawPalazzoVecchio,
  top: PALAZZO_VECCHIO_TOP,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [
        [room("reception", "Cortile di Michelozzo"), room("spare-office", "Guardroom")],
        renamed(own, { office: "Chancery", "spare-office": "Chancery", meeting: "Salone dei Cinquecento",
          reception: "Priori Anteroom", breakroom: "Stewards' Room" }),
        [room("meeting", "Sala dei Gigli"), room("archive", "Sala delle Carte Geografiche")],
      ],
      spare: (floor, slot) => cycle(PALAZZO_VECCHIO_ROOMS[Math.min(floor, 2)]!)(floor, slot),
      storeys: 3, eave: 12, axis, hall: { width: Math.min(8, width * .24), through: b.centre },
      finish: PALAZZO_VECCHIO_LOOK.finish, what: "Palazzo della Signoria and Torre di Arnolfo",
      fixtures: (frame) => palazzoVecchioFixtures(frame),
    };
  },
};

const UFFIZI_ROOMS: readonly (readonly (readonly [string, string])[])[] = [
  [["reception", "Loggiato Colonnade"], ["reception", "West Ticket Hall"], ["shop-floor", "Bookshop"],
    ["meeting", "San Pier Scheraggio"]],
  [["meeting", "Caravaggio Rooms"], ["archive", "Prints and Drawings Cabinet"], ["passage", "Vasari Grand Staircase"],
    ["meeting", "Foreign Schools Gallery"]],
  [["meeting", "East Corridor"], ["meeting", "Tribuna"], ["meeting", "Botticelli Rooms"],
    ["meeting", "Leonardo and Michelangelo Rooms"], ["meeting", "South Arno Corridor"], ["cafe", "Loggia Terrace Cafe"]],
];

const UFFIZI: MapLandmark = {
  draw: drawUffizi,
  top: UFFIZI_TOP,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [
        [room("reception", "West Ticket Hall"), room("shop-floor", "Bookshop")],
        [room("archive", "Prints and Drawings Cabinet"), room("meeting", "Caravaggio Rooms")],
        renamed(own, { office: "Curators' Office", meeting: "Botticelli Rooms", reception: "East Corridor",
          breakroom: "Loggia Terrace Cafe" }),
      ],
      spare: (floor, slot) => cycle(UFFIZI_ROOMS[Math.min(floor, 2)]!)(floor, slot),
      storeys: 3, eave: 9.5, axis, hall: { width: Math.min(14, width * .36), through: b.centre },
      finish: UFFIZI_LOOK.finish, what: "Galleria degli Uffizi, Vasari's Mannerist gallery complex",
      fixtures: (frame) => uffiziFixtures(frame),
    };
  },
};

const PONTE_VECCHIO: MapLandmark = {
  draw: drawPonteVecchio,
  top: PONTE_VECCHIO_TOP,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Goldsmith Bottega", "spare-office": "Goldsmith Bottega",
        "shop-floor": "Goldsmith Bottega", meeting: "Cellini Terrace", reception: "Vasari Corridor" })],
      spare: cycle([["shop-floor", "Goldsmith Bottega"], ["workshop", "Jeweller Workshop"],
        ["passage", "Cellini Terrace"], ["meeting", "Vasari Corridor Gallery"]]),
      storeys: 1, eave: 5.5, axis, hall: { width: Math.min(4.2, width * .32), through: b.centre },
      finish: PONTE_VECCHIO_LOOK.finish, what: "The medieval stone bridge lined with goldsmith shops and the Vasari Corridor",
      fixtures: (frame) => ponteVecchioFixtures(frame),
    };
  },
};

const PITTI_ROOMS: readonly (readonly (readonly [string, string])[])[] = [
  [["reception", "Central Androne"], ["meeting", "Ammannati Courtyard"], ["archive", "Treasury of the Grand Dukes"],
    ["shop-floor", "Museum Bookshop"]],
  [["meeting", "Galleria Palatina"], ["meeting", "Sala di Venere"], ["meeting", "Sala di Apollo"],
    ["meeting", "Sala Bianca"], ["meeting", "Appartamenti Reali"]],
  [["meeting", "Gallery of Modern Art"], ["meeting", "Costume and Fashion Museum"], ["archive", "Meridiana Archive"]],
];

const PALAZZO_PITTI: MapLandmark = {
  draw: drawPalazzoPitti,
  top: PALAZZO_PITTI_TOP,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [
        [room("reception", "Central Androne"), room("archive", "Treasury of the Grand Dukes")],
        renamed(own, { office: "Palatine Curators", meeting: "Galleria Palatina", reception: "Sala Bianca" }),
        [room("meeting", "Gallery of Modern Art"), room("meeting", "Costume and Fashion Museum")],
      ],
      spare: (floor, slot) => cycle(PITTI_ROOMS[Math.min(floor, 2)]!)(floor, slot),
      storeys: 3, eave: 13, axis, hall: { width: Math.min(16, width * .32), through: b.centre },
      finish: PALAZZO_PITTI_LOOK.finish, what: "Palazzo Pitti, the Medici grand-ducal palace in Oltrarno",
      fixtures: (frame) => pittiFixtures(frame),
    };
  },
};

const SANTA_CROCE: MapLandmark = {
  draw: drawSantaCroce,
  top: SANTA_CROCE_TOP,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Opera di Santa Croce", meeting: "Pazzi Chapel", reception: "West Portal" })],
      spare: cycle([["chapel", "Bardi Chapel"], ["chapel", "Peruzzi Chapel"], ["storage", "Sacristy"],
        ["chapel", "Pazzi Chapel"], ["chapel", "Michelangelo Tomb Bay"], ["meeting", "First Cloister"]]),
      storeys: 1, eave: 11, axis, hall: { width: Math.min(16, width * .52), through: b.centre },
      finish: SANTA_CROCE_LOOK.finish, what: "Basilica di Santa Croce, the Franciscan pantheon of Florence",
      fixtures: (frame) => florenceChurchFixtures(frame, { look: SANTA_CROCE_LOOK, pillars: 4.0, bay: 3.2, tombs: true }),
    };
  },
};

const SANTA_MARIA_NOVELLA: MapLandmark = {
  draw: drawSantaMariaNovella,
  top: SMN_BASILICA_TOP,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Dominican Chapter", meeting: "Spanish Chapel", reception: "Alberti Portal" })],
      spare: cycle([["chapel", "Tornabuoni Choir"], ["chapel", "Strozzi Chapel"], ["chapel", "Gondi Chapel"],
        ["storage", "Sacristy"], ["meeting", "Chiostro Verde"], ["chapel", "Spanish Chapel"]]),
      storeys: 1, eave: 10, axis, hall: { width: Math.min(14, width * .5), through: b.centre },
      finish: SMN_BASILICA_LOOK.finish, what: "Basilica di Santa Maria Novella, Alberti's Renaissance facade and Dominican nave",
      fixtures: (frame) => florenceChurchFixtures(frame, { look: SMN_BASILICA_LOOK, pillars: 3.6, bay: 3.0 }),
    };
  },
};

const SMN_STATION: MapLandmark = {
  draw: drawSmnStation,
  top: SMN_STATION_TOP,
  skip(map) {
    const plats = map.cover.filter((c) => c.kind === "platform").map((c) => {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of c.rings[0] ?? []) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      return [x0, x1, z0, z1] as const;
    });
    return map.buildings.filter((m) => !m.hidden && !m.shed && !m.name && m.use === "works" && m.partOf === undefined && m.top < 3.5
      && plats.some(([x0, x1, z0, z1]) => m.box[0] < x1 && m.box[1] > x0 && m.box[2] < z1 && m.box[3] > z0)).map((m) => m.index);
  },
  plan(map: CityMap, b: MapBuilding, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[
        room("ticket-hall", "Salone Biglietteria", 3),
        room("passage", "Galleria di Testa", 3),
        room("waiting", "Platform Concourse", 2),
        room("cafe", "Caffe Reale"),
        ...renamed(own, { office: "Station Dispatch", "spare-office": "Station Dispatch", reception: "Information Desk" }),
      ]],
      spare: cycle([["shop-floor", "Alamanni Arcade"], ["shop-floor", "Valfonda Arcade"],
        ["waiting", "Waiting Hall"], ["passage", "Terminal Concourse"]]),
      storeys: 1, eave: 6, axis, hall: { width: Math.min(10, width * .2), through: b.centre },
      finish: SMN_STATION_LOOK.finish, what: "Stazione di Firenze Santa Maria Novella, 1934 Rationalist terminus",
      fixtures: (frame) => smnStationFixtures(map, b, frame),
    };
  },
};

/** Florence's ten bespoke landmark builders, by the name city.json gives them (florence/<name>). */
export const florenceLandmarks: Readonly<Record<string, MapLandmark>> = {
  "florence/duomo": DUOMO,
  "florence/campanile": CAMPANILE,
  "florence/battistero": BATTISTERO,
  "florence/palazzo-vecchio": PALAZZO_VECCHIO,
  "florence/uffizi": UFFIZI,
  "florence/ponte-vecchio": PONTE_VECCHIO,
  "florence/palazzo-pitti": PALAZZO_PITTI,
  "florence/santa-croce": SANTA_CROCE,
  "florence/santa-maria-novella": SANTA_MARIA_NOVELLA,
  "florence/smn-station": SMN_STATION,
  "florence/palazzo-strozzi": PALAZZO_STROZZI,
};
