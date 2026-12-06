// Tokyo's bespoke landmark builders (city-landmark-builders.ts registers them under tokyo/<name>).
// Each draws its real exterior from Wikimedia Commons reference photographs and lays out its own interior program
// when opened for a visit.
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { EDO_CASTLE_LOOK, FORUM_LOOK, KABUKIZA_LOOK, MEIJI_LOOK, TOKYO_STATION_LOOK, WAKO_LOOK } from "./skin-tokyo-landmarks.ts";
import type { StreetRoom } from "./street-scene.ts";
import { drawEdoGate, drawEdoYagura, edoCastleFixtures } from "./tokyo-landmark-castle.ts";
import {
  drawGinzaWako, drawInternationalForum, drawKabukiza, drawMeijiSeimeiKan,
  forumFixtures, kabukizaFixtures, meijiFixtures, wakoFixtures,
} from "./tokyo-landmark-civic.ts";
import { drawTokyoStation, tokyoStationFixtures } from "./tokyo-landmark-station.ts";

const m2u = (metres: number): number => metres / CITY_UNIT;
const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom => room(...names[slot % names.length]!);

const TOKYO_STATION: MapLandmark = {
  noRoofName: true,
  draw: drawTokyoStation,
  plan(_map, b, own) {
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own.flat(), [room("meeting", "Tokyo Station Hotel Lobby"), room("office", "Tokyo Station Gallery")]],
      spare: cycle([["office", "JR Ticket Office"], ["meeting", "Marunouchi Lounge"], ["storage", "Luggage Cloak"], ["office", "Station Master"]]),
      storeys: 2, eave: m2u(17.5), axis: u, hall: { width: Math.min((hi[1] - lo[1]) * 0.72, 22), through: b.centre },
      finish: TOKYO_STATION_LOOK.finish, what: "Tatsuno Kingo's 1914 red-brick Marunouchi station hall",
      fixtures: tokyoStationFixtures,
    };
  },
};

const castleLandmark = (label: string, what: string, kind: "yagura2" | "yagura3" | "gate"): MapLandmark => ({
  noRoofName: true,
  draw: (m, map, b) => kind === "gate" ? drawEdoGate(m, map, b) : drawEdoYagura(m, map, b, kind === "yagura3" ? 3 : 2),
  plan(_map, b, own) {
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own.flat(), [room("storage", kind === "gate" ? "Guard Gallery" : "Watch Chamber")]],
      spare: cycle([["storage", "Armoury Rack"], ["office", "Warden Post"], ["storage", "Timber Loft"]]),
      storeys: 2, eave: m2u(kind === "yagura3" ? 15 : 10), axis: u, hall: { width: Math.max(1.5, (hi[1] - lo[1]) * 0.55), through: b.centre },
      finish: EDO_CASTLE_LOOK.finish, what,
      fixtures: (frame) => edoCastleFixtures(frame, label, kind === "gate"),
    };
  },
});

const MEIJI_SEIMEI_KAN: MapLandmark = {
  noRoofName: true,
  draw: drawMeijiSeimeiKan,
  plan(_map, b, own) {
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own.flat(), [room("meeting", "Executive Conference Room"), room("office", "President's Office")]],
      spare: cycle([["office", "Actuarial Office"], ["meeting", "Reception Lounge"], ["archive", "Policy Archive"], ["office", "Dining Hall"]]),
      storeys: 2, eave: m2u(31), axis: u, hall: { width: Math.min((hi[1] - lo[1]) * 0.5, 6), through: b.centre },
      finish: MEIJI_LOOK.finish, what: "Okada Shinichiro's 1934 classical limestone hall facing the Imperial Palace moat",
      fixtures: meijiFixtures,
    };
  },
};

const INTERNATIONAL_FORUM: MapLandmark = {
  noRoofName: true,
  draw: drawInternationalForum,
  plan(_map, b, own) {
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own.flat(), [room("meeting", "Conference Gallery"), room("office", "Exhibition Deck")]],
      spare: cycle([["meeting", "Symposium Room"], ["office", "Press Desk"], ["meeting", "Atrium Lounge"]]),
      storeys: 2, eave: m2u(56), axis: u, hall: { width: Math.min((hi[1] - lo[1]) * 0.62, 8), through: b.centre },
      finish: FORUM_LOOK.finish, what: "Rafael Vinoly's 1996 boat-shaped steel-and-glass convention atrium",
      fixtures: forumFixtures,
    };
  },
};

const GINZA_WAKO: MapLandmark = {
  noRoofName: true,
  draw: drawGinzaWako,
  plan(_map, b, own) {
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own.flat(), [room("meeting", "Wako Hall Gallery"), room("office", "Clockmaker Studio")]],
      spare: cycle([["office", "Horology Salon"], ["office", "Jewellery Atelier"], ["storage", "Watch Vault"]]),
      storeys: 2, eave: m2u(30.3), axis: u, hall: { width: Math.min((hi[1] - lo[1]) * 0.55, 5), through: b.centre },
      finish: WAKO_LOOK.finish, what: "Watanabe Jin's 1932 Neo-Renaissance granite corner hall and Seiko clock tower",
      fixtures: wakoFixtures,
    };
  },
};

const KABUKIZA: MapLandmark = {
  noRoofName: true,
  draw: drawKabukiza,
  plan(_map, b, own) {
    const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own.flat(), [room("meeting", "Upper Dress Circle"), room("office", "Kabuki Gallery")]],
      spare: cycle([["office", "Dressing Room"], ["storage", "Costume Store"], ["meeting", "Tea Foyer"]]),
      storeys: 2, eave: m2u(15.5), axis: u, hall: { width: Math.min((hi[1] - lo[1]) * 0.72, 10), through: b.centre },
      finish: KABUKIZA_LOOK.finish, what: "Tokyo's Momoyama-revival kabuki playhouse with revolving mawari-butai stage",
      fixtures: kabukizaFixtures,
    };
  },
};

/** Tokyo's bespoke landmark builders, by the name cities/tokyo/city.json gives them (tokyo/<name>). */
export const tokyoLandmarks: Readonly<Record<string, MapLandmark>> = {
  "tokyo/tokyo-station": TOKYO_STATION,
  "tokyo/fushimi-yagura": castleLandmark("Fushimi Yagura", "1628 two-storey Edo Castle keep overlooking Nijubashi", "yagura2"),
  "tokyo/fujimi-yagura": castleLandmark("Fujimi Yagura", "1659 three-tiered Edo Castle corner watchtower", "yagura3"),
  "tokyo/otemon": castleLandmark("Otemon", "Main masugata barbican gate of Edo Castle's East Gardens", "gate"),
  "tokyo/sakuradamon": castleLandmark("Sakuradamon", "1663 monumental outer gatehouse on Sakuradabori moat", "gate"),
  "tokyo/meiji-seimei-kan": MEIJI_SEIMEI_KAN,
  "tokyo/tokyo-international-forum": INTERNATIONAL_FORUM,
  "tokyo/ginza-wako": GINZA_WAKO,
  "tokyo/kabukiza": KABUKIZA,
};
