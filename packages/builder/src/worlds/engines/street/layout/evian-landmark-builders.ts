// Evian-les-Bains bespoke landmark builders registered under evian/<name>.
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { room } from "./city-map-rooms.ts";
import { drawHotelRoyal, EVIAN_ROYAL_LOOK } from "./evian-landmark-hotel-royal.ts";
import { casinoGalaFixtures, hotelRoyalFixtures, pressCentreFixtures } from "./evian-landmark-interiors.ts";
import { drawCasinoEvian, drawHotelErmitage, drawPalaisLumiere } from "./evian-landmark-lakefront.ts";
import type { StreetRoom } from "./street-scene.ts";

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const HOTEL_ROYAL_ROOMS: readonly (readonly (readonly [string, string])[])[] = [
  [
    ["meeting", "Plenary Secretariat"],
    ["reception", "Diplomatic Protocol Desk"],
    ["meeting", "Delegation Anteroom"],
    ["spare-office", "Summit Security Control"],
    ["meeting", "Host Presidency Office"],
  ],
  [
    ["meeting", "Bilateral Room 1 · Salon Léman"],
    ["meeting", "Bilateral Room 2 · Salon Mont-Blanc"],
    ["meeting", "Bilateral Room 3 · Salon Chablais"],
    ["meeting", "Bilateral Room 4 · Salon Savoie"],
    ["meeting", "Sherpa Briefing Suite"],
    ["breakroom", "Leaders' Lounge"],
  ],
  [
    ["spare-office", "Delegation Suite"],
    ["meeting", "Communications Room"],
    ["spare-office", "Protocol Office"],
  ],
];

const HOTEL_ROYAL: MapLandmark = {
  draw: drawHotelRoyal,
  noRoofName: true,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own[0] ? [...own[0]] : [room("meeting", "Plenary Hall")], own[1] ? [...own[1]] : [], own[2] ? [...own[2]] : []],
      spare: (floor, slot) => cycle(HOTEL_ROYAL_ROOMS[Math.min(floor, 2)]!)(floor, slot),
      storeys: 3,
      eave: 8.8,
      axis: u,
      hall: { width: 8.4, through: b.centre },
      finish: EVIAN_ROYAL_LOOK.interior,
      what: "Belle Epoque palace hotel perched above Lake Geneva, main venue of the 2026 G7 Summit",
      fixtures: hotelRoyalFixtures,
    };
  },
};

const PALAIS_LUMIERE: MapLandmark = {
  draw: drawPalaisLumiere,
  noRoofName: true,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own[0] ? [...own[0]] : [room("office", "Summit Newsroom")], own[1] ? [...own[1]] : []],
      spare: cycle([
        ["office", "Wire Desk"],
        ["meeting", "Press Briefing Studio"],
        ["reception", "Press Accreditation"],
        ["office", "Broadcast Booth"],
        ["archive", "Dispatch Archive"],
        ["meeting", "Delegation Spokesperson Room"],
      ]),
      storeys: 2,
      eave: 5.8,
      axis: u,
      hall: { width: 6.4, through: b.centre },
      finish: EVIAN_ROYAL_LOOK.interior,
      what: "Historic 1902 Belle Epoque thermal palace on Quai Besson, hosting the G7 International Press Centre",
      fixtures: pressCentreFixtures,
    };
  },
};

const CASINO_EVIAN: MapLandmark = {
  draw: drawCasinoEvian,
  noRoofName: true,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own[0] ? [...own[0]] : [room("meeting", "Gala Dining Room")]],
      spare: cycle([
        ["meeting", "Lakefront Salon"],
        ["breakroom", "Reception Foyer"],
        ["meeting", "Cultural Pavilion"],
      ]),
      storeys: 1,
      eave: 5.4,
      axis: u,
      hall: { width: 6.0, through: b.centre },
      finish: EVIAN_ROYAL_LOOK.interior,
      what: "1912 Belle Epoque casino on the Lake Geneva promenade",
      fixtures: casinoGalaFixtures,
    };
  },
};

const HOTEL_ERMITAGE: MapLandmark = {
  draw: drawHotelErmitage,
  noRoofName: true,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own[0] ? [...own[0]] : [room("meeting", "Sherpa Coordination Room")], own[1] ? [...own[1]] : []],
      spare: cycle([
        ["meeting", "Delegation Briefing Room"],
        ["spare-office", "Sherpa Suite"],
        ["breakroom", "Savoyard Terrace Lounge"],
        ["spare-office", "Delegation Secretariat"],
      ]),
      storeys: 2,
      eave: 5.6,
      axis: u,
      hall: { width: 4.8, through: b.centre },
      finish: EVIAN_ROYAL_LOOK.interior,
      what: "Hillside Evian Resort hotel hosting G7 delegation staff and sherpa teams",
      fixtures: () => [{ faces: [], labels: [{ name: "Ermitage · Delegation Quarters", at: [0, 0.7, 0] }] }],
    };
  },
};

export const evianLandmarks: Readonly<Record<string, MapLandmark>> = {
  "evian/hotel-royal": HOTEL_ROYAL,
  "evian/palais-lumiere": PALAIS_LUMIERE,
  "evian/casino-evian": CASINO_EVIAN,
  "evian/hotel-ermitage": HOTEL_ERMITAGE,
};
