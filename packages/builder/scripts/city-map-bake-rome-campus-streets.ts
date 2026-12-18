// Campus Martius (AD 320) streets, bridges, squares and Stagnum Agrippae water basin, traced from Public Domain
// Rodolfo Lanciani Forma Urbis Romae plates (Tavole 8, 14, 15, 21, 22, 28) and Pleiades CC BY 3.0 points.
// Every street connects to the existing Rome street network and clears all monuments
// (except the two Via Lata triumphal arches spanning Via Lata).
import type { CityProjection } from "@noopolis/model";
import { WAY_BRIDGE, type CoverKind, type WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { rectRing } from "./city-map-bake-rome-monuments.ts";
import { bridgeLandings, type RomeTiber } from "./city-map-bake-rome-tiber.ts";

interface RawCover { kind: CoverKind; name?: string; rings: P[][] }
interface RawWay { kind: WayKind; flags?: number; name?: string; widthM?: number; fabric?: "insula" | "domus"; points: P[] }

/** Campus Martius public plazas, sacred precincts, parks and race-training grounds. */
export function buildCampusMartiusCovers(proj: CityProjection): RawCover[] {
  const sq = (lat: number, lon: number, w: number, d: number, deg: number, kind: CoverKind, name?: string): RawCover => {
    const [x, z] = proj.project(lat, lon);
    return { kind, ...(name && { name }), rings: [rectRing(x, z, w, d, deg)] };
  };
  return [
    // Colonnaded marble forecourt directly north of the Pantheon pronaos (110 x 60 m; Lanciani Tav. 15).
    sq(41.89955, 12.47683, 60, 110, 0, "square", "Pantheon Forecourt"),
    // Circus Flaminius open marble/travertine triumphal plaza (256 x 96 m; south of Porticus Philippi & Octaviae).
    sq(41.89235, 12.47680, 256, 96, -24, "square", "Circus Flaminius"),
    // Horologium Augusti travertine meridian plaza north of the Ara Pacis.
    sq(41.90323, 12.47812, 62, 48, 10, "square", "Horologium Augusti Plaza"),
    // Trigarium open sanded horse-training ground near the western Tiber bend (Notitia Regio IX; Lanciani Tav. 14).
    sq(41.89860, 12.46920, 140, 80, -24, "playground", "Trigarium"),
    // Landscaped gardens surrounding the Mausoleum of Augustus (Strabo 5.3.8; Lanciani Tav. 8).
    sq(41.90730, 12.47660, 190, 140, 10, "garden", "Nemus Mausolei Augusti"),
    // Nemus Thermarum park framing Stagnum Agrippae west of Baths of Agrippa (Lanciani Tav. 15).
    sq(41.89750, 12.47480, 168, 92, 0, "garden", "Nemus Thermarum"),
    // Northern Campus Martius & Pincian gardens.
    sq(41.90880, 12.48200, 240, 180, 12, "garden", "Horti Lucullani"),
  ];
}

/** Campus Martius street graph traced from Lanciani FUR (Tavole 8, 14, 15, 21, 22, 28) + Pons Aelius crossing. */
export function buildCampusMartiusWays(
  proj: CityProjection,
  tiber: RomeTiber,
  anchors: { viaLataN: P; viaLataS: P; argentina: P; botteghe: P; campusS: P; holitorium: P },
): RawWay[] {
  const p = (lat: number, lon: number): P => proj.project(lat, lon);
  const way = (kind: WayKind, name: string | undefined, widthM: number, points: P[], extra: Partial<RawWay> = {}): RawWay =>
    ({ kind, ...(name && { name }), widthM, points, ...extra });
  const insula = { fabric: "insula" } as const;
  const bridge = { flags: WAY_BRIDGE } as const;

  // Pons Aelius crossing the Tiber at Pleiades 334776903 (modern Ponte Sant'Angelo).
  const [aeliusA, aeliusB] = bridgeLandings(proj, tiber, [41.90189, 12.46644]);
  const [aeliusSouth, aeliusNorth] = aeliusA[1] > aeliusB[1] ? [aeliusA, aeliusB] : [aeliusB, aeliusA];

  // Shared Lanciani street junctions (all verified clear of monuments and river).
  const n = {
    // Via Lata / Via Flaminia straight NNW spine (Lanciani Tav. 22, 15, 8, 2).
    viaLataArcus: p(41.89811, 12.48131),
    viaLataClaudius: p(41.90015, 12.48075),
    viaLataRecta: p(41.90045, 12.48066),
    viaLataLucina: p(41.90295, 12.47965),
    viaLataMaus: p(41.90595, 12.47840),
    portaFlaminia: p(41.91140, 12.47615),
    // Via Recta straight E-W spine from Via Lata north of Hadrianeum, Pantheon Forecourt, Baths of Nero, Stadium to Tiber.
    rectaEast: p(41.90032, 12.47940),
    rectaPanthN: p(41.90032, 12.47683),
    rectaPanthW: p(41.90032, 12.47622),
    rectaNeroN: p(41.90032, 12.47480),
    rectaStadN: p(41.90032, 12.47225),
    rectaTiber: p(41.90070, 12.46850),
    // Via Tecta diagonal covered portico road from Circus Flaminius / Pompey NW toward Tarentum & Pons Aelius (Tav. 14/21).
    flaminiusW: p(41.89355, 12.47495),
    pompeyS: p(41.89428, 12.47375),
    pompeyW: p(41.89525, 12.47245),
    stabulaS: p(41.89620, 12.47120),
    trigariumE: p(41.89775, 12.47010),
    tarentumE: p(41.89920, 12.46780),
    aeliusApproach: p(41.90095, 12.46640),
    // Central Campus Martius cross-streets (Tav. 15 & 21): west flank of Pantheon Forecourt, Agrippa, Stadium, Botteghe Oscure.
    panthWestS: p(41.89755, 12.47622),
    agrippaW: p(41.89748, 12.47602),
    agrippaSW: p(41.89635, 12.47602),
    agrippaS: p(41.89622, 12.47685),
    argentinaN: p(41.89598, 12.47685),
    argentinaE: p(41.89598, 12.47745),
    stadWestN: p(41.90020, 12.47225),
    stadSW: p(41.89750, 12.47225),
    stadWestS: p(41.89738, 12.47260),
    odeumW: p(41.89640, 12.47272),
    balbusE: p(41.89375, 12.48035),
    balbusS: p(41.89375, 12.47935),
    divorumE: p(41.89620, 12.48120),
    // Capitoline western foot street directly serving Insula Via Giulio Romano & Insula dell'Ara Coeli (Lanciani Tav. 21/28).
    aracoeliN: p(41.89455, 12.48165),
    aracoeliFront: p(41.89402, 12.48195),
    aracoeliS: p(41.89320, 12.48110),
    // Southern & riverfront streets: San Paolo alla Regola & Tor di Nona marble quays (south side of quay yard).
    regolaE: p(41.89260, 12.47505),
    regolaW: p(41.89250, 12.47255),
    torNonaW: p(41.90145, 12.46980),
    torNonaS: p(41.90168, 12.47165),
    torNonaE: p(41.90225, 12.47305),
    // Northern Campus Martius: Horologium, Ara Pacis, Mausoleum of Augustus & Hadrian's Mausoleum approach.
    mausS: p(41.90455, 12.47650),
    mausW: p(41.90595, 12.47545),
    mausN: p(41.90730, 12.47650),
    hadrianApproach: p(41.90268, 12.46636),
    vaticanW: p(41.90265, 12.46380),
    // Eastern Via Lata / Vicus Caprarius link.
    caprariusW: p(41.90030, 12.48280),
    caprariusN: p(41.90120, 12.48460),
    quirinalLink: p(41.89780, 12.48650),
  };

  return [
    // Via Lata / Via Flaminia continuing north from existing viaLataN to Porta Flaminia (passes under Arcus Novus & Arch of Claudius).
    way("main", "Via Lata", 9.5, [anchors.viaLataN, n.viaLataArcus, n.viaLataClaudius, n.viaLataRecta, n.viaLataLucina, n.viaLataMaus, n.portaFlaminia], insula),
    // Via Recta (east-west spine from Via Lata past Marcus Aurelius, Pantheon Forecourt, Baths of Nero, Stadium to Tiber & Pons Aelius).
    way("main", "Via Recta", 9.0, [n.viaLataRecta, n.rectaEast, n.rectaPanthN, n.rectaPanthW, n.rectaNeroN, n.rectaStadN, n.rectaTiber, n.aeliusApproach], insula),
    // Via Tecta (covered portico street NW from Circus Flaminius past Theatre of Pompey & Trigarium to Pons Aelius).
    way("main", "Via Tecta", 8.5, [anchors.campusS, n.flaminiusW, n.pompeyS, n.pompeyW, n.stabulaS, n.trigariumE, n.tarentumE, n.aeliusApproach], insula),
    // Pons Aelius (5-arch travertine bridge to Mausoleum of Hadrian).
    way("main", "Pons Aelius", 10.0, [aeliusSouth, aeliusNorth], bridge),
    way("street", undefined, 8.0, [n.aeliusApproach, aeliusSouth]),
    way("street", undefined, 8.0, [aeliusNorth, n.hadrianApproach, n.vaticanW]),
    // Central Campus Martius north-south street clearing Pantheon Forecourt west colonnade, Baths of Agrippa & Largo Argentina.
    way("street", undefined, 7.5, [n.rectaPanthW, n.panthWestS, n.agrippaW, n.agrippaSW, n.agrippaS, n.argentinaN]),
    way("street", undefined, 7.0, [n.argentinaN, n.argentinaE, anchors.argentina]),
    // Stadium of Domitian western perimeter street to Odeum & Theatre of Pompey (Lanciani Tav. 15).
    way("street", undefined, 7.5, [n.rectaStadN, n.stadWestN, n.stadSW, n.stadWestS, n.odeumW, n.pompeyW], insula),
    way("street", undefined, 7.0, [n.stadSW, n.trigariumE], insula),
    // Southern Campus Martius cross-links: Botteghe Oscure, Balbus, Divorum, San Paolo alla Regola, Capitoline foot (Ara Coeli).
    way("street", undefined, 7.5, [anchors.botteghe, n.divorumE, n.viaLataArcus], insula),
    way("street", undefined, 7.0, [anchors.botteghe, n.balbusE, n.balbusS], insula),
    way("street", undefined, 6.5, [anchors.botteghe, n.aracoeliN, n.aracoeliFront, n.aracoeliS, anchors.holitorium]),
    way("street", undefined, 7.0, [n.flaminiusW, n.regolaE, n.regolaW], insula),
    // Tor di Nona riverfront marble quay street (south of riverside Marble Yards) & Mausoleum of Augustus piazza circuit.
    way("street", undefined, 7.5, [n.rectaTiber, n.torNonaW, n.torNonaS, n.torNonaE, n.mausS, n.viaLataLucina], insula),
    way("street", undefined, 7.5, [n.mausS, n.mausW, n.mausN, n.viaLataMaus]),
    // Eastern Via Lata / Vicus Caprarius connection.
    way("street", undefined, 7.0, [n.viaLataClaudius, n.caprariusW, n.caprariusN], insula),
    way("street", undefined, 7.0, [anchors.viaLataN, n.quirinalLink], insula),
  ];
}
