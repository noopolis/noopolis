// Every bespoke Pompeii AD 79 landmark builder, pairing real-dimension exteriors with interior room programs.
import { orientedBox } from "../../../shared/layout/index.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { boxOf, type MapBuilding } from "./city-map-data.ts";
import { romanStaffRooms, room } from "./city-map-rooms.ts";
import {
  APOLLO_TOP, BASILICA_TOP, CURIA_TOP, EUMACHIA_TOP, JUPITER_TOP, MACELLUM_TOP,
  drawBasilica, drawEumachia, drawMacellum, drawTempleOfApollo, drawTempleOfJupiter,
} from "./pompeii-landmark-forum.ts";
import {
  AMPHITHEATRE_TOP, BATHS_TOP, ODEON_TOP, PALAESTRA_TOP, QUADRIPORTICUS_TOP, THEATRE_TOP,
  drawAmphitheatre, drawLargeTheatre, drawOdeon, drawPalaestraGrande, drawQuadriporticus, drawThermae,
} from "./pompeii-landmark-venues.ts";
import {
  ISIS_TOP, ISIS_YAW, drawTempleOfIsis, isisBounds, isisCutawayFixtures, isisEntry, isisOuterRing, isisPoint, pompeiiIsisFinish,
} from "./pompeii-landmark-isis.ts";
import {
  CASTELLUM_TOP, FAUN_TOP, GATE_TOP, WORKSHOP_TOP,
  drawBakery, drawCastellumAquae, drawCityGate, drawFullonica, drawHouseOfTheFaun, drawThermopolium,
} from "./pompeii-landmark-urban.ts";
import {
  arenaFixtures, bakeryFixtures, basilicaFixtures, castellumFixtures, fullonicaFixtures,
  houseOfTheFaunFixtures, templeFixtures, thermaeFixtures, thermopoliumFixtures,
} from "./pompeii-landmark-interiors.ts";
import { pompeiiInteriorFinishes } from "./skin-pompeii-interiors.ts";
import { pompeiiBathsFinish, pompeiiCivicFinish, pompeiiWorkshopFinish } from "./skin-pompeii-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

import { drawForumBaths, forumBathFixtures } from "./pompeii-landmark-baths.ts";
import { fortuna, forumCourt, holitorium, municipalHall } from "./pompeii-landmark-courts.ts";
import { pompeiiDistrictLandmarks } from "./pompeii-landmark-district.ts";
import { drawMarina } from "./pompeii-landmark-square.ts";
import { forumPoint } from "./pompeii-forum-frame.ts";

const plazaBounds: NonNullable<MapLandmark["bounds"]> = (_map, b) =>
  boxOf([...b.rings[0]!, forumPoint(-28, -81), forumPoint(21, -81), forumPoint(21, 79), forumPoint(-28, 79)]);

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

function axisOf(b: MapBuilding): { axis: Point2; width: number } {
  const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
  return { axis: u, width: Math.max(2, hi[1] - lo[1]) };
}

const TEMPLE_OF_JUPITER: MapLandmark = {
  draw: drawTempleOfJupiter, bounds: plazaBounds, top: JUPITER_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("chapel", "Cella of the Capitoline Triad"), ...romanStaffRooms(own, "Priests' Chamber")]],
      spare: cycle([["chapel", "Pronaos"], ["storage", "Aerarium Vault"], ["chapel", "Juno Niche"], ["chapel", "Minerva Niche"]]),
      storeys: 1, eave: 5.5, axis, hall: { width: Math.min(8, width * 0.55), through: b.centre },
      finish: pompeiiCivicFinish, what: "Temple of Jupiter (Capitolium) presiding over the northern Forum",
      fixtures: (frame) => templeFixtures(frame, "Jupiter"),
    };
  },
};

const BASILICA: MapLandmark = {
  draw: drawBasilica, top: BASILICA_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("council", "Tribunal"), room("meeting", "Central Hall"), ...romanStaffRooms(own, "Tabularium")]],
      spare: cycle([["meeting", "North Aisle"], ["meeting", "South Aisle"], ["archive", "Legal Records"], ["reception", "Chalcidicum"]]),
      storeys: 1, eave: 5.2, axis, hall: { width: Math.min(10, width * 0.52), through: b.centre },
      finish: pompeiiCivicFinish, what: "Basilica of Pompeii: civic law court and commercial exchange",
      fixtures: basilicaFixtures,
    };
  },
};

const TEMPLE_OF_APOLLO: MapLandmark = {
  draw: drawTempleOfApollo, top: APOLLO_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("chapel", "Cella of Apollo"), ...romanStaffRooms(own, "Priests' Chamber")]],
      spare: cycle([["chapel", "East Portico"], ["chapel", "West Portico"], ["storage", "Priests' Sacristy"]]),
      storeys: 1, eave: 4.5, axis, hall: { width: Math.min(8, width * 0.45), through: b.centre },
      finish: pompeiiCivicFinish, what: "Sanctuary and peripteral Temple of Apollo beside the Forum",
      fixtures: (frame) => templeFixtures(frame, "Apollo"),
    };
  },
};

const EUMACHIA: MapLandmark = {
  draw: drawEumachia, top: EUMACHIA_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("meeting", "Fullers' Court"), room("reception", "Chalcidicum"), ...romanStaffRooms(own, "Guild Chamber")]],
      spare: cycle([["storage", "Cryptoporticus"], ["meeting", "Apse of Concordia"], ["shop-floor", "Wool Exchange"]]),
      storeys: 1, eave: 4.2, axis, hall: { width: Math.min(10, width * 0.45), through: b.centre },
      finish: pompeiiCivicFinish, what: "Building of Eumachia: monumental hall of the fullers' guild",
      fixtures: basilicaFixtures,
    };
  },
};

const MACELLUM: MapLandmark = {
  draw: drawMacellum, top: MACELLUM_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("shop-floor", "Tholos Fish Market"), room("shop-floor", "Forum Tabernae"), ...romanStaffRooms(own, "Market Chamber")]],
      spare: cycle([["shop-floor", "Meat & Produce Stall"], ["chapel", "Imperial Cult Shrine"], ["storage", "Provisions Store"]]),
      storeys: 1, eave: 3.8, axis, hall: { width: Math.min(9, width * 0.48), through: b.centre },
      finish: pompeiiCivicFinish, what: "Macellum: Pompeii's principal food market with central tholos",
      fixtures: (frame) => arenaFixtures(frame, "Tholos Market Court"),
    };
  },
};

const CURIA: MapLandmark = {
  draw: municipalHall, bounds: plazaBounds, top: CURIA_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("council", "Ordo Decurionum Hall"), room("archive", "Tabularium"), ...romanStaffRooms(own, "Curia Chamber")]],
      spare: cycle([["archive", "Duoviri Chamber"], ["archive", "Aediles' Tabularium"], ["archive", "Public Rolls"]]),
      storeys: 1, eave: 4.2, axis, hall: { width: Math.min(7, width * 0.52), through: b.centre },
      finish: pompeiiCivicFinish, what: "Curia of Pompeii: council chamber of the decuriones",
      fixtures: basilicaFixtures,
    };
  },
};

const THERMAE: MapLandmark = {
  draw: drawThermae, top: BATHS_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("living", "Palaestra"), room("bath", "Frigidarium"), room("bath", "Tepidarium"), room("bath", "Caldarium"), ...romanStaffRooms(own, "Bath Attendants")]],
      spare: cycle([["reception", "Apodyterium"], ["bath", "Women's Bath"], ["storage", "Praefurnium Furnace"]]),
      storeys: 1, eave: 4.0, axis, hall: { width: Math.min(9, width * 0.4), through: b.centre },
      finish: pompeiiBathsFinish, what: "Public Roman Thermae with palaestra, frigidarium, tepidarium and caldarium",
      fixtures: thermaeFixtures,
    };
  },
};

const AMPHITHEATRE: MapLandmark = {
  draw: drawAmphitheatre, top: AMPHITHEATRE_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("meeting", "Arena Floor"), room("reception", "Spectator Cavea"), ...romanStaffRooms(own, "Munera Chamber")]],
      spare: cycle([["passage", "North Vomitorium"], ["passage", "South Vomitorium"], ["storage", "Gladiator Spoil Room"]]),
      storeys: 1, eave: 5.8, axis, hall: { width: Math.min(18, width * 0.55), through: b.centre },
      finish: pompeiiCivicFinish, what: "Amphitheatre of Pompeii: 20,000-seat stone arena for munera games",
      fixtures: (frame) => arenaFixtures(frame, "Amphitheatre Arena"),
    };
  },
};

const PALAESTRA: MapLandmark = {
  draw: drawPalaestraGrande, top: PALAESTRA_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("living", "Exercise Yard"), room("bath", "Central Natatio"), ...romanStaffRooms(own, "Palaestra Chamber")]],
      spare: cycle([["passage", "North Portico"], ["passage", "West Portico"], ["storage", "Athletic Gear Room"]]),
      storeys: 1, eave: 3.0, axis, hall: { width: Math.min(16, width * 0.5), through: b.centre },
      finish: pompeiiCivicFinish, what: "Palaestra Grande: colonnaded athletic ground with swimming pool",
      fixtures: (frame) => arenaFixtures(frame, "Palaestra Exercise Yard"),
    };
  },
};

const LARGE_THEATRE: MapLandmark = {
  draw: drawLargeTheatre, top: THEATRE_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("meeting", "Orchestra & Stage"), room("reception", "Cavea Seating"), ...romanStaffRooms(own, "Theatre Chamber")]],
      spare: cycle([["storage", "Scaenae Frons Backstage"], ["passage", "Parodos Entry"]]),
      storeys: 1, eave: 4.8, axis, hall: { width: Math.min(14, width * 0.5), through: b.centre },
      finish: pompeiiCivicFinish, what: "Large Theatre of Pompeii: semicircular stone cavea and scaenae frons",
      fixtures: (frame) => arenaFixtures(frame, "Theatre Orchestra"),
    };
  },
};

const ODEON: MapLandmark = {
  draw: drawOdeon, top: ODEON_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("meeting", "Covered Auditorium"), ...romanStaffRooms(own, "Odeon Chamber")]],
      spare: cycle([["reception", "Marble Stage"], ["passage", "Acoustic Gallery"]]),
      storeys: 1, eave: 4.2, axis, hall: { width: Math.min(10, width * 0.5), through: b.centre },
      finish: pompeiiCivicFinish, what: "Odeon (Theatrum Tectum): roofed acoustic theatre for music and poetry",
      fixtures: (frame) => arenaFixtures(frame, "Odeon Stage"),
    };
  },
};

const QUADRIPORTICUS: MapLandmark = {
  draw: drawQuadriporticus, top: QUADRIPORTICUS_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("living", "Training Courtyard"), room("workshop", "Armory & Practice"), ...romanStaffRooms(own, "Barracks Chamber")]],
      spare: cycle([["bedroom", "Gladiator Cell"], ["kitchen", "Barracks Mess"], ["storage", "Weapons Rack"]]),
      storeys: 1, eave: 3.0, axis, hall: { width: Math.min(14, width * 0.52), through: b.centre },
      finish: pompeiiWorkshopFinish, what: "Quadriporticus of the Theatres (Ludus Gladiatorius barracks)",
      fixtures: (frame) => arenaFixtures(frame, "Gladiators' Training Yard"),
    };
  },
};

const TEMPLE_OF_ISIS: MapLandmark = {
  draw: drawTempleOfIsis, rings: () => [isisOuterRing()], bounds: () => isisBounds(), entry: () => isisEntry(), top: ISIS_TOP, noRoofName: true,
  plan(_map, _b, own) {
    const staff = romanStaffRooms(own, "Priests' Chamber").map((r) => ({ ...r, type: "custom", name: "" }));
    return {
      floors: [staff], spare: cycle([["custom", ""]]), storeys: 1, fill: false, openFloors: [0], noStubs: true, eave: 1.55,
      axis: [Math.cos(ISIS_YAW), Math.sin(ISIS_YAW)], hall: { width: 5.5, through: isisPoint(0, 0) },
      finish: pompeiiIsisFinish, what: "Temple of Isis (VIII.7.28): walled cult sanctuary rebuilt after the AD 62 earthquake",
      fixtures: isisCutawayFixtures,
    };
  },
};

const HOUSE_OF_THE_FAUN: MapLandmark = {
  draw: drawHouseOfTheFaun, top: FAUN_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    const romanNumerals = ["I", "II", "III", "IV", "V", "VI"];
    // Keep household members seated in their bedrooms, renamed as Roman cubicula; drop generic modern Living/Kitchen/Bathroom.
    const cubicula: StreetRoom[] = own.flat()
      .filter((r) => r.type === "bedroom" && r.people.length > 0)
      .map((r, i) => ({ ...r, name: "Cubiculum " + (romanNumerals[i] ?? String(i + 1)) }));
    return {
      floors: [[
        room("shop-floor", "Taberna Occidentalis"),
        room("shop-floor", "Taberna Orientalis"),
        room("living", "Tablinum"),
        room("living", "Triclinium Hibernum"),
        room("living", "Triclinium Aestivum"),
        room("kitchen", "Culina"),
        room("bath", "Balneum"),
        room("living", "Oecus"),
        room("storage", "Ala Occidentalis"),
        room("storage", "Ala Orientalis"),
        ...cubicula,
      ]],
      spare: cycle([
        ["bedroom", "Cubiculum Hospitum"],
        ["storage", "Cella Ostiarii"],
        ["storage", "Apotheca"],
        ["bedroom", "Cubiculum Servorum"],
        ["chapel", "Lararium"],
        ["living", "Triclinium Autumnale"],
        ["living", "Exedra Minor"],
        ["storage", "Cella Vinaria"],
      ]),
      storeys: 1, eave: 3.0, axis, hall: { width: Math.min(9.2, width * 0.44), through: b.centre },
      finish: pompeiiInteriorFinishes["peristyle-domus"]!,
      what: "House of the Faun (VI.12.2): 2,930 m2 aristocratic double-atrium domus with bronze Faun and Alexander Mosaic",
      fixtures: houseOfTheFaunFixtures,
    };
  },
};

const CASTELLUM_AQUAE: MapLandmark = {
  draw: drawCastellumAquae, top: CASTELLUM_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("workshop", "Aqueduct Sluice Chamber"), ...romanStaffRooms(own, "Aquarius Chamber")]],
      spare: cycle([["storage", "Lead Pipe Valve Room"], ["storage", "Settling Basin"]]),
      storeys: 1, eave: 3.6, axis, hall: { width: Math.min(4, width * 0.55), through: b.centre },
      finish: pompeiiWorkshopFinish, what: "Castellum Aquae: Aqua Augusta water distributor feeding Pompeii's fountains",
      fixtures: castellumFixtures,
    };
  },
};

const BAKERY_MODESTUS: MapLandmark = {
  draw: drawBakery, top: WORKSHOP_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("workshop", "Mill Court"), room("kitchen", "Bread Oven"), room("shop-floor", "Loaf Counter"), ...romanStaffRooms(own, "Pistrinum Chamber")]],
      spare: cycle([["storage", "Grain Store"], ["storage", "Mule Stall"], ["bedroom", "Baker's Quarters"]]),
      storeys: 1, eave: 2.9, axis, hall: { width: Math.min(6, width * 0.45), through: b.centre },
      finish: pompeiiWorkshopFinish, what: "Bakery of Modestus (VII.1.36): rotary lava mills and domed brick bread oven",
      fixtures: bakeryFixtures,
    };
  },
};

const FULLONICA_STEPHANUS: MapLandmark = {
  draw: drawFullonica, top: WORKSHOP_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("workshop", "Fulling & Rinsing Court"), room("shop-floor", "Cloth Press Front"), ...romanStaffRooms(own, "Fullonica Chamber")]],
      spare: cycle([["storage", "Fuller's Earth Store"], ["living", "Atrium Basin"], ["bedroom", "Upper Drying Loft"]]),
      storeys: 1, eave: 3.0, axis, hall: { width: Math.min(5, width * 0.45), through: b.centre },
      finish: pompeiiWorkshopFinish, what: "Fullonica of Stephanus (I.6.7): cloth laundering basins and drying pergula",
      fixtures: fullonicaFixtures,
    };
  },
};

const THERMOPOLIUM_PLACIDUS: MapLandmark = {
  draw: drawThermopolium, top: WORKSHOP_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("shop-floor", "Thermopolium Dolia Counter"), room("kitchen", "Back Hearth"), ...romanStaffRooms(own, "Taberna Chamber")]],
      spare: cycle([["living", "Rear Triclinium"], ["storage", "Wine Amphora Cellar"], ["bedroom", "Innkeeper's Room"]]),
      storeys: 1, eave: 2.9, axis, hall: { width: Math.min(5, width * 0.45), through: b.centre },
      finish: pompeiiInteriorFinishes["taberna-house"]!,
      what: "Thermopolium of Vetutius Placidus (I.8.8): hot-food counter with inset dolia on Via dell'Abbondanza",
      fixtures: thermopoliumFixtures,
    };
  },
};

const CITY_GATE: MapLandmark = {
  draw: (m, map, b) => b.name === "Porta Marina" ? drawMarina(m, map, b) : drawCityGate(m, map, b), top: GATE_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[room("passage", "Vaulted Gate Passage"), room("reception", "Toll & Watch Bastion"), ...romanStaffRooms(own, "Gate Watch")]],
      spare: cycle([["storage", "Guard Chamber"], ["passage", "Rampart Walk"]]),
      storeys: 1, eave: 3.6, axis, hall: { width: Math.min(4, width * 0.5), through: b.centre },
      finish: pompeiiWorkshopFinish, what: "Fortified Pompeian city gate with vaulted passage and watch bastions",
      fixtures: () => [],
    };
  },
};

function civic(draw: MapLandmark["draw"], name: string): MapLandmark {
  return {
    draw, top: 5.8, noRoofName: true, bounds: plazaBounds,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      return { floors: [[room("meeting", name), ...romanStaffRooms(own, "Civic Chamber")]], spare: cycle([["storage", "Store"]]),
        storeys: 1, eave: 3.2, axis, hall: { width: width * .4, through: b.centre },
        fill: false, openFloors: [0], finish: pompeiiCivicFinish, what: name, fixtures: () => [] };
    },
  };
}

export const pompeiiLandmarks: Readonly<Record<string, MapLandmark>> = {
  "pompeii/temple-of-jupiter": TEMPLE_OF_JUPITER,
  "pompeii/basilica": BASILICA,
  "pompeii/temple-of-apollo": TEMPLE_OF_APOLLO,
  "pompeii/eumachia": EUMACHIA,
  "pompeii/macellum": MACELLUM,
  "pompeii/curia": CURIA,
  "pompeii/stabian-baths": THERMAE,
  "pompeii/forum-baths": {
    ...THERMAE, draw: drawForumBaths,
    plan(map, b, own) {
      const staff = own.flat().map((r) => /^Office [0-9]+$/.test(r.name) ? { ...r, name: "Bath attendants" } : r);
      return { ...THERMAE.plan(map, b, own), openFloors: [0], floors: [staff], fill: false, fixtures: forumBathFixtures };
    },
  },
  "pompeii/holitorium": civic(holitorium, "Vegetable market"),
  "pompeii/lares": civic(forumCourt, "Sanctuary of the Public Lares"),
  "pompeii/genius-augusti": civic(forumCourt, "Temple of the Genius Augusti"),
  "pompeii/comitium": civic(forumCourt, "Assembly court"),
  "pompeii/fortuna": {
    ...civic(fortuna, "Temple of Fortuna Augusta"),
    bounds: (_map, b) => boxOf([...b.rings[0]!, forumPoint(2, -157), forumPoint(10, -157)]),
  },
  "pompeii/amphitheatre": AMPHITHEATRE,
  "pompeii/palaestra-grande": PALAESTRA,
  "pompeii/large-theatre": LARGE_THEATRE,
  "pompeii/odeon": ODEON,
  "pompeii/quadriporticus": QUADRIPORTICUS,
  "pompeii/temple-of-isis": TEMPLE_OF_ISIS,
  "pompeii/house-of-the-faun": HOUSE_OF_THE_FAUN,
  "pompeii/castellum-aquae": CASTELLUM_AQUAE,
  "pompeii/bakery-modestus": BAKERY_MODESTUS,
  "pompeii/fullonica-stephanus": FULLONICA_STEPHANUS,
  "pompeii/thermopolium-placidus": THERMOPOLIUM_PLACIDUS,
  "pompeii/city-gate": CITY_GATE,
  ...pompeiiDistrictLandmarks,
};
