// Roman map-visit titles, room programs, spare rooms and period finishes for classical Roman cities (Pompeii, Rome).
// Leaves non-Roman cities (Amsterdam, Athens, Florence, Berlin, Paris, Tokyo, etc.) completely unchanged.
import { layoutRegistry } from "@noopolis/model";
import type { FloorFixtures, InteriorFinish, PlaceFrame } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import { findCityById } from "./city-registry.ts";
import {
  pompeiiOpenLotFixtures, pompeiiReconstructedWorkshopFixtures, pompeiiWallTowerFixtures,
} from "./pompeii-towers-lots-interiors.ts";
import { pompeiiWorkOpenFinish } from "./pompeii-work-leisure-kit.ts";
import { pompeiiInteriorFinishes } from "./skin-pompeii-interiors.ts";
import { pompeiiBathsFinish, pompeiiCivicFinish, pompeiiWorkshopFinish } from "./skin-pompeii-landmarks.ts";
import type { StreetRoom } from "./street-scene.ts";

export interface RomanVisitPlan {
  floors: StreetRoom[][];
  storeys?: number;
  rows?: 1 | 2;
  eave?: number;
  fill?: boolean;
  openFloors?: readonly number[];
  noStubs?: boolean;
  fixtures?: (frame: PlaceFrame) => FloorFixtures[];
  what: string;
  spare: (floor: number, slot: number) => StreetRoom;
  finish: InteriorFinish;
}

/** Whether a city map runs on the Roman layout family (Pompeii, Imperial Rome). */
export function isRomanCity(cityId: string): boolean {
  const layout = findCityById(cityId)?.definition.layout;
  return layoutRegistry.get(layout)?.family === "roman";
}

/** Period Roman title for an unnamed map building (no "Canal house", "Apartment block", "Office building" or "Church"). */
export function romanBuildingTitle(cityId: string, b: MapBuilding, area: number): string {
  switch (b.use) {
    case "house":
      if (cityId === "rome") return b.rings.length > 1 || (area >= 26 && b.top - b.base < 5.5) ? "Domus" : "Insula";
      return area < 26 ? "Taberna house" : "Domus";
    case "shop": return "Taberna";
    case "church": return "Sanctuary";
    case "civic": return "Civic hall";
    case "works": return area > 120 ? "Horreum" : "Officina";
    case "houseboat": return "River barge";
    case "station": return "City gate";
    default: return "Open lot";
  }
}

const domusSpare = (floor: number, slot: number): StreetRoom =>
  floor === 0
    ? (slot % 2 ? room("storage", "Cella penaria") : room("living", "Exedra"))
    : (slot % 2 ? room("living", "Cenaculum") : room("bedroom", "Cubiculum"));

const tabernaSpare = (floor: number, slot: number): StreetRoom =>
  floor === 0
    ? room("storage", slot % 2 ? "Apotheca" : "Cella penaria")
    : room("bedroom", "Pergula loft");

const officinaSpare = (_floor: number, slot: number): StreetRoom =>
  room("storage", slot % 2 ? "Apotheca" : "Cella penaria");

const civicSpare = (_floor: number, slot: number): StreetRoom =>
  slot % 2 ? room("archive", "Tabularium") : room("meeting", "Council chamber");

const sanctuarySpare = (_floor: number, slot: number): StreetRoom =>
  slot % 2 ? room("sacrarium", "Portico shrine") : room("storage", "Aerarium");

const hospitiumSpare = (floor: number, slot: number): StreetRoom =>
  floor === 0 && slot === 0 ? room("storage", "Wine cellar") : room("bedroom", "Guest cubiculum");

function romanNamedSubtype(b: MapBuilding, storeys: number): RomanVisitPlan | undefined {
  const n = (b.name ?? "").toLowerCase();
  if (!n) return undefined;
  if (/\bhospitium|diversorium|statio\s+(?:of\s+the\s+)?mulion/.test(n)) {
    return {
      floors: storeys > 1
        ? [[room("hospitium", "Guest Hall", 2), room("storage", "Wagon Yard")], [room("bedroom", "Guest Cubiculum")]]
        : [[room("hospitium", "Guest Hall", 2), room("bedroom", "Guest Cubiculum")]],
      storeys: Math.min(2, storeys),
      what: "A Roman hospitium",
      spare: hospitiumSpare,
      finish: pompeiiInteriorFinishes["taberna-house"]!,
    };
  }
  if (/\blupanar\b/.test(n)) {
    return {
      floors: storeys > 1
        ? [[room("lupanar", "Cellae & Corridor"), room("lupanar-cell", "Cella")], [room("lupanar-cell", "Upper Cella")]]
        : [[room("lupanar", "Cellae & Corridor"), room("lupanar-cell", "Cella")]],
      storeys: Math.min(2, storeys),
      what: "A Pompeian lupanar",
      spare: () => room("lupanar-cell", "Cella"),
      finish: pompeiiInteriorFinishes["taberna-house"]!,
    };
  }
  if (/bakery|pistrin|\bforno\b/.test(n)) {
    return {
      floors: [[room("pistrinum", "Mill & Oven Court", 3), room("kitchen", "Bread Oven"), room("taberna", "Bread Counter")]],
      storeys: 1,
      what: "A Roman bakery (pistrinum)",
      spare: officinaSpare,
      finish: pompeiiWorkshopFinish,
    };
  }
  if (/fullonic/.test(n)) {
    return {
      floors: [[room("fullonica", "Fulling & Rinsing Court", 3), room("storage", "Fuller's Store")]],
      storeys: 1,
      what: "A Roman fullonica",
      spare: officinaSpare,
      finish: pompeiiWorkshopFinish,
    };
  }
  if (/pressorio|olearia|oil\s*press|torcular/.test(n)) {
    return {
      floors: [[room("oil-press", "Pressing Room", 3), room("storage", "Oil Dolia Store")]],
      storeys: 1,
      what: "A Roman oil press (torcularium)",
      spare: officinaSpare,
      finish: pompeiiWorkshopFinish,
    };
  }
  if (/conceria|coriar|tanner|tinctor/.test(n)) {
    return {
      floors: [[room("officina", "Tanning & Dyeing Vats", 3), room("storage", "Hides & Amphorae")]],
      storeys: 1,
      what: "A Roman tannery and dye workshop",
      spare: officinaSpare,
      finish: pompeiiWorkshopFinish,
    };
  }
  if (/thermopol|caupon|popin|osteri|tavern/.test(n)) {
    return {
      floors: storeys > 1
        ? [[room("thermopolium", "Thermopolium Counter", 3), room("storage", "Wine Cellar")], [room("bedroom", "Pergula Loft")]]
        : [[room("thermopolium", "Thermopolium Counter", 3), room("storage", "Wine Cellar")]],
      storeys: Math.min(2, storeys),
      what: "A Roman thermopolium",
      spare: tabernaSpare,
      finish: pompeiiInteriorFinishes["taberna-house"]!,
    };
  }
  if (/gladiator|palaestra|\bludus\s*(?:magnus|gladiat)/.test(n)) {
    return {
      floors: [[room("palaestra", "Training Courtyard", 3), room("bedroom", "Barracks Cell")]],
      storeys: 1,
      what: "A Roman athletic and training court",
      spare: (_f, s) => s % 2 ? room("storage", "Weapons Rack") : room("bedroom", "Barracks Cell"),
      finish: pompeiiCivicFinish,
    };
  }
  if (/balne|therm/.test(n)) {
    return {
      floors: [[room("bath", "Frigidarium"), room("bath", "Tepidarium"), room("bath", "Caldarium")]],
      storeys: 1,
      what: "Roman baths",
      spare: (_f, s) => s % 2 ? room("bath-service", "Apodyterium") : room("storage", "Praefurnium"),
      finish: pompeiiBathsFinish,
    };
  }
  return undefined;
}

/** Room program, spare-room generator and period floor finish for any non-landmark Roman map visit. */
export function romanPlanOf(b: MapBuilding, storeys: number, area: number, map?: CityMap): RomanVisitPlan {
  const isPompeii = map?.city === "pompeii";
  if (b.use === "ruin") {
    const tower = /^torre\b|tower/i.test(b.name ?? "");
    if (isPompeii && map) {
      return tower
        ? {
          floors: [[], []], storeys: 2, fill: false, openFloors: [0, 1], noStubs: true,
          what: "A Pompeii city-wall defensive tower (multi-storey guard chamber and rampart floor)",
          spare: () => room("custom", ""),
          finish: pompeiiWorkOpenFinish,
          fixtures: pompeiiWallTowerFixtures(map, b),
        }
        : {
          floors: [[]], storeys: 1, fill: false, openFloors: [0], noStubs: true,
          what: "An open Pompeii lot or unexcavated urban enclosure",
          spare: () => room("custom", ""),
          finish: pompeiiWorkOpenFinish,
          fixtures: pompeiiOpenLotFixtures(map, b),
        };
    }
    return tower
      ? {
        floors: [[room("watch-tower", "Rampart Chamber")]],
        storeys: 1, fill: false, what: "A city-wall defensive tower",
        spare: () => room("watch-tower", "Watch Bay"),
        finish: pompeiiWorkshopFinish,
      }
      : {
        floors: [[room("open-lot", "Open Enclosure")]],
        storeys: 1, fill: false, what: "An open or unexcavated urban enclosure",
        spare: () => room("open-lot", "Open Enclosure"),
        finish: pompeiiWorkshopFinish,
      };
  }
  const named = b.use !== "house" && b.use !== "church" ? romanNamedSubtype(b, storeys) : undefined;
  if (named) return named;

  const each = (make: (floor: number) => StreetRoom[]): StreetRoom[][] =>
    Array.from({ length: Math.min(2, Math.max(1, storeys)) }, (_, floor) => make(floor));
  switch (b.use) {
    case "house": {
      const ground: StreetRoom[] = area < 12
        ? [room("living", "Atrium"), room("bedroom", "Cubiculum")]
        : [room("living", "Atrium"), room("living", "Triclinium"), room("kitchen", "Culina"), room("bedroom", "Cubiculum")];
      return {
        floors: storeys > 1 ? [ground, [room("bedroom", "Cubiculum"), room("bath", "Balneum")]] : [ground],
        storeys: Math.min(2, Math.max(1, storeys)),
        what: "A Roman domus",
        spare: domusSpare,
        finish: pompeiiInteriorFinishes["atrium-domus"]!,
      };
    }
    case "shop":
      return {
        floors: each((floor) => floor === 0
          ? [room("taberna", "Taberna", 3), room("storage", "Cella penaria")]
          : [room("bedroom", "Pergula loft"), room("storage", "Cella penaria")]),
        storeys: Math.min(2, Math.max(1, storeys)),
        what: "A Roman taberna with upper pergula",
        spare: tabernaSpare,
        finish: pompeiiInteriorFinishes["taberna-house"]!,
      };
    case "civic":
      return {
        floors: each((floor) => floor === 0
          ? [room("reception", "Vestibulum"), room("council", "Curia hall"), room("archive", "Tabularium")]
          : [room("archive", "Tabularium"), room("meeting", "Magistrates' hall")]),
        storeys: Math.min(2, Math.max(1, storeys)),
        what: "A Roman civic hall",
        spare: civicSpare,
        finish: pompeiiCivicFinish,
      };
    case "church":
      return {
        floors: [area < 20 ? [room("cella", "Cella")] : [room("cella", "Cella", 6), room("sacrarium", "Pronaos")]],
        storeys: 1, rows: 1, what: "A Roman sanctuary",
        spare: sanctuarySpare,
        finish: pompeiiCivicFinish,
      };
    case "works":
      if (isPompeii && map) {
        return {
          floors: [[]], storeys: 1, fill: false, openFloors: [0], noStubs: true,
          what: "A reconstructed Pompeii craft officina",
          spare: () => room("custom", ""),
          finish: pompeiiWorkOpenFinish,
          fixtures: pompeiiReconstructedWorkshopFixtures(map, b),
        };
      }
      return {
        floors: each((floor) => floor === 0
          ? [room("officina", "Officina", 3), room("storage", "Cella penaria")]
          : [room("storage", "Horreum"), room("storage", "Apotheca")]),
        storeys: Math.min(2, Math.max(1, storeys)),
        what: "A Roman officina and storeroom",
        spare: officinaSpare,
        finish: pompeiiWorkshopFinish,
      };
    default:
      return {
        floors: [[room("open-lot", "Open Enclosure")]],
        storeys: 1, fill: false, what: "An open urban enclosure",
        spare: () => room("open-lot", "Open Enclosure"),
        finish: pompeiiWorkshopFinish,
      };
  }
}
