// Aventine, Emporium, Testaccio and Piscina Publica (Regiones XII and XIII) AD 320 streets, squares and
// gardens traced from Public Domain Lanciani Forma Urbis Romae plates (Tavole 34, 35, 40, 41, 42, 44, 45, 46).
// Only anciently attested street names are assigned (Via Ostiensis, Clivus Publicius, Vicus Armilustri,
// Vicus Piscinae Publicae, Via Ardeatina, Via Nova Antoniniana, Via Appia); connecting lanes stay unnamed.
import type { CityProjection } from "@noopolis/model";
import type { CoverKind, WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { rectRing } from "./city-map-bake-rome-monuments.ts";

interface RawCover { kind: CoverKind; name?: string; rings: P[][]; aventine?: true }
interface RawWay { kind: WayKind; flags?: number; name?: string; widthM?: number; fabric?: "insula" | "domus"; aventine?: true; points: P[] }

/** Aventine, Emporium and Piscina Publica public plazas, sacred precincts and Baths of Caracalla gardens. */
export function buildAventineCovers(proj: CityProjection): RawCover[] {
  const sq = (lat: number, lon: number, w: number, d: number, deg: number, kind: CoverKind, name?: string): RawCover => {
    const [x, z] = proj.project(lat, lon);
    return { kind, ...(name && { name }), rings: [rectRing(x, z, w, d, deg)], aventine: true };
  };
  return [
    // Piscina Publica (Regio XII): by AD 320 the old Republican pool had vanished (Festus 232 L); open travertine square.
    sq(41.88275, 12.48760, 72, 48, -28, "square", "Piscina Publica"),
    // Armilustrium (Regio XIII): sacred paved precinct on the Greater Aventine crest west of Diana Aventina.
    sq(41.88384, 12.47914, 46, 30, -45, "square", "Armilustrium"),
    // Baths of Caracalla imperial landscaped peribolus gardens (between the main bath block and the outer enclosure).
    sq(41.87895, 12.49265, 315, 290, 42, "garden", "Horti Thermarum Antoninianarum"),
    // Wooded Aventine slopes and extra-mural southern meadows (kept clear of temple marble precincts).
    sq(41.88515, 12.48070, 95, 55, -35, "trees", "Nemus Aventinum"),
    sq(41.88190, 12.48280, 110, 62, 22, "trees"),
    sq(41.87680, 12.48820, 110, 65, -24, "trees"),
  ];
}

/** Regiones XII and XIII street graph traced from Lanciani FUR plates and joined cleanly to core Rome nodes. */
export function buildAventineWays(
  proj: CityProjection,
  anchors: {
    ostiensisS: P;
    aventineTop: P;
    circusS: P;
    appiaS: P;
  },
): RawWay[] {
  const p = (lat: number, lon: number): P => proj.project(lat, lon);
  const way = (kind: WayKind, name: string | undefined, widthM: number, points: P[], extra: Partial<RawWay> = {}): RawWay =>
    ({ kind, ...(name && { name }), widthM, points, aventine: true, ...extra });
  const insula = { fabric: "insula" } as const;
  const domus = { fabric: "domus" } as const;

  const n = {
    // Via Ostiensis: Portus Tiberinus -> Porta Trigemina -> Arco di San Lazzaro -> Emporium -> Porta Ostiensis -> South.
    trigeminaN: p(41.88575, 12.47962),
    trigeminaS: p(41.88510, 12.47905),
    ostiensisBend: p(41.88360, 12.47785),
    sanLazzaroN: p(41.88235, 12.47720),
    sanLazzaroS: p(41.88175, 12.47692),
    emporiumJct: p(41.88148, 12.47610),
    marmorataMid: p(41.88052, 12.47775),
    galbanaE: p(41.87940, 12.47835),
    ostiensisPreGate: p(41.87775, 12.47995),
    portaOstiensisIn: p(41.87690, 12.48135),
    portaOstiensisOut: p(41.87635, 12.48152),
    viaOstiensisSouth: p(41.87220, 12.48120),

    // Emporium & Porticus Aemilia riverfront freight road (unnamed quay avenue between river port and warehouses).
    emporiumQuayN: p(41.88180, 12.47445),
    emporiumQuayMid: p(41.88078, 12.47328),
    emporiumQuayS: p(41.87942, 12.47145),
    lollianaW: p(41.87815, 12.47145),
    testaccioNW: p(41.87660, 12.47285),
    // Service corridor between Porticus Aemilia (SE face) and Horrea Galbana / Horrea Lolliana.
    aemiliaBackN: p(41.88090, 12.47545),
    aemiliaBackMid: p(41.87945, 12.47395),
    aemiliaBackS: p(41.87845, 12.47365),
    testaccioN: p(41.87735, 12.47510),
    testaccioE: p(41.87685, 12.47770),

    // Clivus Publicius: Circus Maximus SW -> Temple of Mercury -> Baths of Sura -> Minerva / Diana crest.
    publiciusMid: p(41.88555, 12.48280),
    publiciusSuraW: p(41.88465, 12.48305),
    publiciusCrestE: p(41.88418, 12.48265),
    publiciusCrestW: p(41.88405, 12.48115),

    // Vicus Armilustri: Greater Aventine spine (Juno Regina / Armilustrium / Diana -> Decius / Dolocenum -> Via Ostiensis).
    armilustriN: p(41.88412, 12.47955),
    armilustriMid: p(41.88325, 12.48035),
    armilustriDeciusW: p(41.88272, 12.48072),
    armilustriS: p(41.88202, 12.48120),
    armilustriDrop: p(41.88105, 12.47930),

    // Greater Aventine cross-lane (Sura / Casa Bellezza / Santa Prisca -> Domus Aventino -> Piscina Publica).
    priscaN: p(41.88355, 12.48342),
    priscaS: p(41.88262, 12.48358),
    aventinoNE: p(41.88182, 12.48445),

    // Vicus Piscinae Publicae: Circus Maximus south -> Piscina Publica -> Porta Raudusculana -> Porta Ostiensis.
    piscinaN: p(41.88318, 12.48785),
    piscinaW: p(41.88218, 12.48655),
    albaniaE: p(41.88148, 12.48588),
    albaniaS: p(41.87975, 12.48365),
    raudusculanaS: p(41.87855, 12.48185),

    // Via Ardeatina: Piscina Publica -> Porta Naevia -> Castra IV Vigilum -> Porta Ardeatina -> South.
    naeviaN: p(41.88055, 12.48775),
    naeviaApproach: p(41.87958, 12.48828),
    naeviaSouth: p(41.87902, 12.48870),
    sanSabaE: p(41.87855, 12.48735),
    ardeatinaMid: p(41.87685, 12.49025),
    ardeatinaPreGate: p(41.87520, 12.49325),
    portaArdeatinaIn: p(41.87442, 12.49280),
    portaArdeatinaOut: p(41.87392, 12.49224),
    viaArdeatinaSouth: p(41.87215, 12.49105),

    // Via Nova Antoniniana & Via Appia (Baths of Caracalla NE facade and east flank).
    caracallaAppiaN: p(41.88215, 12.49460),
    viaNovaNW: p(41.88135, 12.49195),
    viaNovaMid: p(41.88055, 12.49380),
    viaNovaSE: p(41.87915, 12.49595),
    viaAppiaMid: p(41.88020, 12.49665),
    viaAppiaSouth: p(41.87580, 12.49810),
    viaAppiaGate: p(41.87370, 12.49830),
  };

  return [
    // Via Ostiensis intra-mural continuation from n.ostiensisS through Arco di San Lazzaro, Emporium and Porta Ostiensis.
    way("main", "Via Ostiensis", 9.0, [
      anchors.ostiensisS, n.sanLazzaroN, n.sanLazzaroS, n.marmorataMid, n.galbanaE,
      n.ostiensisPreGate, n.portaOstiensisIn, n.portaOstiensisOut,
    ], insula),
    // Extra-mural Via Ostiensis south of the Aurelian Wall (open countryside outside Porta Ostiensis, zero fabric ribbon).
    way("main", "Via Ostiensis", 9.0, [n.portaOstiensisOut, n.viaOstiensisSouth]),

    // Emporium riverfront quay road and warehouse service grid (unnamed port arteries).
    way("street", undefined, 8.0, [
      n.sanLazzaroS, n.emporiumJct, n.emporiumQuayN, n.emporiumQuayMid, n.emporiumQuayS, n.lollianaW, n.testaccioNW,
    ]),
    way("street", undefined, 7.5, [
      n.emporiumJct, n.aemiliaBackN, n.aemiliaBackMid, n.aemiliaBackS, n.testaccioN, n.testaccioE, n.ostiensisPreGate,
    ]),
    way("street", undefined, 7.0, [n.testaccioNW, n.testaccioN]),

    // Clivus Publicius summit continuation from n.aventineTop west to Diana Aventina & Armilustrium.
    way("street", "Clivus Publicius", 7.5, [
      anchors.aventineTop, n.publiciusCrestE, n.publiciusCrestW, n.armilustriN,
    ], domus),

    // Vicus Armilustri: Greater Aventine crest road connecting Juno Regina, Diana, Decius and Dolocenum down to Via Ostiensis.
    way("street", "Vicus Armilustri", 7.0, [
      n.armilustriN, n.armilustriMid, n.armilustriDeciusW, n.armilustriS, n.armilustriDrop, n.marmorataMid,
    ], domus),

    // Greater Aventine cross-street linking Clivus Publicius, Casa Bellezza, Santa Prisca and Vicus Piscinae Publicae.
    way("street", undefined, 6.5, [n.publiciusCrestE, n.priscaN, n.priscaS, n.aventinoNE, n.albaniaE], domus),

    // Vicus Piscinae Publicae: Circus Maximus south past Piscina Publica and Lesser Aventine to Porta Ostiensis.
    way("main", "Vicus Piscinae Publicae", 8.5, [
      anchors.circusS, n.piscinaN, n.piscinaW, n.albaniaE, n.albaniaS, n.raudusculanaS, n.ostiensisPreGate,
    ], domus),

    // Via Ardeatina: from Vicus Piscinae Publicae through Porta Naevia past Castra IV Vigilum to Porta Ardeatina.
    way("main", "Via Ardeatina", 8.0, [
      n.piscinaW, n.naeviaN, n.naeviaApproach, n.naeviaSouth, n.ardeatinaMid, n.ardeatinaPreGate,
      n.portaArdeatinaIn, n.portaArdeatinaOut,
    ], domus),
    // Extra-mural Via Ardeatina south of the Aurelian Wall (open countryside outside Porta Ardeatina, zero fabric ribbon).
    way("main", "Via Ardeatina", 8.0, [n.portaArdeatinaOut, n.viaArdeatinaSouth]),
    way("street", undefined, 6.5, [n.albaniaE, n.sanSabaE, n.naeviaSouth], domus),

    // Via Nova Antoniniana: Caracalla's grand paved boulevard framing the NE facade of the Baths of Caracalla.
    way("main", "Via Nova Antoniniana", 10.5, [
      n.piscinaN, n.viaNovaNW, n.viaNovaMid, n.viaNovaSE, n.viaAppiaMid,
    ]),

    // Via Appia southern continuation from n.appiaS along the east flank of the Baths of Caracalla toward Porta Appia.
    way("main", "Via Appia", 10.0, [
      anchors.appiaS, n.caracallaAppiaN, n.viaAppiaMid, n.viaAppiaSouth, n.viaAppiaGate,
    ]),
    way("street", undefined, 7.5, [n.caracallaAppiaN, n.viaNovaMid]),
  ];
}
