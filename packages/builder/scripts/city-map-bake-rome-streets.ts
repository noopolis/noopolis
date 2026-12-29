// AD 320 street network and open squares for Imperial Rome. A street carries an ancient name only where scholarship
// attests it on this line (LTUR, Platner and Ashby, Pleiades); every other street is a plausible connection with no
// name. docs/cities/rome/streets.md lists each street's evidence and confidence (A sure, B likely, C conjecture).
import type { CityProjection } from "@noopolis/model";
import { WAY_BRIDGE, type CoverKind, type WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { rectRing } from "./city-map-bake-rome-monuments.ts";
import { bridgeLandings, type RomeTiber } from "./city-map-bake-rome-tiber.ts";
import { buildCampusMartiusCovers, buildCampusMartiusWays } from "./city-map-bake-rome-campus-streets.ts";
import { buildTranstiberimCovers, buildTranstiberimWays } from "./city-map-bake-rome-transtiberim-streets.ts";
import { buildAventineCovers, buildAventineWays } from "./city-map-bake-rome-aventine-streets.ts";
import { buildCaelianCovers, buildCaelianWays } from "./city-map-bake-rome-caelian-streets.ts";
import { buildEsquilineCovers, buildEsquilineWays } from "./city-map-bake-rome-esquiline-streets.ts";
import { buildEsquilineBCovers, buildEsquilineBWays } from "./city-map-bake-rome-esquiline-b-streets.ts";

export interface RawCover {
  kind: CoverKind;
  name?: string;
  rings: P[][];
  /** A cover of the Aventine district, laid after the base city. */
  aventine?: true;
  /** A cover of the Caelian district, laid after the Aventine. */
  caelian?: true;
  /** A cover of the Esquiline Part A district, laid after the Caelian. */
  esquiline?: true;
  /** A cover of the Esquiline Part B district, laid after Part A. */
  esquilineB?: true;
  /** A cover of the Quirinal district, laid last. */
  quirinal?: true;
  /** Drawn nowhere: it keeps its slot in the tree stream so the trees of every later cover stay where they were. */
  ghost?: boolean;
  /** Kept free of houses but not paved: the plain earth of the hill shows. */
  bare?: true;
}

export interface RawWay {
  kind: WayKind;
  flags?: number;
  name?: string;
  widthM?: number;
  /** The houses that front this street: tall insulae or courtyard domus. None for monumental streets. */
  fabric?: "insula" | "domus";
  /** A street of the Aventine district, laid after the base city so earlier districts keep an identical fabric stream. */
  aventine?: true;
  /** A street of the Caelian district, laid after the Aventine. */
  caelian?: true;
  /** A street of the Esquiline Part A district, laid after the Caelian. */
  esquiline?: true;
  /** A street of the Esquiline Part B district, laid after Part A. */
  esquilineB?: true;
  /** A street of the Quirinal district, laid last. */
  quirinal?: true;
  /** A lane laid between standing houses: it asks them for a hand's breadth beside it, not for a street's clearance. */
  alley?: true;
  points: P[];
}

/** Open civic squares, sacred groves, imperial gardens and public fountain plazas. */
export function buildCovers(proj: CityProjection): RawCover[] {
  const sq = (lat: number, lon: number, w: number, d: number, deg: number, kind: CoverKind, name?: string): RawCover => {
    const [x, z] = proj.project(lat, lon);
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
    // Forum Holitorium south of the Theatre of Marcellus (Pleiades 423025; extent C).
    sq(41.8911, 12.4803, 55, 40, -20, "square", "Forum Holitorium"),
    // The sacred area of Largo Argentina, temples A to D (Pleiades; ancient name unknown, so no label).
    sq(41.89530, 12.47685, 88, 90, 0, "square"),
    // Gardens and groves on the Oppian (Baths of Trajan peribolus), Palatine, Caelian, Aventine.
    sq(41.8921, 12.4958, 295, 225, 30, "garden", "Horti Traiani"),
    sq(41.8893, 12.4867, 250, 175, 26, "garden", "Horti Palatini"),
    sq(41.8878, 12.4922, 155, 115, -8, "garden", "Nemus Claudii"),
    sq(41.8928, 12.4876, 68, 56, 32, "garden", "Hortus Pacis"),
    // The pre-Aventine grove stays a ghost: its tree-stream slot is kept, nothing is drawn for it.
    { ...sq(41.8842, 12.4820, 210, 110, 26, "trees", "Collis Aventinus"), ghost: true },
    sq(41.8968, 12.4962, 150, 110, 10, "garden", "Horti Maecenatis"),
    ...buildCampusMartiusCovers(proj),
    ...buildTranstiberimCovers(proj),
    ...buildAventineCovers(proj),
    ...buildCaelianCovers(proj),
    ...buildEsquilineCovers(proj),
    ...buildEsquilineBCovers(proj),
  ];
}

/** The street network: one connected graph whose ways meet at shared nodes. */
export function buildWays(proj: CityProjection, tiber: RomeTiber): RawWay[] {
  const p = (lat: number, lon: number): P => proj.project(lat, lon);
  const n = {
    // Forum Romanum and Capitoline.
    capWest: p(41.8930, 12.4824), forumNW: p(41.8928, 12.4844), forumMid: p(41.8924, 12.4855),
    forumSE: p(41.8919, 12.4867), velia: p(41.8912, 12.4878), argStart: p(41.89287, 12.4856),
    capA: p(41.89283, 12.48407), capB: p(41.89248, 12.48375), clivCap: p(41.8924, 12.4828), vel2: p(41.89118, 12.4890),
    tuscA: p(41.89196, 12.48552), tuscB: p(41.89163, 12.48531), tuscC: p(41.8914, 12.4851),
    archTitus: p(41.89067, 12.48858), metaSudans: p(41.89007, 12.49068), palatineTop: p(41.8897, 12.4874),
    clivArg: p(41.8940, 12.4836), viaLataS: p(41.8957, 12.4826), viaLataN: p(41.8978, 12.4821),
    // Imperial fora, Subura and Esquiline.
    augForum: p(41.8937, 12.4868), argiletumMid: p(41.8944, 12.4886), suburaHub: p(41.8950, 12.4905),
    sandaliarius: p(41.8922, 12.4894), suburaSE: p(41.8930, 12.4912), suburaS: p(41.8942, 12.4918), suburaN: p(41.8974, 12.4895), suburaE: p(41.8951, 12.4950),
    esquilineE: p(41.8959, 12.4980), patriciusS: p(41.8958, 12.4912), patricius: p(41.89609, 12.49394),
    patriciusN: p(41.8978, 12.4948),
    oppianW: p(41.8924, 12.4938),
    // Colosseum valley and Caelian.
    colW: p(41.89078, 12.49068), colNW: p(41.89118, 12.49092), colNorth: p(41.8913, 12.4920), colSouth: p(41.8891, 12.4921), colEast: p(41.8906, 12.4940), colSE: p(41.8893, 12.4938),
    labicanaE: p(41.8895, 12.4984), lateranE: p(41.8884, 12.4975),
    gregorio: p(41.8862, 12.4900), scauri: p(41.88639, 12.49122), caelianTop: p(41.8868, 12.4928),
    caelianE: p(41.8864, 12.4976), portaCapena: p(41.8840, 12.4910), appiaS: p(41.8834, 12.4925),
    // Velabrum, Forum Boarium, Circus Maximus and Aventine.
    velabrumN: p(41.8913, 12.4836), velabrumS: p(41.8897, 12.4824), novaMid: p(41.8911, 12.4862), novaW: p(41.8913, 12.4848),
    holitorium: p(41.8911, 12.4806), boariumN: p(41.8896, 12.4815), boariumS: p(41.8881, 12.4815),
    horrea: p(41.8869, 12.4818), portusS: p(41.8866, 12.4805), circusNW: p(41.8878, 12.4825), circusN0: p(41.8880, 12.4835),
    circusN: p(41.8868, 12.4856), circusE: p(41.88535, 12.48861), circusSW: p(41.8865, 12.4821),
    circusS: p(41.8839, 12.4882),
    publicius: p(41.8857, 12.4830), aventineTop: p(41.8846, 12.4838),
    ostiensisMid: p(41.8850, 12.4791), ostiensisS: p(41.8836, 12.4778),
    // Campus Martius.
    campusS: p(41.89205, 12.47655), campusMid: p(41.89335, 12.47645), argentina: p(41.89480, 12.47745), botteghe: p(41.89480, 12.48105),
    regolaW: p(41.89250, 12.47255),
  };
  // Bridges cross the traced channel at their Pleiades mid points; each landing sits on dry ground.
  const byX = (pair: [P, P]): [west: P, east: P] => pair[0][0] < pair[1][0] ? pair : [pair[1], pair[0]];
  const [fabIsland, fabBank] = byX(bridgeLandings(proj, tiber, [41.89108, 12.47824]));
  const [cesBank, cesIsland] = byX(bridgeLandings(proj, tiber, [41.89005, 12.47729]));
  const [aemW, aemE] = byX(bridgeLandings(proj, tiber, [41.88934, 12.47937]));
  const [subW, subE] = byX(bridgeLandings(proj, tiber, [41.8862, 12.4787]));

  const way = (kind: WayKind, name: string | undefined, widthM: number, points: P[], extra: Partial<RawWay> = {}): RawWay =>
    ({ kind, ...(name && { name }), widthM, points, ...extra });
  const insula = { fabric: "insula" } as const, domus = { fabric: "domus" } as const;
  const bridge = { flags: WAY_BRIDGE } as const;
  return [
    // Forum Romanum to the Colosseum valley (A).
    way("main", "Via Sacra", 10, [n.forumNW, n.forumMid, n.forumSE, n.velia, n.vel2, n.archTitus, n.metaSudans]),
    way("street", "Clivus Capitolinus", 6, [n.forumNW, n.capA, n.capB, n.clivCap, n.capWest]),
    way("street", "Clivus Palatinus", 6.5, [n.archTitus, n.palatineTop]),
    // North out of the Forum: Clivus Argentarius past the Carcer to the head of Via Lata (B).
    way("street", "Clivus Argentarius", 7, [n.forumNW, n.clivArg, n.viaLataS], insula),
    way("main", "Via Lata", 9.5, [n.viaLataS, n.viaLataN], insula),
    // Forum to Subura and Esquiline (A for Argiletum and Clivus Suburanus, B for the vici).
    way("main", "Argiletum", 9, [n.forumMid, n.argStart, n.augForum, n.argiletumMid, n.suburaHub], insula),
    way("main", "Clivus Suburanus", 8.5, [n.suburaHub, n.suburaE, n.esquilineE], insula),
    way("street", "Vicus Patricius", 7.5, [n.suburaHub, n.patriciusS, n.patricius, n.patriciusN], insula),
    way("street", "Vicus Sandaliarius", 7, [n.vel2, n.sandaliarius, n.suburaSE, n.suburaS, n.suburaHub], insula),
    way("street", "Vicus Cyprius", 7, [n.suburaSE, n.oppianW, n.suburaE], insula),
    way("street", undefined, 7, [n.suburaHub, n.suburaN], insula),
    // Around the Colosseum, east toward the Lateran and up the Oppian.
    way("main", undefined, 10, [n.metaSudans, n.colW, n.colNW, n.colNorth, n.colEast]),
    way("main", undefined, 10, [n.metaSudans, n.colSouth, n.colSE, n.colEast]),
    way("street", undefined, 8, [n.colEast, n.labicanaE], domus),
    way("street", undefined, 8, [n.colSE, n.lateranE], domus),
    // Between Palatine and Caelian to Porta Capena, where Via Appia begins (A).
    way("main", undefined, 10, [n.colSouth, n.gregorio, n.portaCapena]),
    way("main", "Via Appia", 10, [n.portaCapena, n.appiaS]),
    way("street", "Clivus Scauri", 6, [n.gregorio, n.scauri, n.caelianTop], domus),
    way("street", undefined, 7, [n.caelianTop, n.caelianE], domus),
    // Forum to Velabrum and the river (A).
    way("main", "Vicus Tuscus", 8.5, [n.forumMid, n.tuscA, n.tuscB, n.tuscC, n.velabrumN, n.velabrumS, n.circusNW], insula),
    way("main", "Vicus Iugarius", 8.5, [n.capB, n.holitorium], insula),
    way("street", "Via Nova", 7.5, [n.archTitus, n.novaMid, n.novaW, n.velabrumN]),
    way("main", undefined, 8.5, [n.holitorium, n.boariumN, n.boariumS, n.horrea, n.portusS], insula),
    way("street", undefined, 7, [n.velabrumS, n.boariumN]),
    // Circus Maximus flanks; Clivus Publicius up the Aventine (A); Via Ostiensis south under it (B).
    way("main", undefined, 9.5, [n.circusNW, n.circusN0, n.circusN, n.circusE, n.portaCapena]),
    way("street", undefined, 8, [n.portusS, n.circusSW, n.circusS, n.portaCapena], domus),
    way("street", "Clivus Publicius", 7.5, [n.circusSW, n.publicius, n.aventineTop], domus),
    way("street", "Via Ostiensis", 9, [n.portusS, n.ostiensisMid, n.ostiensisS], insula),
    // Campus Martius: from Pons Fabricius past Circus Flaminius & Largo Argentina to Via Lata + full Lanciani net.
    way("street", undefined, 7, [n.holitorium, fabBank, n.campusS, n.campusMid, n.argentina], insula),
    way("street", undefined, 7, [n.argentina, n.botteghe, n.viaLataS], insula),
    ...buildCampusMartiusWays(proj, tiber, {
      viaLataN: n.viaLataN, viaLataS: n.viaLataS, argentina: n.argentina, botteghe: n.botteghe, campusS: n.campusS, holitorium: n.holitorium,
    }),
    // Bridges at their Pleiades points (A), Pons Sublicius placed by the literature only (C).
    way("pedestrian", "Pons Fabricius", 5.5, [fabBank, fabIsland], bridge),
    way("pedestrian", "Pons Cestius", 5.5, [cesIsland, cesBank], bridge),
    way("main", "Pons Aemilius", 8, [aemE, aemW], bridge),
    way("street", "Pons Sublicius", 6.5, [subE, subW], bridge),
    way("street", undefined, 7, [n.boariumN, aemE]),
    way("street", undefined, 7, [n.portusS, subE]),
    // Transtiberim & Insula Tiberina street network (Lanciani Tavole 20, 21, 27, 28, 33, 34).
    ...buildTranstiberimWays(proj, tiber, {
      regolaW: n.regolaW, fabIsland, cesIsland, cesBank, aemW, subW,
    }),
    // Aventine, Emporium & Piscina Publica street network (Lanciani Tavole 34, 35, 40, 41, 42, 44, 45, 46).
    ...buildAventineWays(proj, {
      ostiensisS: n.ostiensisS, aventineTop: n.aventineTop, circusS: n.circusS, appiaS: n.appiaS,
    }),
    // Caelian, Lateran and Porta Capena street network (Lanciani Tavole 36, 37, 42).
    ...buildCaelianWays(proj, { scauri: n.scauri, lateranE: n.lateranE, aventineAppiaS: p(41.8758, 12.4981) }),
    // Esquiline Part A (Colosseum valley, Velia, Oppian and Subura) street network (Lanciani Tavole 23, 29, 30).
    ...buildEsquilineWays(proj, {
      colSouth: n.colSouth, colEast: n.colEast, colSE: n.colSE, suburaHub: n.suburaHub,
      suburaE: n.suburaE, oppianW: n.oppianW, labicanaE: n.labicanaE, metaSudans: n.metaSudans,
    }),
    // Esquiline Part B (Esquiline plateau and Sessorium) street network (Lanciani Tavole 23, 24, 30, 31, 32).
    ...buildEsquilineBWays(proj, { esquilineE: n.esquilineE, labicanaE: n.labicanaE, patricius: n.patricius }),
  ];
}
