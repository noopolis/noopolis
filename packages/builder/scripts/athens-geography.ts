// Measured historical geography of Classical Athens (c. 400 BC), as [latitude, longitude] in WGS84.
// The generator draws from these lines and city-map-bake-athens-geography.test.ts checks the baked map against them.
// Sources, methods and confidence: docs/cities/athens/topography.md.

export type LatLon = readonly [number, number];

/** The Themistoklean circuit (479/8 BC) where it crosses the map, north edge to west edge, through the Dipylon
 *  and the Sacred Gate. Digitised from Theocharaki 2011 (Hesperia 80, Fig. 1, EGSA87 grid, red line) and checked
 *  against the OpenStreetMap remains at Irakleidon and Erysichthonos (within 8 m). Within the map the wall runs
 *  only in the north-west; the south (Hill of the Muses) and east (Syntagma) stretches lie outside it. */
export const WALL_COURSE: readonly LatLon[] = [
  [37.98001, 23.72276], [37.97984, 23.72258], [37.97946, 23.72183], [37.97938, 23.72156], [37.97933, 23.72113],
  [37.97923, 23.72038], [37.97912, 23.71952],
  [37.97854, 23.71899], // Dipylon (OSM node 6222942407)
  [37.97818, 23.7184], // Sacred Gate (OSM node 7721233555)
  [37.9779, 23.71808], [37.97771, 23.71782], [37.97718, 23.71691], [37.97686, 23.71667], [37.97646, 23.71645],
  [37.97625, 23.71637], [37.97613, 23.71621], [37.97596, 23.71611], [37.97566, 23.71603], [37.97545, 23.71606],
  [37.97503, 23.71611], [37.97457, 23.71622], // Avanton 6 (Th97)
  [37.97411, 23.71703], [37.97362, 23.71778], // north-west spur of the Hill of the Nymphs
  [37.97302, 23.71708], [37.97268, 23.71655], [37.97238, 23.71601], [37.97209, 23.71548],
];

/** The Piraic Gate, Irakleidon 50 (Theocharaki Th108); the road to Piraeus left the city here. */
export const PIRAIC_GATE: LatLon = [37.97591, 23.71609];

/** The road through Koile between the Pnyx and the Hill of the Muses, as excavated (OSM way 377040603), west to the
 *  map edge. Its link up the valley to the Street of the Marble Workers is a straight-line inference. */
export const KOILE_ROAD: readonly LatLon[] = [
  [37.96986, 23.71926], [37.96975, 23.7187], [37.96953, 23.71799], [37.96934, 23.71767], [37.96894, 23.71736],
  [37.96863, 23.71678], [37.96836, 23.71616], [37.96803, 23.71539],
];

/** The Eridanos, east to west. It enters the city at Theocharaki Th44 (east of the map), passes the vaulted bed in
 *  Monastiraki station (OSM ways 483657289 and 790729006), runs north of the Agora and leaves through the Sacred Gate
 *  along its open bed in the Kerameikos (OSM ways 217230510, 217230509, 62955576). Points between the two measured
 *  stretches are straight-line inference. */
export const ERIDANOS_COURSE: readonly LatLon[] = [
  [37.9751, 23.732], [37.97615, 23.72597], [37.9768, 23.7224], [37.9778, 23.7206], [37.97787, 23.71897],
  [37.97809, 23.71868], [37.97818, 23.71847], [37.97848, 23.71784], [37.97871, 23.71753], [37.9791, 23.71729],
  [37.97962, 23.7155],
];
/** The measured stretches of the Eridanos the course must pass within a few metres of. */
export const ERIDANOS_MEASURED: readonly LatLon[] = [[37.97615, 23.72597], [37.97818, 23.71847], [37.97871, 23.71753]];

/** The excavated Panathenaic Way across the Agora square, north-west to south-east (OSM way 218660583, the path laid
 *  on the excavated road), then east of the Mint to the Eleusinion (Camp and Kroll 2001: the Way ran east of the Mint). */
export const PANATHENAIC_WAY_AGORA: readonly LatLon[] = [[37.97597, 23.72324], [37.97543, 23.72341], [37.97472, 23.72388]];
export const PANATHENAIC_WAY_SOUTH: readonly LatLon[] = [[37.974, 23.7245], [37.9733, 23.7245]];

/** The Mint: 27.20 m north-south by 28.90 m east-west, just east of the Southeast Fountain House
 *  (Camp and Kroll 2001, Hesperia 70, p. 130); built between the 410s and c. 400 BC. */
export const MINT = { at: [37.974, 23.72408] as LatLon, eastWestM: 28.9, northSouthM: 27.2 };

/** Stoa of Zeus Eleutherios (c. 430-420 BC): Pi-shaped stylobate from Thompson 1937 (Hesperia 6, pp. 31-38) and
 *  Agora XIV (1972, pp. 96-103); back wall midpoint and bearing from OSM way 145662912 (excluding the Roman annex). */
export const STOA_ZEUS = {
  backWallMid: [37.975851, 23.722097] as LatLon,
  lengthM: 43.56,
  mainDepthM: 10.73,
  wingWidthM: 10.6,
  wingProjectionM: 5.86,
  bearing: 11.4,
} as const;

/** 8-vertex Pi-shaped Classical stylobate ring for the Stoa of Zeus Eleutherios (excluding the Roman rear annex). */
export function stoaZeusFootprint(
  project: (lat: number, lon: number) => [number, number],
  toUnits: (m: number) => number,
): [number, number][] {
  const [bx, bz] = project(...STOA_ZEUS.backWallMid);
  const brg = (STOA_ZEUS.bearing * Math.PI) / 180;
  const ux = Math.sin(brg), uz = -Math.cos(brg), vx = Math.cos(brg), vz = Math.sin(brg);
  const hl = toUnits(STOA_ZEUS.lengthM) / 2, dm = toUnits(STOA_ZEUS.mainDepthM), ww = toUnits(STOA_ZEUS.wingWidthM);
  const dt = toUnits(STOA_ZEUS.mainDepthM + STOA_ZEUS.wingProjectionM);
  const p = (s: number, t: number): [number, number] => [bx + ux * s + vx * t, bz + uz * s + vz * t];
  return [p(-hl, 0), p(-hl, dt), p(-hl + ww, dt), p(-hl + ww, dm), p(hl - ww, dm), p(hl - ww, dt), p(hl, dt), p(hl, 0)];
}

/** Long-axis compass bearings (degrees) of excavated footprints traced in OpenStreetMap, where the map uses them. */
export const FOOTPRINT_BEARING = { hephaisteion: 100.6, stoaZeus: STOA_ZEUS.bearing, royalStoa: 22.0, bouleuterion: 9.7 } as const;

/** A footprint's yaw (radians in the map's x east, z south frame) whose long axis has a compass bearing. */
export const yawOfBearing = (degrees: number): number => ((degrees - 90) * Math.PI) / 180;

/** Excavated centres of named landmarks (OpenStreetMap footprints traced on imagery, about 5 m) and the farthest the
 *  baked building's centre may sit from them in metres. */
export const LANDMARK_CENTRES: readonly { name: string; at: LatLon; reachM: number }[] = [
  { name: "Parthenon", at: [37.9715, 23.72662], reachM: 10 },
  { name: "Erechtheion", at: [37.97211, 23.72645], reachM: 12 },
  { name: "Temple of Hephaistos", at: [37.9756, 23.72141], reachM: 8 },
  { name: "Tholos", at: [37.97487, 23.72194], reachM: 10 },
  { name: "Royal Stoa", at: [37.97612, 23.72235], reachM: 4 },
  // Pi-shaped Classical stylobate (Thompson 1937; Agora XIV) with back wall on OSM way 145662912, excluding the Roman annex.
  { name: "Stoa of Zeus Eleutherios", at: [37.97584, 23.72218], reachM: 4 },
  { name: "Altar of the Twelve Gods", at: [37.97572, 23.72273], reachM: 4 },
  { name: "New Bouleuterion", at: [37.97514, 23.72182], reachM: 10 },
  { name: "South Stoa I", at: [37.97408, 23.72333], reachM: 22 },
  { name: "Southeast Fountain House", at: [37.97398, 23.72379], reachM: 6 },
  { name: "Athenian Mint", at: [37.97394, 23.724], reachM: 12 },
  { name: "Dipylon Gate", at: [37.97854, 23.71898], reachM: 8 },
  { name: "Sacred Gate", at: [37.97818, 23.71835], reachM: 8 },
  { name: "Pompeion", at: [37.9782, 23.71892], reachM: 30 },
  { name: "Theatre of Dionysos", at: [37.97061, 23.72768], reachM: 30 },
  { name: "Odeion of Pericles", at: [37.97042, 23.7287], reachM: 15 },
];
