// Attested AD 320 Imperial Rome monuments, water (Tiber & Tiber Island), plazas, gardens and major road corridors.
// All centres are WGS84 [lat, lon] projected via cityProjection at CITY_UNIT = 2.4 m/unit; dimensions follow
// published archaeological surveys (Forma Urbis Romae, Lanciani, LTUR, Digital Augustan Rome; docs/cities/rome/sources.md).
import type { CityProjection } from "@noopolis/model";
import { CITY_UNIT, WAY_BRIDGE, type BuildingUse, type CoverKind, type RoofShape, type WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { signedArea, type P } from "./city-map-geometry.ts";

export interface RawBuilding {
  rings: P[][];
  use: BuildingUse;
  roof: RoofShape;
  heightM: number;
  baseM?: number;
  year?: number;
  name?: string;
}

export interface RawCover {
  kind: CoverKind;
  name?: string;
  rings: P[][];
}

export interface RawWay {
  kind: WayKind;
  flags?: number;
  name?: string;
  widthM?: number;
  points: P[];
}

export const metres = (m: number): number => m / CITY_UNIT;
export const ccw = (pts: P[], outer = true): P[] => (signedArea(pts) > 0) === outer ? pts : [...pts].reverse();

/** Rotated rectangle in scene units centred at (cx, cz), width wM along bearingDeg (deg CW from East), depth dM. */
export function rectRing(cx: number, cz: number, wM: number, dM: number, bearingDeg = 0): P[] {
  const hw = metres(wM) / 2, hd = metres(dM) / 2, a = bearingDeg * Math.PI / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const pt = (u: number, v: number): P => [cx + u * c - v * s, cz + u * s + v * c];
  return ccw([pt(-hw, -hd), pt(hw, -hd), pt(hw, hd), pt(-hw, hd)], true);
}

/** Rotated ellipse polygon in scene units. */
export function ellipseRing(cx: number, cz: number, rxM: number, rzM: number, bearingDeg = 0, sides = 32): P[] {
  const rx = metres(rxM), rz = metres(rzM), a = bearingDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const pts: P[] = [];
  for (let i = 0; i < sides; i++) {
    const t = (i * 2 * Math.PI) / sides, u = rx * Math.cos(t), v = rz * Math.sin(t);
    pts.push([cx + u * c - v * s, cz + u * s + v * c]);
  }
  return ccw(pts, true);
}

/** Courtyard rectangle (outer CCW, inner courtyard hole CW). */
export function courtyardRings(cx: number, cz: number, wM: number, dM: number, wingM: number, bearingDeg = 0): P[][] {
  const outer = rectRing(cx, cz, wM, dM, bearingDeg);
  const inner = ccw(rectRing(cx, cz, Math.max(4, wM - wingM * 2), Math.max(4, dM - wingM * 2), bearingDeg), false);
  return [outer, inner];
}

/** Semicircle (D-shaped theatre) polygon in scene units; flat scaena on +v side, curved cavea on -v side. */
export function theatreRing(cx: number, cz: number, radiusM: number, bearingDeg = 0, sides = 18): P[] {
  const r = metres(radiusM), a = bearingDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const pt = (u: number, v: number): P => [cx + u * c - v * s, cz + u * s + v * c];
  const pts: P[] = [];
  for (let i = 0; i <= sides; i++) {
    const t = Math.PI + (Math.PI * i) / sides;
    pts.push(pt(r * Math.cos(t), r * Math.sin(t)));
  }
  pts.push(pt(r, r * 0.24), pt(-r, r * 0.24));
  return ccw(pts, true);
}

/** Stadium/circus U-shape: flat carceres end at -u, semicircular sphendone at +u. */
export function circusRing(cx: number, cz: number, lengthM: number, widthM: number, bearingDeg = 0): P[] {
  const hl = metres(lengthM) / 2, hw = metres(widthM) / 2, a = bearingDeg * Math.PI / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const pt = (u: number, v: number): P => [cx + u * c - v * s, cz + u * s + v * c];
  const straight = hl - hw;
  const pts: P[] = [];
  for (let i = 0; i <= 4; i++) pts.push(pt(-hl + (straight + hl) * (i / 4), -hw));
  for (let i = 1; i < 6; i++) {
    const t = -Math.PI / 2 + (Math.PI * i) / 6;
    pts.push(pt(straight + hw * Math.cos(t), hw * Math.sin(t)));
  }
  for (let i = 0; i <= 4; i++) pts.push(pt(straight - (straight + hl) * (i / 4), hw));
  for (let i = 1; i < 6; i++) pts.push(pt(-hl, hw - (2 * hw * i) / 6));
  return ccw(pts, true);
}

/** The Tiber river polygon with Insula Tiberina carved out as an island hole, plus navigable fairway centerline. */
export function buildTiber(proj: CityProjection): { water: P[][][]; canals: { name: string; points: P[] }[]; island: P[] } {
  const p = (lat: number, lon: number): P => proj.project(lat, lon);
  // Real S-bend of the Tiber from N of Ponte Sisto past Tiber Island, Forum Boarium and Aventine.
  const westBank: P[] = [
    p(41.8986, 12.4730), p(41.8962, 12.4736), p(41.8940, 12.4744), p(41.8920, 12.4756),
    p(41.8908, 12.4763), p(41.8897, 12.4771), p(41.8886, 12.4783), p(41.8872, 12.4788),
    p(41.8854, 12.4785), p(41.8830, 12.4774),
  ];
  const eastBank: P[] = [
    p(41.8830, 12.4789), p(41.8854, 12.4799), p(41.8872, 12.4803), p(41.8888, 12.4799),
    p(41.8902, 12.4794), p(41.8914, 12.4785), p(41.8927, 12.4773), p(41.8945, 12.4759),
    p(41.8965, 12.4749), p(41.8986, 12.4744),
  ];
  const riverOuter = ccw([...westBank, ...eastBank], true);
  // Insula Tiberina (~255 m x 65 m boat-shaped island between Pons Fabricius and Pons Cestius).
  const [ix, iz] = p(41.8906, 12.4778);
  const islandOuter = ellipseRing(ix, iz, 122, 30, 40, 16);
  const islandHole = ccw(islandOuter, false);
  const fairway: P[] = [
    p(41.8982, 12.4737), p(41.8950, 12.4748), p(41.8924, 12.4766), p(41.8911, 12.4780),
    p(41.8894, 12.4790), p(41.8872, 12.4795), p(41.8852, 12.4792), p(41.8834, 12.4781),
  ];
  return { water: [[riverOuter, islandHole]], canals: [{ name: "Tiberis", points: fairway }], island: islandOuter };
}

/** All attested AD 320 monumental buildings (landmarks + secondary temples/fora/horrea). */
export function buildMonuments(proj: CityProjection): RawBuilding[] {
  const at = (lat: number, lon: number): P => proj.project(lat, lon);
  const rect = (lat: number, lon: number, w: number, d: number, deg: number, use: BuildingUse, roof: RoofShape, heightM: number, name: string): RawBuilding => {
    const [x, z] = at(lat, lon);
    return { rings: [rectRing(x, z, w, d, deg)], use, roof, heightM, year: 320, name };
  };
  const court = (lat: number, lon: number, w: number, d: number, wing: number, deg: number, use: BuildingUse, roof: RoofShape, heightM: number, name: string): RawBuilding => {
    const [x, z] = at(lat, lon);
    return { rings: courtyardRings(x, z, w, d, wing, deg), use, roof, heightM, year: 320, name };
  };
  const [colX, colZ] = at(41.8902, 12.4922);
  const [cmX, cmZ] = at(41.8859, 12.4856);
  const [tmX, tmZ] = at(41.8919, 12.4799);
  const [vestaX, vestaZ] = at(41.89175, 12.48645);
  const [hercX, hercZ] = at(41.8886, 12.4807);

  return [
    // --- Forum Romanum & Capitoline (Regio VIII) ---
    rect(41.89295, 12.4854, 27, 18, 28, "civic", "gabled", 21, "Curia Julia"),
    rect(41.8920, 12.4848, 100, 48, 28, "civic", "gabled", 22, "Basilica Julia"),
    rect(41.89265, 12.48615, 92, 28, 28, "civic", "gabled", 22, "Basilica Aemilia"),
    rect(41.89255, 12.48415, 40, 22.5, 28, "church", "gabled", 18, "Temple of Saturn"),
    rect(41.89172, 12.48575, 48, 28, 28, "church", "gabled", 22, "Temple of Castor and Pollux"),
    { rings: [ellipseRing(vestaX, vestaZ, 8.5, 8.5, 0, 16)], use: "church", roof: "dome", heightM: 14, year: 320, name: "Temple of Vesta" },
    court(41.8915, 12.48685, 62, 34, 8, 28, "civic", "hipped", 11, "Atrium Vestae"),
    rect(41.8929, 12.4834, 73, 42, 28, "civic", "gabled", 24, "Tabularium"),
    rect(41.8921, 12.4819, 62, 53, 22, "church", "gabled", 28, "Temple of Jupiter Optimus Maximus"),
    rect(41.89375, 12.4831, 40, 24, 18, "church", "gabled", 20, "Temple of Juno Moneta"),
    // --- Imperial Fora ---
    rect(41.8958, 12.4847, 158, 54, 34, "civic", "gabled", 24, "Basilica Ulpia"),
    rect(41.89555, 12.4862, 76, 30, 34, "shop", "hipped", 19, "Mercatus Traiani"),
    rect(41.8943, 12.4869, 44, 30, -56, "church", "gabled", 24, "Temple of Mars Ultor"),
    rect(41.8940, 12.4847, 34, 20, 34, "church", "gabled", 19, "Temple of Venus Genetrix"),
    court(41.8928, 12.4876, 98, 86, 12, 32, "civic", "hipped", 15, "Templum Pacis"),
    // --- Velia & Subura civic anchors ---
    rect(41.8917, 12.4883, 100, 65, 28, "civic", "gabled", 35, "Basilica Maxentii"),
    rect(41.8908, 12.4897, 134, 90, 22, "church", "gabled", 28, "Temple of Venus and Roma"),
    court(41.8945, 12.4906, 42, 34, 9, 18, "civic", "hipped", 12, "Statio Vigilum Subura"),
    court(41.8955, 12.4922, 48, 38, 9, 12, "shop", "hipped", 11, "Macellum Suburae"),
    rect(41.8949, 12.4894, 24, 18, 18, "shop", "hipped", 13, "Fullonica Clivi Suburani"),
    rect(41.8937, 12.4888, 26, 18, 24, "shop", "hipped", 13, "Pistrinum Argileti"),
    // --- Colosseum, Oppian & Caelian Aqueduct (Regio III) ---
    { rings: [ellipseRing(colX, colZ, 94.5, 78, 12, 32)], use: "civic", roof: "flat", heightM: 48.5, year: 320, name: "Amphitheatrum Flavium" },
    court(41.8899, 12.4949, 76, 60, 14, 12, "civic", "hipped", 14, "Ludus Magnus"),
    rect(41.8920, 12.4956, 185, 135, 30, "civic", "dome", 29, "Thermae Traiani"),
    rect(41.8915, 12.4928, 92, 66, 22, "civic", "dome", 22, "Thermae Titi"),
    // Arcus Neroniani (Aqua Claudia branch running along the Caelian ridge south of Temple of Claudius toward Palatine).
    rect(41.8868, 12.4945, 520, 7.5, -4, "civic", "flat", 16.5, "Arcus Neroniani"),
    // Temple of Divus Claudius on Caelian platform south of Colosseum.
    court(41.8882, 12.4924, 112, 82, 12, -8, "church", "hipped", 18, "Templum Divi Claudii"),
    // --- Palatine, Circus Maximus, Forum Boarium & Tiber (Regio X & XI) ---
    rect(41.8888, 12.4872, 220, 150, 26, "civic", "hipped", 25, "Domus Augustana"),
    court(41.8906, 12.4856, 118, 96, 18, 26, "civic", "hipped", 20, "Domus Tiberiana"),
    rect(41.8866, 12.4894, 88, 16, 28, "civic", "flat", 24, "Septizodium"),
    { rings: [circusRing(cmX, cmZ, 590, 134, 31)], use: "civic", roof: "flat", heightM: 22, year: 320, name: "Circus Maximus" },
    { rings: [theatreRing(tmX, tmZ, 65, -24, 18)], use: "civic", roof: "flat", heightM: 32, year: 320, name: "Theatre of Marcellus" },
    court(41.8926, 12.4786, 86, 68, 11, -24, "civic", "hipped", 14, "Porticus Octaviae"),
    { rings: [ellipseRing(hercX, hercZ, 9.5, 9.5, 0, 16)], use: "church", roof: "dome", heightM: 13, year: 320, name: "Temple of Hercules Victor" },
    rect(41.8892, 12.4809, 20, 11, -18, "church", "gabled", 12, "Temple of Portunus"),
    rect(41.8874, 12.4808, 72, 34, 8, "works", "hipped", 13, "Horrea Portus Tiberini"),
    // Temple of Aesculapius on Tiber Island.
    rect(41.8904, 12.4780, 32, 18, 40, "church", "gabled", 13, "Temple of Aesculapius"),
  ];
}

/** Open civic squares, sacred groves, imperial gardens and public fountain plazas. */
export function buildCovers(proj: CityProjection): RawCover[] {
  const at = (lat: number, lon: number): P => proj.project(lat, lon);
  const sq = (lat: number, lon: number, w: number, d: number, deg: number, kind: CoverKind, name?: string): RawCover => {
    const [x, z] = at(lat, lon);
    return { kind, ...(name && { name }), rings: [rectRing(x, z, w, d, deg)] };
  };
  return [
    sq(41.8924, 12.4854, 130, 52, 28, "square", "Forum Romanum"),
    sq(41.8949, 12.4855, 118, 86, 34, "square", "Forum of Trajan"),
    sq(41.8942, 12.4864, 92, 68, 34, "square", "Forum of Augustus"),
    sq(41.8939, 12.4848, 82, 46, 34, "square", "Forum of Caesar"),
    sq(41.8902, 12.4910, 125, 95, 18, "square", "Area Colossei"),
    sq(41.8888, 12.4810, 95, 70, 6, "square", "Forum Boarium"),
    sq(41.8949, 12.4904, 34, 30, 18, "square", "Compitum Suburae"),
    sq(41.8925, 12.4824, 85, 72, 20, "square", "Area Capitolina"),
    // Gardens & groves on Oppian (Baths of Trajan peribolus), Palatine, Caelian, Aventine.
    sq(41.8921, 12.4958, 295, 225, 30, "garden", "Horti Traiani"),
    sq(41.8893, 12.4867, 250, 175, 26, "garden", "Horti Palatini"),
    sq(41.8878, 12.4922, 155, 115, -8, "garden", "Nemus Claudii"),
    sq(41.8928, 12.4876, 68, 56, 32, "garden", "Hortus Pacis"),
    sq(41.8842, 12.4820, 210, 110, 26, "trees", "Collis Aventinus"),
    sq(41.8968, 12.4962, 150, 110, 10, "garden", "Horti Maecenatis"),
  ];
}

/** Attested ancient Roman road network with shared intersection vertices (guaranteed single connected graph). */
export function buildWays(proj: CityProjection): RawWay[] {
  const p = (lat: number, lon: number): P => proj.project(lat, lon);
  // Shared junction nodes in WGS84.
  const n = {
    capWest: p(41.8930, 12.4824), forumNW: p(41.8928, 12.4844), forumMid: p(41.8924, 12.4855),
    forumSE: p(41.8919, 12.4867), velia: p(41.8913, 12.4883), archTitus: p(41.8906, 12.4896),
    metaSudans: p(41.8900, 12.4908), colNorth: p(41.8911, 12.4918), colSouth: p(41.8891, 12.4921),
    colEast: p(41.8904, 12.4941), oppianW: p(41.8924, 12.4938), oppianE: p(41.8928, 12.4976),
    caelianW: p(41.8866, 12.4903), caelianE: p(41.8864, 12.4976),
    trajanS: p(41.8944, 12.4853), trajanN: p(41.8966, 12.4844), viaLataN: p(41.8976, 12.4832),
    augForum: p(41.8937, 12.4868), argiletumMid: p(41.8944, 12.4886), suburaHub: p(41.8950, 12.4905),
    suburaNE: p(41.8968, 12.4935), suburaE: p(41.8948, 12.4958), suburaN: p(41.8974, 12.4895),
    patriciusE: p(41.8972, 12.4968), suburaSE: p(41.8930, 12.4912),
    velabrumN: p(41.8913, 12.4836), velabrumS: p(41.8897, 12.4824), boariumN: p(41.8895, 12.4809),
    boariumS: p(41.8881, 12.4808), circusNW: p(41.8878, 12.4825), circusSW: p(41.8850, 12.4842),
    circusSE: p(41.8842, 12.4888), portaCapena: p(41.8852, 12.4906), viaAppiaS: p(41.8835, 12.4922),
    palatineN: p(41.8902, 12.4845), palatineS: p(41.8876, 12.4866),
    marcellusE: p(41.8918, 12.4810), marcellusW: p(41.8914, 12.4787),
    islandNE: p(41.8910, 12.4781), islandSW: p(41.8903, 12.4774),
    trastN: p(41.8934, 12.4751), trastCestius: p(41.8900, 12.4768), trastAemilius: p(41.8888, 12.4778),
    trastSublicius: p(41.8865, 12.4782), trastS: p(41.8842, 12.4768),
    portusS: p(41.8866, 12.4805), aventineN: p(41.8850, 12.4818),
  };
  const way = (kind: WayKind, name: string, widthM: number, points: P[], flags = 0): RawWay =>
    ({ kind, name, widthM, points, ...(flags ? { flags } : {}) });
  return [
    // Via Sacra: Capitoline -> Forum Romanum -> Velia -> Arch of Titus -> Colosseum.
    way("main", "Via Sacra", 10, [n.capWest, n.forumNW, n.forumMid, n.forumSE, n.velia, n.archTitus, n.metaSudans]),
    // Argiletum & Clivus Suburanus: Forum Romanum -> Forum of Nerva -> Subura -> Esquiline.
    way("main", "Argiletum", 9, [n.forumMid, n.augForum, n.argiletumMid, n.suburaHub]),
    way("main", "Clivus Suburanus", 8.5, [n.suburaHub, n.suburaE, n.oppianE]),
    way("street", "Vicus Patricius", 7.5, [n.suburaHub, n.suburaNE, n.patriciusE]),
    way("street", "Vicus Sandaliarius", 7, [n.velia, n.suburaSE, n.suburaHub, n.suburaN]),
    way("street", "Vicus Cyprius", 7, [n.suburaSE, n.oppianW, n.suburaE]),
    way("street", "Clivus Pullius", 6.5, [n.suburaN, n.suburaNE]),
    way("street", "Via Lata", 9.5, [n.forumNW, n.trajanS, n.trajanN, n.viaLataN]),
    way("street", "Vicus Argentarius", 7, [n.trajanS, n.augForum]),
    way("street", "Alta Semita", 8, [n.trajanN, n.suburaN]),
    // Via Triumphalis & Via Appia: Colosseum -> Septizodium -> Porta Capena -> Via Appia.
    way("main", "Via Triumphalis", 10, [n.metaSudans, n.colSouth, n.caelianW, n.portaCapena, n.viaAppiaS]),
    way("main", "Via Labicana", 9, [n.metaSudans, n.colNorth, n.colEast, n.oppianW]),
    way("street", "Via Tusculana", 8, [n.colSouth, n.colEast, n.caelianE]),
    way("street", "Clivus Scauri", 7, [n.caelianW, n.caelianE]),
    // Vicus Tuscus & Vicus Iugarius: Forum Romanum -> Velabrum -> Forum Boarium -> Circus Maximus.
    way("main", "Vicus Tuscus", 8.5, [n.forumMid, n.velabrumN, n.velabrumS, n.circusNW]),
    way("main", "Vicus Iugarius", 8.5, [n.forumNW, n.marcellusE, n.boariumN, n.boariumS, n.portusS]),
    way("street", "Via Nova", 7.5, [n.forumSE, n.palatineN, n.velabrumN]),
    way("street", "Clivus Palatinus", 6.5, [n.archTitus, n.palatineS, n.circusNW]),
    way("main", "Via Circensis", 9.5, [n.circusNW, n.circusSW, n.circusSE, n.portaCapena]),
    way("street", "Via Ostiensis", 9, [n.boariumS, n.circusNW]),
    way("street", "Clivus Publicius", 7.5, [n.portusS, n.aventineN, n.circusSW]),
    // Campus Martius & Tiber approaches.
    way("main", "Via Triumphalis Flaminia", 8.5, [n.capWest, n.marcellusE, n.marcellusW]),
    way("street", "Ripa Tiberis", 7.5, [n.marcellusW, n.boariumN]),
    // Four ancient Tiber bridges (with WAY_BRIDGE for stone decks & travertine parapets).
    way("street", "Pons Fabricius", 7, [n.marcellusW, n.islandNE], WAY_BRIDGE),
    way("footway", "Insula Tiberina", 5, [n.islandNE, n.islandSW]),
    way("street", "Pons Cestius", 7, [n.islandSW, n.trastCestius], WAY_BRIDGE),
    way("main", "Pons Aemilius", 8, [n.boariumS, n.trastAemilius], WAY_BRIDGE),
    way("street", "Pons Sublicius", 6.5, [n.portusS, n.trastSublicius], WAY_BRIDGE),
    // Transtiberim bank road (Via Campana / Via Aurelia Vetus).
    way("main", "Via Transtiberina", 8.5, [n.trastN, n.trastCestius, n.trastAemilius, n.trastSublicius, n.trastS]),
    // Footways & stepped approaches to Capitoline, Palatine, Forum plazas & Oppian baths.
    way("steps", "Clivus Capitolinus", 5.5, [n.forumNW, n.capWest]),
    way("footway", "Via Fori Traiani", 6, [n.trajanS, n.trajanN]),
    way("footway", "Ambulatio Colossei", 6, [n.colNorth, n.oppianW, n.oppianE]),
    way("footway", "Semita Palatina", 5, [n.palatineN, n.palatineS, n.caelianW]),
    way("footway", "Vicus Suburanus Minor", 4.5, [n.argiletumMid, n.suburaSE]),
  ];
}
