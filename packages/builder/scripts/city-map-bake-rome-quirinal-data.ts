// AD 320 Quirinal, Viminal, Pincian and eastern Via Lata (Regiones VI and VII) sites, one row per built landmark, shared
// by the bake (city-map-bake-rome-quirinal-monuments.ts) and the registry check (rome-quirinal.test.ts). Positions are
// WGS 84: OpenStreetMap outlines (ODbL 1.0, coordinates only) and similarity fits of the Public Domain Lanciani Forma
// Urbis Romae Tavole 2, 3, 9, 10, 11, 15, 16, 17 and 22; sizes and honest status labels are in plans-quirinal.json.
import type { EsquilineBSite as Site } from "./city-map-bake-rome-esquiline-b-data.ts";

type Plan = NonNullable<Site["plan"]>;
const arc = (cu: number, cv: number, r: number, fromDeg: number, toDeg: number, steps: number): [number, number][] =>
  Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    return [cu + r * Math.cos(a), cv + r * Math.sin(a)];
  });

/** The great theatre-shaped exedra of the Baths of Diocletian (Tav. 10, 17; today Piazza della Repubblica). */
const EXEDRA_PLAN: Plan = [...arc(0, -43, 87, 18, 162, 24), ...arc(0, -43, 80.5, 162, 18, 24)];
/** The "Botte di Termini", the great cistern of the baths, wider to the east (Tav. 17). */
const BOTTE_PLAN: Plan = [[-38.6, -2.7], [42.9, -25.1], [57.1, 7.9], [-37.7, 6.9]];
/** The half-round columned terrace of the Horti Lucullani over the hillside (Tav. 9; today Trinità dei Monti). */
const HEMICYCLE_PLAN: Plan = [...arc(4.4, 0, 58.6, 180, 360, 22), ...arc(4.4, 0, 50.4, 360, 180, 22)];

/** The Quirinal landmarks, appended after everything the Esquiline laid. */
export const QUIRINAL_SITES: readonly Site[] = [
  { id: "thermae-diocletiani", name: "Thermae Diocletiani", lat: 41.903467, lon: 12.497253, w: 244, d: 137, deg: 50.2, use: "civic", roof: "gabled", heightM: 30, status: "excavated" },
  { id: "exedra-diocletiani", name: "Exedra Thermarum Diocletiani", lat: 41.90247, lon: 12.495718, w: 174, d: 60, deg: 48.7, use: "civic", roof: "flat", heightM: 12, status: "excavated", plan: EXEDRA_PLAN },
  { id: "bibliotheca-diocletiani-west", name: "Bibliotheca Graeca Thermarum", lat: 41.903371, lon: 12.49488, w: 62, d: 34, deg: 48.7, use: "civic", roof: "gabled", heightM: 14, status: "reconstructed" },
  { id: "bibliotheca-diocletiani-east", name: "Bibliotheca Latina Thermarum", lat: 41.901736, lon: 12.49681, w: 62, d: 34, deg: 48.7, use: "civic", roof: "gabled", heightM: 14, status: "excavated" },
  { id: "rotunda-diocletiani-west", name: "Rotunda Thermarum Occidentalis", lat: 41.90362, lon: 12.494377, w: 28, d: 28, deg: 48.7, use: "civic", roof: "dome", heightM: 22, status: "excavated", oval: true },
  { id: "rotunda-diocletiani-east", name: "Rotunda Thermarum Orientalis", lat: 41.90132, lon: 12.497075, w: 28, d: 28, deg: 48.7, use: "civic", roof: "dome", heightM: 22, status: "excavated", oval: true },
  { id: "botte-termini", name: "Cisterna Thermarum Diocletiani", lat: 41.90225, lon: 12.49945, w: 95.7, d: 33, deg: -31, use: "civic", roof: "flat", heightM: 8, status: "excavated", plan: BOTTE_PLAN },
  { id: "thermae-constantinianae", name: "Thermae Constantinianae", lat: 41.898, lon: 12.487595, w: 116, d: 110, deg: -3.8, use: "civic", roof: "gabled", heightM: 22, status: "excavated" },
  { id: "templum-serapidis", name: "Templum Serapidis", lat: 41.898734, lon: 12.48603, w: 71.2, d: 57.1, deg: 2.5, use: "church", roof: "gabled", heightM: 30, status: "excavated" },
  { id: "porticus-serapidis", name: "Porticus Serapidis", lat: 41.89875, lon: 12.486037, w: 93, d: 130, deg: 2.5, use: "civic", roof: "flat", heightM: 9, status: "reconstructed", court: 6 },
  { id: "scalae-serapidis", name: "Scalae Serapidis", lat: 41.898761, lon: 12.485026, w: 70, d: 52.6, deg: 2.5, use: "civic", roof: "flat", heightM: 20, status: "excavated" },
  { id: "templum-quirini", name: "Aedes Quirini", lat: 41.900811, lon: 12.488027, w: 53.7, d: 29.8, deg: 48.6, use: "church", roof: "gabled", heightM: 20, status: "reconstructed" },
  { id: "porticus-quirini", name: "Porticus Quirini", lat: 41.900807, lon: 12.488035, w: 91.3, d: 64.1, deg: 48.6, use: "civic", roof: "flat", heightM: 8, status: "reconstructed", court: 7 },
  { id: "templum-salutis", name: "Aedes Salutis", lat: 41.902604, lon: 12.490733, w: 33, d: 19, deg: 55.4, use: "church", roof: "gabled", heightM: 15, status: "reconstructed" },
  { id: "templum-florae", name: "Aedes Florae", lat: 41.901905, lon: 12.489975, w: 22, d: 13, deg: 48.6, use: "church", roof: "gabled", heightM: 12, status: "guessed" },
  { id: "capitolium-vetus", name: "Capitolium Vetus", lat: 41.90193, lon: 12.48912, w: 28, d: 18, deg: 0, use: "church", roof: "gabled", heightM: 14, status: "guessed" },
  { id: "templum-gentis-flaviae", name: "Templum Gentis Flaviae", lat: 41.901312, lon: 12.490572, w: 29, d: 29, deg: 31.6, use: "church", roof: "dome", heightM: 20, status: "reconstructed", oval: true },
  { id: "porticus-gentis-flaviae", name: "Porticus Gentis Flaviae", lat: 41.901291, lon: 12.490576, w: 66.8, d: 68.8, deg: 31.6, use: "civic", roof: "flat", heightM: 8, status: "reconstructed", court: 7 },
  { id: "ara-incendii", name: "Ara Incendii Neroniani", lat: 41.900583, lon: 12.489027, w: 6.3, d: 3.3, deg: 51.2, use: "church", roof: "flat", heightM: 2.6, status: "excavated" },
  { id: "templum-sanci", name: "Aedes Semonis Sanci", lat: 41.89745, lon: 12.48692, w: 20, d: 12, deg: -3.8, use: "church", roof: "gabled", heightM: 11, status: "reconstructed" },
  { id: "templum-fortunae", name: "Aedes Fortunae Primigeniae", lat: 41.907298, lon: 12.497417, w: 33, d: 26.2, deg: 61.9, use: "church", roof: "gabled", heightM: 16, status: "excavated" },
  { id: "templum-solis", name: "Templum Solis Aureliani", lat: 41.90295, lon: 12.48128, w: 126, d: 86, deg: 73, use: "church", roof: "flat", heightM: 12, status: "reconstructed", court: 9 },
  { id: "castra-urbana", name: "Castra Urbana", lat: 41.90445, lon: 12.48255, w: 92, d: 66, deg: 73, use: "civic", roof: "flat", heightM: 9, status: "reconstructed", court: 9 },
  { id: "forum-suarium", name: "Forum Suarium", lat: 41.90255, lon: 12.4827, w: 74, d: 46, deg: 73, use: "shop", roof: "flat", heightM: 7, status: "reconstructed", court: 7.5 },
  { id: "porticus-vipsania", name: "Porticus Vipsania", lat: 41.90112, lon: 12.48113, w: 176, d: 40, deg: 72.5, use: "civic", roof: "flat", heightM: 11, status: "excavated" },
  { id: "castra-vigilum-i", name: "Statio Cohortis I Vigilum", lat: 41.89862, lon: 12.482735, w: 78, d: 116, deg: 0, use: "civic", roof: "flat", heightM: 11, status: "excavated" },
  { id: "domus-valentini", name: "Domus Fori Traiani", lat: 41.89664, lon: 12.48372, w: 30, d: 24, deg: 31, use: "house", roof: "flat", heightM: 9, status: "excavated" },
  { id: "domus-betitii", name: "Domus Betitii Perpetui", lat: 41.89985, lon: 12.48945, w: 42, d: 34, deg: -58, use: "house", roof: "flat", heightM: 9.5, status: "excavated" },
  { id: "domus-lucinae", name: "Domus Lucinae", lat: 41.89885, lon: 12.48166, w: 26, d: 20, deg: 73, use: "house", roof: "flat", heightM: 10, status: "excavated" },
  { id: "thermae-novati", name: "Thermae Novati", lat: 41.898421, lon: 12.495453, w: 56, d: 24, deg: -58, use: "civic", roof: "flat", heightM: 12, status: "excavated" },
  { id: "balneum-naeratii", name: "Balneum Naeratii Cerealis", lat: 41.898503, lon: 12.498144, w: 52, d: 24, deg: 0, use: "civic", roof: "flat", heightM: 9, status: "excavated" },
  { id: "domus-fulvii", name: "Domus Fulvii Maximi", lat: 41.906001, lon: 12.497362, w: 54, d: 46, deg: -14.8, use: "house", roof: "flat", heightM: 9.5, status: "excavated" },
  { id: "piscinae-tepulae", name: "Piscinae Aquarum Marciae Tepulae Iuliae", lat: 41.905928, lon: 12.49808, w: 45.2, d: 28.7, deg: -14.4, use: "civic", roof: "flat", heightM: 7, status: "excavated" },
  { id: "domus-nummiorum", name: "Domus Nummiorum", lat: 41.9035, lon: 12.493893, w: 26, d: 33, deg: -29.7, use: "house", roof: "flat", heightM: 9.5, status: "excavated" },
  { id: "domus-vectii", name: "Domus Valerii Vegeti", lat: 41.902519, lon: 12.492153, w: 44, d: 32, deg: -42, use: "house", roof: "flat", heightM: 9.5, status: "excavated" },
  { id: "mithraeum-barberini", name: "Mithraeum Horti Barberini", lat: 41.903672, lon: 12.49125, w: 18, d: 12, deg: -20, use: "church", roof: "flat", heightM: 5, status: "excavated" },
  { id: "porticus-miliariensis", name: "Porticus Miliariensis", lat: 41.906001, lon: 12.496234, w: 169, d: 11.4, deg: -42.8, use: "civic", roof: "gabled", heightM: 7, status: "excavated" },
  { id: "horti-sallustiani", name: "Nymphaeum Hortorum Sallustianorum", lat: 41.90806, lon: 12.49693, w: 52, d: 38, deg: -28, use: "civic", roof: "dome", heightM: 16, status: "excavated" },
  { id: "venus-erycina", name: "Aedes Veneris Erycinae", lat: 41.909648, lon: 12.495802, w: 26, d: 26, deg: 0, use: "church", roof: "dome", heightM: 16, status: "reconstructed", oval: true },
  { id: "obeliscus-sallustianus", name: "Obeliscus Hortorum Sallustianorum", lat: 41.907243, lon: 12.491609, w: 3.4, d: 3.4, deg: 0, use: "civic", roof: "pyramidal", heightM: 17, status: "excavated" },
  { id: "horti-lucullani", name: "Hemicyclium Hortorum Lucullanorum", lat: 41.907418, lon: 12.483203, w: 117.2, d: 58.6, deg: 77, use: "civic", roof: "flat", heightM: 10, status: "excavated", plan: HEMICYCLE_PLAN },
  { id: "octagon-pincius", name: "Aedificium Octagonum Hortorum Acilianorum", lat: 41.907738, lon: 12.484947, w: 29, d: 26, deg: 0, use: "civic", roof: "dome", heightM: 14, status: "excavated", oval: true },
  { id: "porta-collina", name: "Porta Collina", lat: 41.90715, lon: 12.49858, w: 13, d: 6, deg: 45, use: "civic", roof: "flat", heightM: 10, status: "excavated" },
  { id: "porta-viminalis", name: "Porta Viminalis", lat: 41.902692, lon: 12.501165, w: 13, d: 6, deg: 63, use: "civic", roof: "flat", heightM: 10, status: "excavated" },
  { id: "porta-pinciana", name: "Porta Pinciana", lat: 41.90947, lon: 12.48832, w: 16, d: 7, deg: 3, use: "civic", roof: "flat", heightM: 10.5, status: "reconstructed" },
  { id: "porta-salaria", name: "Porta Salaria", lat: 41.91077, lon: 12.49807, w: 18, d: 8, deg: 4, use: "civic", roof: "flat", heightM: 11, status: "reconstructed" },
  { id: "porta-nomentana", name: "Porta Nomentana", lat: 41.90858, lon: 12.5021, w: 18, d: 8, deg: 55, use: "civic", roof: "flat", heightM: 11, status: "reconstructed" },
  { id: "castra-praetoria", name: "Castra Praetoria", lat: 41.906705, lon: 12.505084, w: 92.3, d: 17.9, deg: 70.6, use: "civic", roof: "gabled", heightM: 7, status: "excavated" },
  { id: "castra-praetoria-south", name: "Centuriae Praetoriae", lat: 41.905576, lon: 12.505648, w: 86, d: 15.6, deg: 70.6, use: "civic", roof: "gabled", heightM: 7, status: "excavated" },
  { id: "castra-praetoria-stores", name: "Horrea Castrorum Praetoriorum", lat: 41.904755, lon: 12.50602, w: 47.9, d: 15.7, deg: 70.6, use: "works", roof: "gabled", heightM: 7, status: "excavated" },
  { id: "arcus-gordiani", name: "Arcus Gordiani", lat: 41.906052, lon: 12.505007, w: 26, d: 7, deg: 70.6, use: "civic", roof: "flat", heightM: 14, status: "reconstructed" },
];

type LatLon = readonly [lat: number, lon: number];

/** The Aurelian Wall from Porta Tiburtina north to the Praetorian camp, round it and west to the Pincian: OSM ways 44639492,
 *  1075805990, 801343350, 801343349, 989513343, 989513354, 44639497, 1006628588 to 1006628593, 44639637 to 44639639,
 *  102677834, 1006455124, 1006455125 and 1050857483 (coordinates only). */
export const AURELIAN_WALL_NORTH_LINES: readonly (readonly LatLon[])[] = [
  [[41.8979, 12.50988], [41.90046, 12.5085], [41.90187, 12.50776], [41.90275, 12.50733], [41.90398, 12.50715], [41.90441, 12.50715], [41.905, 12.50949],
    [41.90534, 12.50997], [41.90708, 12.50906], [41.90895, 12.50818], [41.90838, 12.50578], [41.90809, 12.50477], [41.90783, 12.50384], [41.90806, 12.50346],
    [41.90829, 12.50235], [41.90916, 12.50152], [41.90953, 12.50095], [41.91029, 12.4994], [41.91069, 12.49865], [41.91079, 12.49786], [41.91075, 12.4962], [41.91082, 12.49515],
    [41.91083, 12.49326], [41.91049, 12.49192], [41.90984, 12.49072], [41.90959, 12.49004], [41.90944, 12.48801], [41.90826, 12.48588], [41.90777, 12.48521],
    [41.90877, 12.48406], [41.90963, 12.48256], [41.91044, 12.48158], [41.9119, 12.48116]],
];

/** The Republican wall over the Quirinal and along the agger of the Viminal (Lanciani Tavole 9, 10, 16 and 17). */
export const SERVIAN_WALL_QUIRINAL_LINES: readonly (readonly LatLon[])[] = [
  [[41.90287, 12.49073], [41.90243, 12.49026], [41.90202, 12.48979]],
  [[41.90514, 12.49319], [41.90549, 12.49397], [41.90572, 12.49427], [41.90613, 12.49436], [41.90671, 12.4942]],
  [[41.907, 12.49483], [41.90762, 12.49632], [41.90767, 12.49733], [41.9075, 12.49768], [41.90722, 12.4979]],
  [[41.90689, 12.49842], [41.9061, 12.49881], [41.90508, 12.49943], [41.90404, 12.50016], [41.90303, 12.50093], [41.90215, 12.50156], [41.90057, 12.5024], [41.89905, 12.50243], [41.89845, 12.5024]],
];

/** The precinct wall of the Baths of Diocletian (Tav. 10, 17), open at the doorway of its north-east side. */
export const PERIBOLUS_LINES: readonly (readonly LatLon[])[] = [
  [[41.90375, 12.49455], [41.90552, 12.49699], [41.90312, 12.49972], [41.90148, 12.49728]],
];
export const PERIBOLUS_DOORS: readonly LatLon[] = [[41.90432, 12.49836], [41.90464, 12.49578], [41.9023, 12.4985]];

/** The rooms built against the walls of the Praetorian camp (Tav. 11): its city side was torn down in AD 312. */
export const CASTRA_ROOMS_LINES: readonly (readonly LatLon[])[] = [
  [[41.90451, 12.50738], [41.90506, 12.50942]],
  [[41.9054, 12.50983], [41.90706, 12.50896], [41.90884, 12.5081]],
  [[41.90882, 12.50795], [41.9083, 12.5058], [41.908, 12.50472]],
];

/** The arches of the Aqua Virgo from the foot of the Pincian to the Campus Agrippae (Tav. 9, 15, 16; OSM way 1390965274). */
export const AQUA_VIRGO_LINE: readonly LatLon[] = [
  [41.90384, 12.48554], [41.90308, 12.48422], [41.90261, 12.48366], [41.90214, 12.48324], [41.90179, 12.48308], [41.90144, 12.4832], [41.90086, 12.48347],
];

/** The foot of the drawn door of each place, or of the gate of the court round it, in metres east and south of the middle of
 *  its outline (the `door` of rome-quirinal-landmark-builders.ts): the alley to the next street begins there. */
export const QUIRINAL_DOORS: Readonly<Record<string, readonly [eastM: number, southM: number]>> = {
  "Thermae Diocletiani": [106.4, 20.7], "Bibliotheca Graeca Thermarum": [12.8, -11.2], "Bibliotheca Latina Thermarum": [12.8, -11.2],
  "Thermae Constantinianae": [-3.6, -54.8], "Porticus Serapidis": [46.5, 2], "Porticus Quirini": [30.2, 34.2], "Porticus Gentis Flaviae": [28.4, 17.4],
  "Aedes Salutis": [11.7, 15.6], "Aedes Florae": [7.4, 8.3], "Capitolium Vetus": [13.9, 0], "Aedes Semonis Sanci": [10, -0.6],
  "Aedes Fortunae Primigeniae": [7.7, 14.5], "Templum Solis Aureliani": [-18.5, -60.2], "Castra Urbana": [13.4, 44.1], "Forum Suarium": [-10.8, -35.4],
  "Porticus Vipsania": [-19.1, 6], "Statio Cohortis I Vigilum": [-39, 0], "Domus Fori Traiani": [-12.9, -7.7], "Domus Betitii Perpetui": [-11.2, 17.7],
  "Domus Lucinae": [-3.9, -12.5], "Thermae Novati": [-19.1, 21.1], "Balneum Naeratii Cerealis": [12, 12], "Domus Fulvii Maximi": [-26.1, 7],
  "Piscinae Aquarum Marciae Tepulae Iuliae": [22, -5.6], "Domus Nummiorum": [-8.1, -14.4], "Domus Valerii Vegeti": [-16.5, 14.8],
  "Mithraeum Horti Barberini": [8.5, -3.1], "Nymphaeum Hortorum Sallustianorum": [23, -12.3], "Aedes Veneris Erycinae": [13, 0],
  "Aedificium Octagonum Hortorum Acilianorum": [14.1, 2.6], "Castra Praetoria": [9.2, -0.8], "Horrea Castrorum Praetoriorum": [8.2, -0.4],
};
