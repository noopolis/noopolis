// AD 320 Transtiberim (Regio XIV) and Insula Tiberina bespoke landmark registry: wires all 26 Transtiberim
// landmark buildings (20 unique builders including the shared Aurelian Wall builder across 7 circuit segments)
// to their exterior geometry and authentic cutaway interiors.
import { orientedBox, type FloorFixtures, type InteriorFinish, type PlaceFrame } from "../../../shared/layout/index.ts";
import { drawAncientAqueduct, drawAncientCityGate, drawAncientCityWall } from "./ancient-fortification-kit.ts";
import { drawTanneryWorkshop, drawWatermillComplex, drawWineHorrea } from "./ancient-industry-kit.ts";
import { drawAncientInsula } from "./ancient-insula-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import {
  aesculapiusFixtures, balneaAmpelidisFixtures, excubitoriumFixtures, lucusFurrinaeFixtures,
  sanCrisogonoFixtures, transtiberimGateFixtures, transtiberimIndustryFixtures, transtiberimInsulaFixtures,
} from "./rome-transtiberim-interiors.ts";
import {
  AESCULAPIUS_TOP, BALNEA_TOP, CRISOGONO_TOP, drawBalneaAmpelidis, drawCasaFarnesina, drawDomusSanCrisogono,
  drawExcubitoriumVigilum, drawIslandTemple, drawLucusFurrinae, drawNaumachiaAugusti, drawTempleAesculapius,
  drawTiberIslandProw, EXCUBITORIUM_TOP, FARNESINA_TOP, FAUNUS_TOP, LUCUS_TOP, NAUMACHIA_TOP, PROW_TOP, VEIOVIS_TOP,
} from "./rome-transtiberim-monuments.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const m2u = (metres: number): number => metres / M;
const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

function axisOf(b: MapBuilding): { axis: Point2; width: number } {
  const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
  return { axis: u, width: Math.max(2, hi[1] - lo[1]) };
}

interface TranstiberimLandmarkSpec {
  draw: MapLandmark["draw"];
  top: number;
  what: string;
  rooms: readonly (readonly [string, string])[];
  storeys?: number;
  eave?: number;
  hallFrac?: number;
  openFloors?: readonly number[];
  noHallCheck?: boolean;
  ownRoomType?: string;
  finish?: InteriorFinish;
  fixtures?: (frame: PlaceFrame) => FloorFixtures[];
}

const GENERIC_OWN = /^(Office|Records room|Grain store|Textile workshop|Workshop|Studio|Market hall|Bank hall|Temple hall|Bath hall) [0-9]+$/;

function makeTranstiberimLandmark(spec: TranstiberimLandmarkSpec): MapLandmark {
  const storeys = spec.storeys ?? 1;
  return {
    draw: spec.draw,
    top: spec.top,
    noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      const staffLabel = spec.rooms[0]?.[1] ?? "Attendants";
      const renamedOwn = own.flat().map((r) => ({
        ...r,
        ...(spec.ownRoomType && { type: spec.ownRoomType }),
        name: GENERIC_OWN.test(r.name) ? staffLabel : r.name,
      }));
      const baseRooms = [...renamedOwn, ...spec.rooms.slice(renamedOwn.length ? 1 : 0).map(([t, n]) => room(t, n))];
      const floors: StreetRoom[][] = [baseRooms];
      for (let f = 1; f < storeys; f++) {
        floors.push([
          room("living", f === 1 ? "Triclinium" : `Cenaculum Flat ${f}`),
          room("bedroom", f === 1 ? "Master Cubiculum" : `Upper Cubiculum ${f}`),
          room("passage", `Floor ${f + 1} Corridor`),
        ]);
      }
      const baseFinish = spec.finish ?? ROME_BRICK_LOOK.finish;
      const finish = spec.noHallCheck ? { ...baseFinish, hall: undefined } : baseFinish;
      return {
        floors,
        spare: cycle(spec.rooms),
        storeys,
        fill: false,
        eave: spec.eave ?? 9,
        axis,
        hall: { width: Math.min(16, Math.max(2, width * (spec.hallFrac ?? 0.5))), through: b.centre },
        ...(spec.openFloors && { openFloors: spec.openFloors }),
        finish,
        what: spec.what,
        fixtures: spec.fixtures ?? (() => []),
      };
    },
  };
}

/** All AD 320 Transtiberim & Insula Tiberina bespoke landmark builders keyed by city.json id (rome/<id>). */
export const romeTranstiberimLandmarks: Readonly<Record<string, MapLandmark>> = {
  // --- Insula Tiberina (Tiber Island) ---
  "rome/tiber-island-prow": makeTranstiberimLandmark({
    draw: drawTiberIslandProw, top: PROW_TOP, eave: 5, finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Insula Tiberina travertine ship-prow embankment carved with the serpent staff of Aesculapius and red-granite obelisk mast",
    rooms: [["passage", "Ship-Prow Terrace"], ["chapel", "Obelisk Mast Plinth"]],
  }),
  "rome/temple-aesculapius": makeTranstiberimLandmark({
    draw: drawTempleAesculapius, top: AESCULAPIUS_TOP, eave: 10, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "chapel",
    finish: ROME_MARBLE_LOOK.finish,
    what: "Temple of Aesculapius on Insula Tiberina: white marble healing sanctuary with standing cult statue, sacred well and incubation porticoes",
    rooms: [["chapel", "Cella of Aesculapius"], ["meeting", "Abaton Incubation Portico"]],
    fixtures: aesculapiusFixtures,
  }),
  "rome/temple-faunus": makeTranstiberimLandmark({
    draw: (m, map, b) => drawIslandTemple(m, map, b, "faunus"), top: FAUNUS_TOP, eave: 9, finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Temple of Faunus (Aedes Fauni): Vitruvian prostyle hexastyle podium temple at the northwest tip of Tiber Island",
    rooms: [["chapel", "Cella of Faunus"], ["passage", "Ionic Pronaos"]],
  }),
  "rome/temple-veiovis": makeTranstiberimLandmark({
    draw: (m, map, b) => drawIslandTemple(m, map, b, "veiovis"), top: VEIOVIS_TOP, eave: 9, finish: ROME_MARBLE_LOOK.finish,
    what: "Temple of Veiovis / Jupiter Jurarius: tetrastyle marble oath sanctuary beside Vicus Censorius on Tiber Island",
    rooms: [["chapel", "Cella of Veiovis"], ["passage", "Oath Altar Porch"]],
  }),

  // --- Sanctuaries, Civic Posts, Baths & Monuments of Regio XIV ---
  "rome/excubitorium-vigilum": makeTranstiberimLandmark({
    draw: drawExcubitoriumVigilum, top: EXCUBITORIUM_TOP, eave: 9, hallFrac: 0.68, openFloors: [0], noHallCheck: true, ownRoomType: "works",
    what: "Excubitorium Cohortis VII Vigilum: excavated brick fire-watch guardhouse with B&W marine mosaic court, hexagonal fountain and lararium",
    rooms: [["works", "Cohort VII Watch Room"], ["chapel", "Vigiles Shrine"]],
    fixtures: excubitoriumFixtures,
  }),
  "rome/lucus-furrinae": makeTranstiberimLandmark({
    draw: drawLucusFurrinae, top: LUCUS_TOP, eave: 9, hallFrac: 0.72, openFloors: [0], noHallCheck: true, ownRoomType: "chapel",
    what: "Sanctuary of the Syrian Gods (Lucus Furrinae): walled Janiculum spring court, western Jupiter Heliopolitanus apse and eastern octagonal chapel",
    rooms: [["chapel", "Syrian Sanctuary Court"], ["chapel", "East Mystery Chapel"]],
    fixtures: lucusFurrinaeFixtures,
  }),
  "rome/domus-san-crisogono": makeTranstiberimLandmark({
    draw: drawDomusSanCrisogono, top: CRISOGONO_TOP, eave: 11, hallFrac: 0.64, openFloors: [0], noHallCheck: true, ownRoomType: "chapel",
    finish: ROME_MARBLE_LOOK.finish,
    what: "Domus and Constantinian Titulus San Crisogono: single-nave stuccoed brick assembly hall with marble opus sectile floor and presbytery dais",
    rooms: [["chapel", "Constantinian Aula"], ["passage", "Via Aurelia Narthex"]],
    fixtures: sanCrisogonoFixtures,
  }),
  "rome/balnea-ampelidis": makeTranstiberimLandmark({
    draw: drawBalneaAmpelidis, top: BALNEA_TOP, eave: 10, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "bath",
    what: "Balnea Ampelidis, Prisci et Dianae: Transtiberim neighbourhood brick baths with circular domed caldarium and Diana statue vestibule",
    rooms: [["bath", "Neighbourhood Bath Hall"], ["reception", "Apodyterium"]],
    fixtures: balneaAmpelidisFixtures,
  }),
  "rome/naumachia-augusti": makeTranstiberimLandmark({
    draw: drawNaumachiaAugusti, top: NAUMACHIA_TOP, eave: 5,
    what: "Naumachia Augusti embankment terrace and sunken reflecting basin in the Nemus Caesarum grove",
    rooms: [["passage", "Opus Reticulatum Embankment"], ["meeting", "Nemus Caesarum Terrace"]],
  }),

  // --- Workshops, Janiculum Watermills, Aqua Traiana & Riverfront Wine Warehouses ---
  "rome/coriaria-septimiana": makeTranstiberimLandmark({
    draw: (m, map, b) => drawTanneryWorkshop(m, map, b, ROME_BRICK_LOOK), top: m2u(9.5), eave: 7, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "works",
    what: "Coriaria Septimiana: Transtiberim guild tannery courtyard with circular cocciopesto soaking vats, scraping beams and leather-curing racks",
    rooms: [["works", "Tannery Vat Yard"], ["shop-floor", "Leather Curing Shed"]],
    fixtures: transtiberimIndustryFixtures("tannery"),
  }),
  "rome/janiculum-watermills": makeTranstiberimLandmark({
    draw: (m, map, b) => drawWatermillComplex(m, map, b, ROME_BRICK_LOOK), top: m2u(11.0), eave: 8, hallFrac: 0.72, openFloors: [0], noHallCheck: true, ownRoomType: "works",
    what: "Janiculum Watermills (Molinae): parallel brick grinding halls driven by vertical timber waterwheels on the Aqua Traiana mill race",
    rooms: [["works", "Twin Mill-Race Grinding Hall"], ["storage", "Annona Flour Sacking Bay"]],
    fixtures: transtiberimIndustryFixtures("watermill"),
  }),
  "rome/aqua-traiana": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientAqueduct(m, map, b, ROME_BRICK_LOOK, { springM: 6.4, bayM: 8.4 }), top: m2u(13.0), eave: 7,
    what: "Aqua Traiana: Trajanic brick-and-travertine aqueduct arcade entering the Janiculum to drive the watermills and supply Transtiberim",
    rooms: [["passage", "Aqueduct Specus Gallery"]],
  }),
  "rome/cella-vinaria-nova": makeTranstiberimLandmark({
    draw: (m, map, b) => drawWineHorrea(m, map, b, ROME_BRICK_LOOK), top: m2u(12.5), eave: 9, hallFrac: 0.72, openFloors: [0], noHallCheck: true, ownRoomType: "storage",
    what: "Cellae Vinariae Novae et Arruntianae: riverfront vaulted brick wine warehouses with sunken dolia defossa, oak barrels and Tiber barge quay",
    rooms: [["storage", "Vaulted Wine Cellars"], ["passage", "Tiber Barge Quay"]],
    fixtures: transtiberimIndustryFixtures("wine-horrea"),
  }),

  // --- Flagship Transtiberim Insulae & Riverfront Domus ---
  "rome/insula-santa-cecilia": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 4, flatRoof: true, portico: true }), top: m2u(18.5), eave: 14, storeys: 4,
    what: "Insula Santa Cecilia: four-storey 2nd-3rd c. Transtiberim brick tenement with street tabernae, lararium, private balneum and cenacula",
    rooms: [["shop-floor", "Taberna"], ["passage", "Brick Stairwell"], ["storage", "Pergula Loft"]],
    fixtures: transtiberimInsulaFixtures(4),
  }),
  "rome/transtiberim-fur-insula": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 4, flatRoof: false, portico: true, courtyard: true }), top: m2u(18.0), eave: 14, storeys: 4,
    what: "Transtiberim Commercial Insulae (FUR frr. 28a-c): four-storey courtyard commercial insula and ground-floor river-trade tabernae",
    rooms: [["shop-floor", "Taberna"], ["passage", "Commercial Lightwell"], ["living", "Steward's Flat"]],
    fixtures: transtiberimInsulaFixtures(4),
  }),
  "rome/casa-farnesina": makeTranstiberimLandmark({
    draw: drawCasaFarnesina, top: FARNESINA_TOP, eave: 8, storeys: 2, finish: ROME_MARBLE_LOOK.finish,
    what: "Casa della Farnesina: riverfront terraced Roman domus with curved Tiber exedra and Third-Style painted reception rooms",
    rooms: [["reception", "Curved Tiber Exedra"], ["living", "Painted Reception Wing"]],
  }),

  // --- Aurelian Wall Transtiberim Gates & Maxentian-Heightened Janiculum Curtain ---
  "rome/porta-septimiana": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientCityGate(m, map, b, ROME_BRICK_LOOK, { arches: 1, heightM: 13.5, towerRadiusM: 3.6, outwardSign: -1 }),
    top: m2u(17.5), eave: 10, hallFrac: 0.6, openFloors: [0], noHallCheck: true,
    what: "Porta Septimiana: Severan travertine archway integrated into the northern Transtiberim Aurelian Wall with twin semicircular towers",
    rooms: [["passage", "Severan Gate Passage"]],
    fixtures: transtiberimGateFixtures,
  }),
  "rome/porta-aurelia": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientCityGate(m, map, b, ROME_BRICK_LOOK, { arches: 1, heightM: 13.8, towerRadiusM: 3.8, outwardSign: 1 }),
    top: m2u(17.8), eave: 10, hallFrac: 0.6, openFloors: [0], noHallCheck: true,
    what: "Porta Aurelia (San Pancrazio): Aurelian Wall hilltop gate crowning the Janiculum apex over Via Aurelia",
    rooms: [["passage", "Via Aurelia Summit Gate"]],
    fixtures: transtiberimGateFixtures,
  }),
  "rome/porta-portuensis": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientCityGate(m, map, b, ROME_BRICK_LOOK, { arches: 2, heightM: 14.2, towerRadiusM: 4.1, outwardSign: 1 }),
    top: m2u(18.2), eave: 10, hallFrac: 0.64, openFloors: [0], noHallCheck: true,
    what: "Porta Portuensis: monumental twin-arch Aurelian Wall highway gate guarding Via Portuensis toward Portus",
    rooms: [["passage", "Twin Portus Carriageway"]],
    fixtures: transtiberimGateFixtures,
  }),
  "rome/aurelian-wall": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientCityWall(m, map, b, ROME_BRICK_LOOK, { curtainM: 12.0, towerSpacingM: 29.6, outwardSign: 1 }),
    top: m2u(16.5), eave: 10,
    what: "Aurelian Walls (AD 320 Maxentian phase): 12 m brick-faced concrete curtain wall climbing the Janiculum with square towers every 29.6 m",
    rooms: [["passage", "Wall-Walk Patrol Gallery"]],
  }),
};
