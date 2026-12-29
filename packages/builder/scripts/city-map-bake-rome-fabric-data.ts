// Data for the AD 320 Roman urban fabric generator (city-map-bake-rome-fabric.ts): the anchored named households and
// the zones filled with insula, domus and horrea blocks, in the order the deterministic generator consumes them.

export interface Zone {
  id: string;
  bounds: [s: number, w: number, n: number, e: number];
  bearingDeg: number;
  kind: "insula" | "domus" | "horrea";
}

export interface HouseholdParcel {
  name: string;
  lat: number;
  lon: number;
  wM: number;
  dM: number;
  bearingDeg: number;
  kind: "domus" | "insula";
  heightM: number;
}

// All 16 named Roman households anchored explicitly: 6 courtyard senatorial/priestly domus + 10 street-front insulae.
export const HOUSEHOLD_PARCELS: readonly HouseholdParcel[] = [
  // 6 Senatorial & Priestly Courtyard Domus (2 storeys, central peristyle/atrium courtyard hole, 9.2-10.6 m)
  { name: "Domus of the Valerii", lat: 41.8971, lon: 12.4851, wM: 30, dM: 25, bearingDeg: 32, kind: "domus", heightM: 10.2 },
  { name: "Domus of the Ceionii", lat: 41.8938, lon: 12.4816, wM: 28, dM: 24, bearingDeg: 22, kind: "domus", heightM: 9.8 },
  { name: "House of the Capitoline Priests", lat: 41.8973, lon: 12.4864, wM: 28, dM: 24, bearingDeg: 30, kind: "domus", heightM: 9.6 },
  { name: "Domus of the Aurelii", lat: 41.8907, lon: 12.4964, wM: 31, dM: 26, bearingDeg: 18, kind: "domus", heightM: 10.4 },
  { name: "Domus of the Anicii", lat: 41.8855, lon: 12.4930, wM: 30, dM: 25, bearingDeg: -6, kind: "domus", heightM: 10.2 },
  { name: "Domus of the Palatine Clerks", lat: 41.8899, lon: 12.4836, wM: 27, dM: 23, bearingDeg: 20, kind: "domus", heightM: 9.8 },
  // 10 Multi-storey Brick Insulae (4-6 floors, 16.5-20.5 m eaves)
  { name: "Insula Vici Iugarii", lat: 41.8907, lon: 12.4818, wM: 20, dM: 15, bearingDeg: 12, kind: "insula", heightM: 18.2 },
  { name: "Insula Argileti", lat: 41.8941, lon: 12.4882, wM: 20, dM: 16, bearingDeg: 22, kind: "insula", heightM: 19.6 },
  { name: "Insula Clivi Suburani", lat: 41.8953, lon: 12.4936, wM: 21, dM: 16, bearingDeg: 14, kind: "insula", heightM: 20.4 },
  { name: "Insula Vici Patricii", lat: 41.8962, lon: 12.4919, wM: 20, dM: 15, bearingDeg: 26, kind: "insula", heightM: 19.2 },
  { name: "Insula Vici Sandaliarii", lat: 41.8938, lon: 12.4916, wM: 19, dM: 15, bearingDeg: 18, kind: "insula", heightM: 18.8 },
  { name: "Insula Collis Oppii", lat: 41.8941, lon: 12.4964, wM: 20, dM: 16, bearingDeg: 18, kind: "insula", heightM: 18.4 },
  { name: "Insula Ludi Magni", lat: 41.8896, lon: 12.4966, wM: 20, dM: 15, bearingDeg: 12, kind: "insula", heightM: 17.6 },
  { name: "Insula Vici Tusci", lat: 41.8906, lon: 12.4827, wM: 19, dM: 15, bearingDeg: 18, kind: "insula", heightM: 18.6 },
  { name: "Insula Fori Boarii", lat: 41.8885, lon: 12.4826, wM: 20, dM: 15, bearingDeg: 10, kind: "insula", heightM: 17.4 },
  { name: "Insula Transtiberina", lat: 41.8895, lon: 12.4762, wM: 20, dM: 16, bearingDeg: -12, kind: "insula", heightM: 17.8 },
  { name: "Insula Portuensis", lat: 41.88615, lon: 12.47585, wM: 21, dM: 16, bearingDeg: -34, kind: "insula", heightM: 18.4 },
];

/** The zones of the base city (before any district), in the order the generator consumes them. */
export const ZONES_BASE: readonly Zone[] = [
  // Subura & Argiletum dense 4-6 storey brick insulae (Regio IV).
  { id: "subura-core", bounds: [41.8931, 12.4875, 41.8979, 12.4959], bearingDeg: 18, kind: "insula" },
  { id: "subura-east", bounds: [41.8934, 12.4956, 41.8978, 12.4984], bearingDeg: 10, kind: "domus" },
  // Quirinal / North Imperial Fora flanks.
  { id: "quirinal", bounds: [41.8957, 12.4808, 41.8980, 12.4879], bearingDeg: 32, kind: "insula" },
  // Campus Martius south of Via Lata, down to the left bank of the Tiber.
  { id: "campus", bounds: [41.8915, 12.4715, 41.8978, 12.4818], bearingDeg: -20, kind: "insula" },
  // Central & Western Campus Martius dense insulae around Stadium, Baths, Via Recta, Via Tecta and Via Lata.
  { id: "campus-central-west", bounds: [41.8950, 12.4648, 41.9016, 12.4730], bearingDeg: -18, kind: "insula" },
  { id: "campus-north-lata", bounds: [41.8978, 12.4730, 41.9052, 12.4822], bearingDeg: 10, kind: "insula" },
  { id: "campus-north-maus", bounds: [41.9046, 12.4750, 41.9114, 12.4815], bearingDeg: 14, kind: "insula" },
  // Eastern Via Lata / Quirinal slope domus & insulae north of Forum of Trajan.
  { id: "via-lata-east", bounds: [41.8978, 12.4816, 41.9065, 12.4900], bearingDeg: 14, kind: "domus" },
  // Vatican western bank opposite Campus Martius bend (north of Casa della Farnesina & Horti Getae).
  { id: "vatican-bank", bounds: [41.8950, 12.4622, 41.9022, 12.4660], bearingDeg: -14, kind: "insula" },
  // Velabrum & Forum Boarium shops and river horrea.
  { id: "velabrum", bounds: [41.8893, 12.4810, 41.8917, 12.4846], bearingDeg: 16, kind: "insula" },
  { id: "portus", bounds: [41.8858, 12.4798, 41.8887, 12.4825], bearingDeg: 8, kind: "horrea" },
  // Oppian / Carinae slopes north & east of Colosseum.
  { id: "oppian", bounds: [41.8900, 12.4935, 41.8937, 12.4984], bearingDeg: 18, kind: "domus" },
  // Caelian Hill aristocratic domus south of Colosseum & along Arcus Neroniani.
  { id: "caelian", bounds: [41.8836, 12.4904, 41.8895, 12.4984], bearingDeg: -6, kind: "domus" },
  // Aventine northern slope aristocratic domus overlooking Circus Maximus (kept in original PRNG slot).
  { id: "aventine", bounds: [41.8835, 12.4800, 41.8863, 12.4890], bearingDeg: 30, kind: "domus" },
  // Transtiberim (Regio XIV): intra-mural working-class insulae and Via Portuensis riverfront horrea (clear of Tiber Island).
  { id: "transtiberim-north", bounds: [41.8892, 12.4675, 41.8919, 12.4755], bearingDeg: -12, kind: "insula" },
  { id: "transtiberim-central", bounds: [41.8862, 12.4685, 41.8895, 12.4785], bearingDeg: -12, kind: "insula" },
  { id: "transtiberim-portuensis", bounds: [41.8842, 12.4735, 41.8870, 12.4782], bearingDeg: -34, kind: "horrea" },
];

/** The Aventine district's zones, laid after the base city. */
export const ZONES_AVENTINE: readonly Zone[] = [
  // Aventine southern crest, Lesser Aventine, Emporium insulae & Testaccio horrea (appended after Transtiberim).
  { id: "aventine-greater-south", bounds: [41.8818, 12.4796, 41.8838, 12.4875], bearingDeg: 22, kind: "domus" },
  { id: "aventine-lesser", bounds: [41.8776, 12.4824, 41.8826, 12.4906], bearingDeg: -26, kind: "domus" },
  { id: "aventine-emporium-insulae", bounds: [41.8772, 12.4765, 41.8834, 12.4812], bearingDeg: -22, kind: "insula" },
  { id: "aventine-testaccio-horrea", bounds: [41.8758, 12.4718, 41.8788, 12.4788], bearingDeg: -34, kind: "horrea" },
];

/** The Caelian district's zones, laid after the Aventine (Regio II eastern ridge, Lateran north and the Via Appia horti). */
/** The four Caelian households, as fabric parcels with the same interiors as the base households. */
export const HOUSEHOLD_PARCELS_CAELIAN: readonly HouseholdParcel[] = [
  { name: "Domus Laterani", lat: 41.8868, lon: 12.5022, wM: 29, dM: 24, bearingDeg: -12, kind: "domus", heightM: 10.4 },
  { name: "Domus Claudiana", lat: 41.8870, lon: 12.4990, wM: 28, dM: 24, bearingDeg: 8, kind: "domus", heightM: 10.2 },
  { name: "Insula Clivi Scauri", lat: 41.8868, lon: 12.4961, wM: 20, dM: 15, bearingDeg: 8, kind: "insula", heightM: 17.8 },
  { name: "Insula Vici Drusiani", lat: 41.8836, lon: 12.4975, wM: 20, dM: 15, bearingDeg: -20, kind: "insula", heightM: 17.2 },
];

export const ZONES_CAELIAN: readonly Zone[] = [
  // Eastern Caelian domus around the Navicella road and the Domus Symmachorum.
  { id: "caelian-east", bounds: [41.8838, 12.4984, 41.8878, 12.5042], bearingDeg: 8, kind: "domus" },
  // Senatorial and imperial domus north of the Lateran along Via Caelimontana, up to the Esquiline edge.
  { id: "lateran-north", bounds: [41.8878, 12.4996, 41.8897, 12.5118], bearingDeg: -12, kind: "domus" },
  // Dense Regio I insulae at the head of Via Appia, outside Porta Capena.
  { id: "porta-capena-insulae", bounds: [41.8822, 12.4895, 41.8845, 12.4938], bearingDeg: 28, kind: "insula" },
  // Sparse suburban villas and horti along the intramural Via Appia and Via Latina.
  { id: "appia-intramural", bounds: [41.8742, 12.4992, 41.8800, 12.5022], bearingDeg: 58, kind: "domus" },
];

/** Named Esquiline Part A households laid after the Caelian. */
export const HOUSEHOLD_PARCELS_ESQUILINE: readonly HouseholdParcel[] = [
  { name: "Insula Vici Cyprii", lat: 41.8933, lon: 12.4917, wM: 20, dM: 15, bearingDeg: 18, kind: "insula", heightM: 18.6 },
  { name: "Domus Carinarum", lat: 41.8933, lon: 12.4892, wM: 28, dM: 22, bearingDeg: 22, kind: "domus", heightM: 10.2 },
];

/** Esquiline Part A fabric zones (dense Subura insulae and Oppian slope infill). */
export const ZONES_ESQUILINE: readonly Zone[] = [
  { id: "esquiline-subura-infill", bounds: [41.8936, 12.4888, 41.8962, 12.4926], bearingDeg: 18, kind: "insula" },
  { id: "esquiline-labicana-insulae", bounds: [41.8891, 12.4956, 41.8906, 12.4984], bearingDeg: 10, kind: "insula" },
];

/** Named Quirinal households laid last. */
export const HOUSEHOLD_PARCELS_QUIRINAL: readonly HouseholdParcel[] = [
  { name: "Insula Vici Longi", lat: 41.89935, lon: 12.4913, wM: 22, dM: 16, bearingDeg: -58, kind: "insula", heightM: 18.6 },
  { name: "Insula Viae Salariae Veteris", lat: 41.9045, lon: 12.48625, wM: 22, dM: 16, bearingDeg: 88, kind: "insula", heightM: 18.6 },
  { name: "Insula Portae Viminalis", lat: 41.90315, lon: 12.50275, wM: 22, dM: 16, bearingDeg: -30, kind: "insula", heightM: 18.6 },
  { name: "Domus Altae Semitae", lat: 41.90505, lon: 12.4945, wM: 28, dM: 22, bearingDeg: -43, kind: "domus", heightM: 10.2 },
];

/** Quirinal fabric zones: insulae in the valleys and by the Via Lata, courtyard houses on the ridges, plain blocks out to the camp. */
export const ZONES_QUIRINAL: readonly Zone[] = [
  { id: "quirinal-longus-insulae", bounds: [41.8978, 12.4886, 41.9035, 12.4936], bearingDeg: -56, kind: "insula" },
  { id: "quirinal-viminal-domus", bounds: [41.8984, 12.4930, 41.9014, 12.4990], bearingDeg: -36, kind: "domus" },
  { id: "quirinal-ridge-domus", bounds: [41.8995, 12.4862, 41.9032, 12.4925], bearingDeg: -42, kind: "domus" },
  { id: "quirinal-ridge-north-domus", bounds: [41.9032, 12.4906, 41.9072, 12.4990], bearingDeg: -42, kind: "domus" },
  { id: "quirinal-valley-insulae", bounds: [41.9012, 12.4842, 41.9063, 12.4918], bearingDeg: 3, kind: "insula" },
  { id: "quirinal-west-insulae", bounds: [41.8978, 12.4838, 41.9030, 12.4868], bearingDeg: 72, kind: "insula" },
  { id: "quirinal-fortunas-domus", bounds: [41.9025, 12.4975, 41.9070, 12.5012], bearingDeg: 64, kind: "domus" },
  { id: "quirinal-patricius-domus", bounds: [41.8984, 12.4960, 41.9027, 12.5022], bearingDeg: -30, kind: "domus" },
  { id: "quirinal-agger-insulae", bounds: [41.8983, 12.5024, 41.9042, 12.5092], bearingDeg: 62, kind: "insula" },
  { id: "quirinal-camp-insulae", bounds: [41.9038, 12.5042, 41.9078, 12.5072], bearingDeg: 70, kind: "insula" },
  { id: "quirinal-nomentana-domus", bounds: [41.9072, 12.4992, 41.9090, 12.5048], bearingDeg: -24, kind: "domus" },
  { id: "quirinal-salaria-domus", bounds: [41.9073, 12.4972, 41.9106, 12.5015], bearingDeg: 10, kind: "domus" },
];

export const HOUSEHOLD_PARCELS_ESQUILINE_B: readonly HouseholdParcel[] = [
  { name: "Insula Fori Esquilini", lat: 41.89618, lon: 12.50262, wM: 22, dM: 16, bearingDeg: 14, kind: "insula", heightM: 18.6 },
  { name: "Insula Viae Tiburtinae", lat: 41.89655, lon: 12.5066, wM: 22, dM: 16, bearingDeg: 28, kind: "insula", heightM: 18.6 },
  { name: "Domus Cispia", lat: 41.8948, lon: 12.4999, wM: 28, dM: 22, bearingDeg: 4, kind: "domus", heightM: 10.2 },
  { name: "Domus Spei Veteris", lat: 41.88985, lon: 12.51475, wM: 26, dM: 20, bearingDeg: 24, kind: "domus", heightM: 10.2 },
];

/** Esquiline Part B fabric zones: insulae round the Forum Esquilinum, domus on the Cispian edge, below the gardens and
 *  in the Sessorian quarter. The horti between them stay open ground. */
export const ZONES_ESQUILINE_B: readonly Zone[] = [
  { id: "esquiline-b-forum-insulae", bounds: [41.8957, 12.5016, 41.8983, 12.5080], bearingDeg: 28, kind: "insula" },
  { id: "esquiline-b-cispius-domus", bounds: [41.8930, 12.4992, 41.8968, 12.5013], bearingDeg: 4, kind: "domus" },
  { id: "esquiline-b-merulana-domus", bounds: [41.8893, 12.4993, 41.8916, 12.5096], bearingDeg: 8, kind: "domus" },
  { id: "esquiline-b-spes-vetus-domus", bounds: [41.8916, 12.5085, 41.8934, 12.5142], bearingDeg: 24, kind: "domus" },
  { id: "esquiline-b-sessorium-domus", bounds: [41.8884, 12.5120, 41.8911, 12.5172], bearingDeg: 24, kind: "domus" },
];
