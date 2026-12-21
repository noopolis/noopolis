// AD 320 Transtiberim (Regio XIV) and Insula Tiberina bespoke landmark registry: wires all 27 Transtiberim
// landmark buildings (20 unique builders including the shared Aurelian Wall builder across 8 circuit segments)
// to their AD 320 exterior geometry and authentic cutaway interiors.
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
  return { axis: u, width: Math.max(.2, hi[1] - lo[1]) };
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
  noDoor?: boolean;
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
    ...(spec.noDoor && { noDoor: true }),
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
        hall: { width: Math.min(16, Math.max(Math.min(2, width * 0.5), width * (spec.hallFrac ?? 0.5))), through: b.centre },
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
    draw: drawTempleAesculapius, top: AESCULAPIUS_TOP, eave: 10, hallFrac: 0.7, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel",
    finish: ROME_MARBLE_LOOK.finish,
    what: "Temple of Aesculapius on Insula Tiberina: white marble healing sanctuary with standing cult statue, sacred well and incubation porticoes",
    rooms: [["chapel", "Cella of Aesculapius"], ["meeting", "Abaton Incubation Portico"]],
    fixtures: aesculapiusFixtures,
  }),
  "rome/temple-faunus": makeTranstiberimLandmark({
    draw: (m, map, b) => drawIslandTemple(m, map, b, "faunus"), top: FAUNUS_TOP, eave: 9, noDoor: true, finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Temple of Faunus (Aedes Fauni): Vitruvian prostyle hexastyle podium temple at the northwest tip of Tiber Island",
    rooms: [["chapel", "Cella of Faunus"], ["passage", "Ionic Pronaos"]],
  }),
  "rome/temple-veiovis": makeTranstiberimLandmark({
    draw: (m, map, b) => drawIslandTemple(m, map, b, "veiovis"), top: VEIOVIS_TOP, eave: 9, noDoor: true, finish: ROME_MARBLE_LOOK.finish,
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
    draw: drawLucusFurrinae, top: LUCUS_TOP, eave: 7, hallFrac: 0.72, openFloors: [0], noHallCheck: true, ownRoomType: "chapel",
    what: "Sanctuary of the Syrian Gods (Lucus Furrinae, AD 320 Antonine/Severan Phase 2): walled Janiculum spring court, shrine of Jupiter Heliopolitanus and Atargatis, and sacred spring of nymph Furrina",
    rooms: [["chapel", "Syrian Sanctuary Court"], ["chapel", "Antonine Shrine Porch"]],
    fixtures: lucusFurrinaeFixtures,
  }),
  "rome/domus-san-crisogono": makeTranstiberimLandmark({
    draw: drawDomusSanCrisogono, top: CRISOGONO_TOP, eave: 11, hallFrac: 0.64, openFloors: [0], noHallCheck: true, ownRoomType: "chapel",
    finish: ROME_MARBLE_LOOK.finish,
    what: "Domus and Constantinian Titulus San Crisogono: single-nave stuccoed brick assembly hall with marble opus sectile floor and presbytery dais",
    rooms: [["chapel", "Constantinian Aula"]],
    fixtures: sanCrisogonoFixtures,
  }),
  "rome/balnea-ampelidis": makeTranstiberimLandmark({
    draw: drawBalneaAmpelidis, top: BALNEA_TOP, eave: 10, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "bath",
    what: "Balnea Ampelidis, Prisci et Dianae: Transtiberim neighbourhood brick baths with circular domed caldarium and Diana statue vestibule",
    rooms: [["bath", "Neighbourhood Bath Hall"], ["reception", "Apodyterium"]],
    fixtures: balneaAmpelidisFixtures,
  }),
  "rome/naumachia-augusti": makeTranstiberimLandmark({
    draw: drawNaumachiaAugusti, top: NAUMACHIA_TOP, eave: 3, noDoor: true,
    what: "Naumachia Augusti (AD 320 silted depression): dry earthen basin and low weathered opus reticulatum embankment ruins in the Nemus Caesarum",
    rooms: [["passage", "Weathered Reticulatum Embankment"], ["meeting", "Silted Nemus Caesarum Hollow"]],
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
    rooms: [["storage", "Vaulted Wine Cellars"]],
    fixtures: transtiberimIndustryFixtures("wine-horrea"),
  }),

  // --- Flagship Transtiberim Insulae & Buried 1st-c. Riverfront Ruin Trace ---
  "rome/insula-santa-cecilia": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 4, flatRoof: true, portico: true, leanUpper: true }), top: m2u(18.5), eave: 14, storeys: 4,
    what: "Insula Santa Cecilia: four-storey 2nd-3rd c. Transtiberim brick tenement with street tabernae, lararium, private balneum and cenacula",
    rooms: [["shop-floor", "Taberna"], ["passage", "Brick Stairwell"], ["storage", "Pergula Loft"]],
    fixtures: transtiberimInsulaFixtures(4),
  }),
  "rome/transtiberim-fur-insula": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 4, flatRoof: false, portico: true, courtyard: true, leanUpper: true }), top: m2u(18.0), eave: 14, storeys: 4,
    what: "Transtiberim Commercial Insulae (FUR frr. 28a-c): four-storey courtyard commercial insula and ground-floor river-trade tabernae",
    rooms: [["shop-floor", "Taberna"], ["passage", "Commercial Lightwell"], ["living", "Steward's Flat"]],
    fixtures: transtiberimInsulaFixtures(4),
  }),
  "rome/casa-farnesina": makeTranstiberimLandmark({
    draw: drawCasaFarnesina, top: FARNESINA_TOP, eave: 3, storeys: 1, noDoor: true, finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Buried 1st-century foundation traces of the Augustan Villa della Farnesina beside the AD 320 riverfront warehouses",
    rooms: [["passage", "Buried Riverfront Footings"]],
  }),

  // --- Aurelian Wall Transtiberim Gates & AD 320 Aurelian/Maxentian Janiculum Curtain ---
  "rome/porta-septimiana": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientCityGate(m, map, b, ROME_BRICK_LOOK, { arches: 1, heightM: 10.2, towerRadiusM: 3.5, outwardSign: -1 }),
    top: m2u(14.5), eave: 8, hallFrac: 0.6, openFloors: [0], noHallCheck: true, noDoor: true,
    what: "Porta Septimiana: Severan travertine archway integrated into the northern Transtiberim Aurelian Wall with twin semicircular towers",
    rooms: [["passage", "Severan Gate Passage"]],
    fixtures: transtiberimGateFixtures,
  }),
  "rome/porta-aurelia": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientCityGate(m, map, b, ROME_BRICK_LOOK, { arches: 1, heightM: 10.4, towerRadiusM: 3.6, outwardSign: 1 }),
    top: m2u(14.8), eave: 8, hallFrac: 0.6, openFloors: [0], noHallCheck: true, noDoor: true,
    what: "Porta Aurelia (San Pancrazio): AD 320 Aurelian Wall hilltop gate crowning the Janiculum apex over Via Aurelia",
    rooms: [["passage", "Via Aurelia Summit Gate"]],
    fixtures: transtiberimGateFixtures,
  }),
  "rome/porta-portuensis": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientCityGate(m, map, b, ROME_BRICK_LOOK, { arches: 2, heightM: 10.8, towerRadiusM: 3.8, outwardSign: 1 }),
    top: m2u(15.2), eave: 8, hallFrac: 0.64, openFloors: [0], noHallCheck: true, noDoor: true,
    what: "Porta Portuensis: twin-arch AD 320 Aurelian Wall highway gate guarding Via Portuensis south of the Nemus Caesarum",
    rooms: [["passage", "Twin Portus Carriageway"]],
    fixtures: transtiberimGateFixtures,
  }),
  "rome/aurelian-wall": makeTranstiberimLandmark({
    draw: (m, map, b) => drawAncientCityWall(m, map, b, ROME_BRICK_LOOK, { curtainM: 7.5, towerSpacingM: 29.6, outwardSign: 1 }),
    top: m2u(11.8), eave: 7, noDoor: true,
    what: "Aurelian Walls (AD 320 Aurelian/Maxentian phase): 7.5 m brick-faced concrete curtain wall climbing the Janiculum with square towers every 29.6 m",
    rooms: [["passage", "Wall-Walk Patrol Gallery"]],
  }),
};
