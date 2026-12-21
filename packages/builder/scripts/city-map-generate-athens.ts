// Deterministic map generator for Classical Athens (c. 400 BC) from open historical sources; the measured lines
// (walls, Eridanos, Panathenaic Way, Mint) are in athens-geography.ts, sources in docs/cities/athens/topography.md.
// Writes packages/registry/cities/athens/map.json and settles it into settled.json.
//   node --conditions=noopolis-source packages/builder/scripts/city-map-generate-athens.ts
import { countryside } from "./city-map-bake-countryside.ts";
import { readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityAreas, parseCityDefinition, projectAreas } from "@noopolis/model";
import {
  BARRIER_KINDS, BUILDING_USES, CITY_MAP_VERSION, CITY_UNIT, COVER_KINDS, FURNITURE_KINDS, MAP_QUANTUM,
  ROOF_SHAPES, WAY_BRIDGE, WAY_KINDS, encodeRun, type CityMapFile, type CoverKind, type FurnitureKind,
} from "../src/worlds/engines/street/layout/city-map-format.ts";
import { ringArea } from "../src/worlds/shared/layout/footprint-geometry.ts";
import type { Point2 } from "../src/worlds/engines/street/layout/street-path-types.ts";
import {
  addFortificationLine, boxOfRing, buildAthensTerrain, holeRing, m2u, makeRng, polyRing, populateCourtyardQuarters,
  rectRing, ringHitsBuildings, ringHitsWays, type QuarterSpec, type RawBuilding, type RawWay,
} from "./city-map-blocks-athens.ts";
import {
  ERIDANOS_COURSE, FOOTPRINT_BEARING, KOILE_ROAD, MINT, PANATHENAIC_WAY_AGORA, PANATHENAIC_WAY_SOUTH, PIRAIC_GATE,
  STOA_ZEUS, WALL_COURSE, stoaZeusFootprint, yawOfBearing, type LatLon,
} from "./athens-geography.ts";
import { athensDemGrid, bareSurface, openGroundMask, type OpenGround, type RawSurface } from "./athens-terrain.ts";
const dir = new URL("../../registry/cities/athens/", import.meta.url);
const cityDef = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", dir), "utf8")), "athens");
const projection = cityProjection(cityDef.map.origin);
const areas = projectAreas(parseCityAreas(JSON.parse(await readFile(new URL("areas.geo.json", dir), "utf8"))), projection);
const extent = areas.find((a) => a.role === "extent")!.ring;
const pt = (lat: number, lon: number): Point2 => projection.point([lat, lon]);
const line = (points: readonly LatLon[]): Point2[] => points.map(([lat, lon]) => pt(lat, lon));
const lmAt = (id: string): Point2 => areas.find((a) => a.role === "landmark" && a.id === id)!.at;
const buildings: RawBuilding[] = [];
const water: Point2[][][] = [];
const canals: { name?: string; points: Point2[] }[] = [];
const cover: { kind: CoverKind; name?: string; rings: Point2[][] }[] = [];
const ways: RawWay[] = [];
const trees: Point2[] = [];
const furniture: { kind: FurnitureKind; at: Point2 }[] = [];
const barriers: { kind: "wall" | "fence" | "kerb" | "railing"; points: Point2[] }[] = [];

// 1. Eridanos stream channel from the east wall past Monastiraki, north of the Agora, out through the Sacred Gate.
const eridanosLine = line(ERIDANOS_COURSE);
canals.push({ name: "Eridanos", points: eridanosLine });
{
  const left: Point2[] = [], right: Point2[] = [], hw = m2u(3.2);
  for (let i = 0; i < eridanosLine.length; i++) {
    const a = eridanosLine[Math.max(0, i - 1)]!, b = eridanosLine[Math.min(eridanosLine.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len, p = eridanosLine[i]!;
    left.push([p[0] + nx * hw, p[1] + nz * hw]);
    right.push([p[0] - nx * hw, p[1] - nz * hw]);
  }
  const ring = [...left, ...right.reverse()];
  water.push([ringArea(ring) >= 0 ? ring : ring.reverse()]);
}

// 2. Land cover: Athenian Agora square, sanctuary slopes, Kerameikos outside the walls, hill green slopes.
const agoraSquare: Point2[] = [
  pt(37.97625, 23.72215), pt(37.97625, 23.72435), pt(37.9743, 23.72435), pt(37.9743, 23.72215),
];
cover.push({ kind: "square", name: "Athenian Agora", rings: [ringArea(agoraSquare) >= 0 ? agoraSquare : agoraSquare.reverse()] });
const hillGreens: readonly [Point2, number, number, number, CoverKind][] = [
  [pt(37.9715, 23.7263), m2u(175), m2u(96), -0.08, "trees"],
  [pt(37.9724, 23.7234), m2u(72), m2u(48), -0.15, "grass"],
  [pt(37.9717, 23.7194), m2u(84), m2u(62), 0.35, "grass"],
  [pt(37.9733, 23.7181), m2u(62), m2u(46), 0.1, "trees"],
  [pt(37.9688, 23.7212), m2u(96), m2u(72), -0.2, "trees"],
  [pt(37.9756, 23.7214), m2u(44), m2u(32), 0, "garden"],
  [pt(37.9791, 23.7172), m2u(92), m2u(58), 0.2, "trees"],
];
for (const [c, rx, rz, yaw, kind] of hillGreens) cover.push({ kind, rings: [polyRing(c[0], c[1], rx, rz, 14, yaw)] });

// 3. Connected road network (shared junction points ensure 100% single connected graph).
const J = {
  dromosOut: pt(37.9797, 23.7178),
  dipylon: pt(37.9786, 23.719),
  kerameikosMid: pt(37.9776, 23.7202),
  agoraNW: pt(37.97633, 23.72228), // between the Royal Stoa and the Stoa Poikile, where the Way entered the square
  agoraNorthWay: pt(37.97615, 23.72276), // on the Panathenaic Way south of the Stoa Poikile
  agoraNorth: pt(37.9762, 23.7232),
  agoraSW: pt(37.97445, 23.72225),
  agoraSE: pt(37.9744, 23.72425),
  panathSlope: pt(...PANATHENAIC_WAY_SOUTH[1]!),
  acropolisFoot: pt(37.97185, 23.72465),
  sacredOut: pt(37.9788, 23.7162),
  sacredGate: pt(37.97818, 23.7184),
  sacredJoin: pt(37.9776, 23.7195),
  kolonosWest: pt(37.9756, 23.72185),
  marbleNorth: pt(37.9736, 23.7218),
  marbleMid: pt(37.9726, 23.7212),
  pnyxFoot: pt(37.9721, 23.7202),
  peiraicGate: pt(...PIRAIC_GATE),
  kydNorth: pt(37.976, 23.7262),
  kydEast: pt(37.9744, 23.7278),
  tripodsNorth: pt(37.9732, 23.7288),
  tripodsSouth: pt(37.9708, 23.7289),
  theatreFront: pt(37.9698, 23.7277),
  southSlopeMid: pt(37.9698, 23.7252),
  kollytosMid: pt(37.9707, 23.7232),
  kollytosWest: pt(37.9713, 23.7216),
  northKyd: pt(37.9772, 23.7246),
  acharnianOut: pt(37.9796, 23.7254),
};
const addWay = (kind: RawWay["kind"], name: string | undefined, widthM: number, points: Point2[], bridge = false): void => {
  ways.push({ kind, ...(name && { name }), widthM, ...(bridge && { bridge }), points });
};

// Panathenaic Way (principal processional spine from Dipylon through Agora to Acropolis western ramp).
addWay("main", "Panathenaic Way", 10, [J.dromosOut, J.dipylon, J.kerameikosMid, J.agoraNW, J.agoraNorthWay, ...line(PANATHENAIC_WAY_AGORA),
  J.agoraSE, pt(...PANATHENAIC_WAY_SOUTH[0]!), J.panathSlope, J.acropolisFoot]);
addWay("main", "Sacred Way", 7, [J.sacredOut, J.sacredGate, J.sacredJoin, J.kerameikosMid]); // through the Sacred Gate
// West Agora & Kolonos street.
addWay("street", "West Agora Street", 6.2, [J.agoraNW, pt(37.97625, 23.72195), J.kolonosWest, pt(37.97487, 23.72222), J.agoraSW]);
addWay("footway", "Kolonos Ascent", 3.6, [J.kolonosWest, pt(37.9756, 23.72164)]); // to the temple's east steps
// North & South Agora perimeters.
addWay("street", "North Agora Street", 6.0, [J.agoraNorthWay, J.agoraNorth, J.kydNorth]);
addWay("street", "South Agora Street", 6.2, [J.agoraSW, J.agoraSE, J.kydEast]);
// Street of the Marble Workers on into Koile, and the Peiraic road out through the Piraic Gate.
addWay("main", "Street of the Marble Workers", 6.5, [J.agoraSW, J.marbleNorth, J.marbleMid, J.kollytosWest]);
addWay("main", "Peiraic Road", 6.8, [J.marbleNorth, pt(37.9746, 23.7204), pt(37.97523, 23.71836), J.peiraicGate, pt(37.97598, 23.7154)]);
addWay("street", "Koile Road", 5.2, [J.kollytosWest, ...line(KOILE_ROAD)]);
// Pnyx Assembly Way & Areopagus Ascent.
addWay("pedestrian", "Pnyx Way", 5.2, [J.marbleMid, J.pnyxFoot, pt(37.97185, 23.7198)]);
addWay("footway", "Areopagus Ascent", 3.4, [J.panathSlope, pt(37.97265, 23.7236), J.marbleMid]);
// Street of the Tripods & Kydathenaion residential arteries.
addWay("street", "Kydathenaion Road", 5.6, [J.agoraSE, pt(37.975, 23.7262), J.kydNorth, J.northKyd, J.acharnianOut]);
addWay("street", "Street of the Tripods", 5.8, [J.kydNorth, J.kydEast, J.tripodsNorth, J.tripodsSouth, J.theatreFront]);
addWay("street", "South Slope Road", 5.4, [J.theatreFront, J.southSlopeMid, J.kollytosMid, J.kollytosWest]);
addWay("street", "Melite Lane", 4.6, [J.agoraSW, pt(37.9746, 23.7204), pt(37.9738, 23.7196)]);
addWay("street", "Koile Lane", 4.4, [pt(37.9746, 23.7204), pt(37.9756, 23.7192), pt(37.9766, 23.7194), J.kerameikosMid]);
addWay("street", "Kollytos Lane", 4.6, [J.panathSlope, pt(37.9718, 23.7239), J.kollytosMid]);
addWay("street", "Kydathenaion Cross Lane", 4.4, [pt(37.975, 23.7262), pt(37.9752, 23.7286), J.kydEast]);
addWay("street", "Acropolis East Lane", 4.4, [J.kydNorth, pt(37.9772, 23.7278), pt(37.9752, 23.7286)]);
addWay("street", "Kerameikos Potters Street", 4.8, [J.kerameikosMid, pt(37.9774, 23.7224), J.northKyd, J.agoraNorth]);
addWay("footway", "Acropolis North Walk", 3.6, [J.acropolisFoot, pt(37.9724, 23.7254), pt(37.9728, 23.7276), J.tripodsNorth]);
addWay("steps", "Propylaia Ramp", 4.4, [J.acropolisFoot, pt(37.97175, 23.725)]);

// 4. Bespoke Classical Athens landmarks (c. 400 BC) at exact WGS84 coordinates & historical proportions.
const addLandmark = (
  name: string,
  at: Point2,
  wM: number,
  dM: number,
  heightM: number,
  use: RawBuilding["use"],
  roof: RawBuilding["roof"],
  yaw = 0,
  baseM = 0,
  rings?: Point2[][],
): void => {
  buildings.push({
    name,
    rings: rings ?? [rectRing(at[0], at[1], m2u(wM), m2u(dM), yaw)],
    use,
    roof,
    heightM,
    ...(baseM > 0 && { baseM }),
  });
};

// Acropolis rock plateau crowns the real Copernicus DEM massif (141-156 m ASL, ~70 m sheer cliff above slopes).
// Parthenon, Erechtheion and Propylaia rest directly on the real DEM summit (`baseM = 0` relative to terrain).
const acropC = lmAt("acropolis-rock");
const acropRing: Point2[] = [
  pt(37.9719, 23.72505), pt(37.97225, 23.7256), pt(37.9723, 23.7272), pt(37.97205, 23.72805),
  pt(37.9713, 23.7281), pt(37.97095, 23.72715), pt(37.9710, 23.72565), pt(37.97135, 23.72505),
];
addLandmark("Acropolis", acropC, 270, 128, 0.4, "civic", "flat", 0, 0,
  [ringArea(acropRing) >= 0 ? acropRing : acropRing.reverse()]);
addLandmark("Parthenon", lmAt("parthenon"), 69.5, 30.9, 18.8, "church", "gabled", -0.21, 0);
addLandmark("Erechtheion", lmAt("erechtheion"), 25.0, 16.5, 11.2, "church", "gabled", -0.05, 0);
addLandmark("Propylaia", lmAt("propylaia"), 25.0, 21.0, 13.8, "civic", "gabled", 0.08, 0);

// South slope monuments.
addLandmark("Theatre of Dionysos", lmAt("theatre-dionysos"), 62, 52, 11.5, "civic", "flat", 0.04);
addLandmark("Odeion of Pericles", lmAt("odeion-pericles"), 54, 52, 13.5, "civic", "pyramidal", 0.04);

// Agora & Kolonos Agoraios monuments (c. 400 BC phase only).
addLandmark("Temple of Hephaistos", lmAt("hephaisteion"), 31.8, 13.7, 13.8, "church", "gabled", yawOfBearing(FOOTPRINT_BEARING.hephaisteion));
addLandmark("Royal Stoa", lmAt("royal-stoa"), 18.0, 9.2, 7.6, "civic", "gabled", yawOfBearing(FOOTPRINT_BEARING.royalStoa));
const zeusRing = stoaZeusFootprint(pt, m2u);
addLandmark("Stoa of Zeus Eleutherios", lmAt("stoa-zeus"), STOA_ZEUS.lengthM, STOA_ZEUS.mainDepthM + STOA_ZEUS.wingProjectionM, 7.8, "civic", "gabled", yawOfBearing(STOA_ZEUS.bearing), 0, [ringArea(zeusRing) >= 0 ? zeusRing : zeusRing.reverse()]);
addLandmark("New Bouleuterion", lmAt("new-bouleuterion"), 22.5, 17.5, 10.2, "civic", "gabled", yawOfBearing(FOOTPRINT_BEARING.bouleuterion));
addLandmark("Tholos", lmAt("tholos"), 18.0, 18.0, 10.8, "civic", "round", 0, 0,
  [polyRing(lmAt("tholos")[0], lmAt("tholos")[1], m2u(9.1), m2u(9.1), 16)]);
addLandmark("Stoa Poikile", lmAt("stoa-poikile"), 46.0, 12.6, 8.8, "civic", "gabled", -0.14);
addLandmark("South Stoa I", lmAt("south-stoa-i"), 78.0, 14.8, 8.4, "civic", "gabled", 0.06);
addLandmark("Southeast Fountain House", lmAt("enneakrounos"), 18.2, 9.4, 7.0, "civic", "gabled", 0.04);

// Agora civic & sacred monuments (Heliaia open-air lawcourt, Mint, Altar of the Twelve Gods, Eponymous Heroes).
const heliaiaAt = lmAt("heliaia");
buildings.push({ name: "Heliaia", rings: [rectRing(heliaiaAt[0], heliaiaAt[1], m2u(26), m2u(22), 0.05)], use: "civic", roof: "flat", heightM: 5.4 });
const mintAt = pt(...MINT.at), mintW = m2u(MINT.eastWestM), mintD = m2u(MINT.northSouthM);
buildings.push({ name: "Athenian Mint", rings: [rectRing(mintAt[0], mintAt[1], mintW, mintD, 0.04), holeRing(mintAt[0], mintAt[1], mintW * 0.5, mintD * 0.5, 0.04)], use: "works", roof: "hipped", heightM: 6.8 });
const altar12 = lmAt("altar-twelve-gods");
buildings.push({ name: "Altar of the Twelve Gods", rings: [rectRing(altar12[0], altar12[1], m2u(10.2), m2u(9.6), -0.05)], use: "church", roof: "flat", heightM: 3.2 });
const eponymous = pt(37.97505, 23.72245);
buildings.push({ name: "Monument of the Eponymous Heroes", rings: [rectRing(eponymous[0], eponymous[1], m2u(16.6), m2u(3.6), Math.PI / 2 - 0.04)], use: "civic", roof: "flat", heightM: 3.4 });

// Hills & Assembly sitting on their real Copernicus DEM hillsides: Pnyx, Areopagus, Hill of the Nymphs, Mouseion.
addLandmark("Pnyx Assembly", lmAt("pnyx"), 96, 62, 8.5, "civic", "flat", 0.42, 0,
  [polyRing(lmAt("pnyx")[0], lmAt("pnyx")[1], m2u(48), m2u(32), 14, 0.42)]);
addLandmark("Areopagus", lmAt("areopagus"), 86, 52, 4.5, "civic", "flat", -0.18, 0,
  [polyRing(lmAt("areopagus")[0], lmAt("areopagus")[1], m2u(43), m2u(26), 12, -0.18)]);
addLandmark("Mouseion Hill", lmAt("mouseion-hill"), 98, 70, 3.6, "ruin", "flat", -0.2, 0,
  [polyRing(lmAt("mouseion-hill")[0], lmAt("mouseion-hill")[1], m2u(49), m2u(35), 12, -0.2)]);
addLandmark("Hill of the Nymphs", lmAt("nymphs-hill"), 64, 46, 3.2, "ruin", "flat", 0.1, 0,
  [polyRing(lmAt("nymphs-hill")[0], lmAt("nymphs-hill")[1], m2u(32), m2u(23), 12, 0.1)]);

// Kerameikos & Gates: Dipylon Gate, Sacred Gate, Pompeion, City Palaistra.
addLandmark("Dipylon Gate", lmAt("dipylon-gate"), 36, 26, 12.0, "civic", "flat", 0.65);
addLandmark("Sacred Gate", lmAt("sacred-gate"), 22, 16, 10.5, "civic", "flat", 0.62);
addLandmark("Pompeion", lmAt("pompeion"), 40, 26, 8.6, "civic", "hipped", 0.64, 0,
  [rectRing(lmAt("pompeion")[0], lmAt("pompeion")[1], m2u(40), m2u(26), 0.64),
    holeRing(lmAt("pompeion")[0], lmAt("pompeion")[1], m2u(24), m2u(14), 0.64)]);
addLandmark("City Palaistra", lmAt("palaistra"), 34, 32, 7.6, "civic", "hipped", 0.08, 0,
  [rectRing(lmAt("palaistra")[0], lmAt("palaistra")[1], m2u(34), m2u(32), 0.08),
    holeRing(lmAt("palaistra")[0], lmAt("palaistra")[1], m2u(20), m2u(18), 0.08)]);

// Named artisan workshops anchored by the society.
const namedWorkshops: readonly [string, Point2, number, number, number][] = [
  ["Kerameikos Pottery Workshop", pt(37.9772, 23.7212), 16, 14, 0.12],
  ["Melite Marble Workshop", pt(37.9732, 23.7214), 16, 14, -0.06],
  ["Kolonos Bronze Foundry", pt(37.9751, 23.721), 15, 13, 0.04],
];
for (const [name, at, wM, dM, yaw] of namedWorkshops) {
  buildings.push({
    name,
    rings: [rectRing(at[0], at[1], m2u(wM), m2u(dM), yaw), holeRing(at[0], at[1], m2u(wM * 0.4), m2u(dM * 0.4), yaw)],
    use: "works",
    roof: "hipped",
    heightM: 6.2,
  });
}

// 5. The Themistoklean wall where it crosses the map: north-west only (Theocharaki 2011). The Long Walls met it
// west of the map, and its south and east stretches lie outside the map.
const wallCourse = line(WALL_COURSE);
addFortificationLine(buildings, wallCourse, ways, { towerEvery: 22 });
barriers.push({ kind: "wall", points: wallCourse });

// 6. Residential blocks of Classical Athenian courtyard houses (oikoi) & workshops (ergasteria).
const rng = makeRng(400_0403);
const forbidden: Point2[][] = [
  agoraSquare,
  water[0]![0]!,
  polyRing(acropC[0], acropC[1], m2u(155), m2u(82), 14, -0.05),
  polyRing(lmAt("pnyx")[0], lmAt("pnyx")[1], m2u(55), m2u(38), 12, 0.42),
  polyRing(lmAt("areopagus")[0], lmAt("areopagus")[1], m2u(48), m2u(32), 12, -0.18),
  polyRing(lmAt("mouseion-hill")[0], lmAt("mouseion-hill")[1], m2u(56), m2u(42), 12, -0.2),
  polyRing(lmAt("nymphs-hill")[0], lmAt("nymphs-hill")[1], m2u(38), m2u(28), 12, 0.1),
];
const box = (latS: number, lonW: number, latN: number, lonE: number): [number, number, number, number] => {
  const [x0, z1] = pt(latS, lonW), [x1, z0] = pt(latN, lonE);
  return [Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1)];
};
const quarters: QuarterSpec[] = [
  { id: "kydathenaion-north", bounds: box(37.9736, 23.725, 37.9782, 23.7302), yaw: 0.06, courtyardChance: 0.72, workshopChance: 0.12, density: 0.88 },
  { id: "kydathenaion-east", bounds: box(37.9708, 23.7285, 37.9738, 23.7306), yaw: -0.04, courtyardChance: 0.68, workshopChance: 0.15, density: 0.82 },
  { id: "melite", bounds: box(37.972, 23.7192, 37.9752, 23.7218), yaw: -0.08, courtyardChance: 0.65, workshopChance: 0.25, density: 0.84 },
  { id: "kollytos", bounds: box(37.9694, 23.7218, 37.9716, 23.7262), yaw: 0.05, courtyardChance: 0.66, workshopChance: 0.18, density: 0.8 },
  { id: "kerameikos-inner", bounds: box(37.9762, 23.7192, 37.9788, 23.7248), yaw: 0.12, courtyardChance: 0.52, workshopChance: 0.36, density: 0.8 },
  { id: "koile-west", bounds: box(37.9742, 23.7178, 37.9768, 23.7208), yaw: -0.1, courtyardChance: 0.58, workshopChance: 0.28, density: 0.76 },
];
populateCourtyardQuarters(buildings, trees, ways, forbidden, quarters, rng);

// 7. Kimon's plane trees lining the Agora edges (keeping the central square & Panathenaic Way open),
// plus olive and cypress groves on the hills, sanctuaries & Kerameikos cemetery road.
const agoraPerimeterTrees: readonly Point2[] = [
  // North edge below Stoa Poikile & flanking the Altar of the Twelve Gods.
  pt(37.97612, 23.72315), pt(37.97614, 23.72348), pt(37.97612, 23.72382), pt(37.97608, 23.72415),
  // East edge framing the open Agora square.
  pt(37.97585, 23.72422), pt(37.97555, 23.72424), pt(37.97524, 23.72424), pt(37.97494, 23.72422), pt(37.97466, 23.7242),
  // South edge along South Stoa I & Heliaia, keeping the square center open.
  pt(37.97442, 23.72282), pt(37.97442, 23.72322), pt(37.97442, 23.72362),
  // West edge beside Stoa of Zeus Eleutherios & Royal Stoa.
  pt(37.97588, 23.72235), pt(37.97542, 23.72235), pt(37.97475, 23.72232),
];
for (const p of agoraPerimeterTrees) {
  const probe = rectRing(p[0], p[1], 1.1, 1.1);
  if (!ringHitsWays(probe, ways, 0.45) && !ringHitsBuildings(probe, buildings, 0.25)) trees.push(p);
}

const treeClusters: readonly [Point2, number, number][] = [
  [pt(37.9726, 23.7255), 26, 22], // Acropolis north slope
  [pt(37.9704, 23.726), 28, 20],  // Acropolis south slope
  [pt(37.9724, 23.7234), 22, 14], // Areopagus flanks
  [pt(37.9717, 23.7194), 32, 18], // Pnyx hillside
  [pt(37.9733, 23.7181), 24, 22], // Hill of the Nymphs
  [pt(37.9688, 23.7212), 36, 30], // Mouseion hill
  [pt(37.9791, 23.7174), 34, 28], // Outer Kerameikos & Dromos to Academy
  [pt(37.9756, 23.7214), 18, 12], // Kolonos Agoraios grove around Hephaisteion
];
for (const [c, rad, count] of treeClusters) {
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * rad;
    const p: Point2 = [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r];
    const probe = rectRing(p[0], p[1], 1.2, 1.2);
    if (ringHitsWays(probe, ways, 0.5) || ringHitsBuildings(probe, buildings, 0.3)) continue;
    trees.push(p);
  }
}

// 8. Classical oil lamps / torches along the Panathenaic Way, Agora stoas, gates and Pnyx approach.
for (const way of ways) {
  if (way.kind !== "main" && way.kind !== "street") continue;
  for (let i = 0; i + 1 < way.points.length; i++) {
    const a = way.points[i]!, b = way.points[i + 1]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / (len || 1), dz = (b[1] - a[1]) / (len || 1);
    const nx = -dz, nz = dx, off = m2u(way.widthM ?? 5.5) / 2 + 0.55;
    const steps = Math.max(1, Math.floor(len / 18));
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps, side = k % 2 ? 1 : -1;
      const at: Point2 = [a[0] + (b[0] - a[0]) * t + nx * off * side, a[1] + (b[1] - a[1]) * t + nz * off * side];
      furniture.push({ kind: "lamp", at });
    }
  }
}
// Stone horoi (boundary markers) & Agora benches.
for (const p of [pt(37.9746, 23.7224), pt(37.9758, 23.7224), pt(37.976, 23.7239), pt(37.9746, 23.7239)])
  furniture.push({ kind: "bollard", at: p });
for (const p of [pt(37.9756, 23.7225), pt(37.975, 23.7225), pt(37.9745, 23.7232), pt(37.9761, 23.723)])
  furniture.push({ kind: "bench", at: p });

// 9. Encode into CityMapFile v2 format.
const ATTRIBUTION = "Classical Athens (c. 400 BC) terrain produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30; walls after Theocharaki 2011, ASCSA Agora Excavations, YSMA Acropolis Studies, DAI Kerameikos & OpenStreetMap contributors (ODbL)";
const names: string[] = [];
const nameId = (text?: string): number => {
  if (!text) return -1;
  const idx = names.indexOf(text);
  if (idx >= 0) return idx;
  names.push(text);
  return names.length - 1;
};

const rawBounds = boxOfRing(extent).map((v) => Math.round(v * MAP_QUANTUM) / MAP_QUANTUM);
const bounds: [number, number, number, number] = [rawBounds[0]!, rawBounds[1]!, rawBounds[2]!, rawBounds[3]!];
const surface = JSON.parse(await readFile(new URL("./athens-copernicus-30m.json", import.meta.url), "utf8")) as RawSurface;
const openGround = JSON.parse(await readFile(new URL("./athens-open-ground.json", import.meta.url), "utf8")) as OpenGround;
const bare = bareSurface(surface, openGroundMask(surface, openGround, projection.project, CITY_UNIT));
const demRaw = athensDemGrid(bare, surface, bounds, projection.unproject);
const terrain = buildAthensTerrain(demRaw, bounds, cityDef.terrain?.plateaus ?? [], (ll) => projection.point(ll));

const bRings: number[] = [], bUse: number[] = [], bRoof: number[] = [], bHeight: number[] = [], bBase: number[] = [], bYear: number[] = [], bNamed: number[] = [];
buildings.forEach((b, idx) => {
  bRings.push(b.rings.length);
  for (const ring of b.rings) encodeRun(ring, bRings);
  bUse.push(BUILDING_USES.indexOf(b.use));
  bRoof.push(ROOF_SHAPES.indexOf(b.roof));
  const baseM = terrain.buildingBaseM(b.rings[0] ?? []) + (b.baseM ?? 0);
  bHeight.push(Math.round((baseM + b.heightM) * 10));
  bBase.push(Math.round(baseM * 10));
  bYear.push(0);
  if (b.name) bNamed.push(idx, nameId(b.name));
});

const wRings: number[] = [];
for (const group of water) {
  wRings.push(group.length);
  for (const ring of group) encodeRun(ring, wRings);
}
const cKind: number[] = [], cName: number[] = [], cRings: number[] = [];
for (const c of cover) { cKind.push(COVER_KINDS.indexOf(c.kind)); cName.push(nameId(c.name)); cRings.push(c.rings.length); for (const r of c.rings) encodeRun(r, cRings); }
const canalName: number[] = [], canalPts: number[] = [];
for (const canal of canals) { canalName.push(nameId(canal.name)); encodeRun(canal.points, canalPts); }
const wayKind: number[] = [], wayFlags: number[] = [], wayLayer: number[] = [], wayName: number[] = [], wayWidth: number[] = [], wayLanes: number[] = [], wayPts: number[] = [];
for (const way of ways) {
  wayKind.push(WAY_KINDS.indexOf(way.kind)); wayFlags.push(way.bridge ? WAY_BRIDGE : 0); wayLayer.push(0);
  wayName.push(nameId(way.name)); wayWidth.push(Math.round((way.widthM ?? 4.5) * 10)); wayLanes.push(0); encodeRun(way.points, wayPts);
}
const treePts: number[] = [], fKind: number[] = [], fPts: number[] = [], barKind: number[] = [], barPts: number[] = [], outlinePts: number[] = [];
encodeRun(trees, treePts);
for (const item of furniture) fKind.push(FURNITURE_KINDS.indexOf(item.kind));
encodeRun(furniture.map((f) => f.at), fPts);
for (const bar of barriers) { barKind.push(BARRIER_KINDS.indexOf(bar.kind)); encodeRun(bar.points, barPts); }
encodeRun(extent, outlinePts);

const file: CityMapFile = {
  version: CITY_MAP_VERSION,
  attribution: ATTRIBUTION,
  unit: CITY_UNIT, origin: cityDef.map.origin, outline: outlinePts, bounds, names,
  buildings: { rings: bRings, use: bUse, roof: bRoof, height: bHeight, base: bBase, year: bYear, named: bNamed, outline: [], partOf: [] },
  water: { rings: wRings }, cover: { kind: cKind, name: cName, rings: cRings }, canals: { name: canalName, points: canalPts },
  ways: { kind: wayKind, flags: wayFlags, layer: wayLayer, name: wayName, width: wayWidth, lanes: wayLanes, points: wayPts },
  rails: { kind: [], flags: [], points: [] }, trees: treePts, stops: { kind: [], name: [], points: [] },
  furniture: { kind: fKind, points: fPts }, barriers: { kind: barKind, points: barPts },
  horizon: await countryside("athens", 44),
  terrain: terrain.encoded,
};

const outPath = new URL("map.json", dir), json = JSON.stringify(file);
await writeFile(outPath, json);
console.log(`Wrote ${outPath.pathname}: ${(json.length / 1024).toFixed(1)} KB, ${buildings.length} buildings, ${ways.length} ways, ${trees.length} trees.`);

const { cityMapSettlement } = await import("../src/worlds/engines/street/layout/city-map-settled-bake.ts");
const settled = cityMapSettlement("athens", { map: file, settled: { buildings: 0, ringData: 0, changes: [] } });
const settledPath = new URL("settled.json", dir);
await writeFile(settledPath, JSON.stringify(settled));
console.log(`Wrote ${settledPath.pathname}: ${settled.changes.length} settlement changes.`);
