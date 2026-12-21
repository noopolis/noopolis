// Transtiberim (Regio XIV) and Insula Tiberina AD 320 streets, bridges, squares and sacred groves traced from
// Public Domain Lanciani Forma Urbis Romae plates (Tavole 20, 21, 27, 28, 33, 34) and Pleiades CC BY 3.0 points.
// Only anciently attested street names are assigned (Via Aurelia, Via Portuensis, Vicus Censorius, Pons Aurelius);
// connecting lanes stay unnamed. Every way connects cleanly into the main Rome street graph.
import type { CityProjection } from "@noopolis/model";
import { WAY_BRIDGE, type CoverKind, type WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { rectRing } from "./city-map-bake-rome-monuments.ts";
import { bridgeLandings, type RomeTiber } from "./city-map-bake-rome-tiber.ts";

interface RawCover { kind: CoverKind; name?: string; rings: P[][] }
interface RawWay { kind: WayKind; flags?: number; name?: string; widthM?: number; fabric?: "insula" | "domus"; points: P[] }

/** Transtiberim public plazas, sacred Tiber Island precinct and Janiculum imperial gardens. */
export function buildTranstiberimCovers(proj: CityProjection): RawCover[] {
  const sq = (lat: number, lon: number, w: number, d: number, deg: number, kind: CoverKind, name?: string): RawCover => {
    const [x, z] = proj.project(lat, lon);
    return { kind, ...(name && { name }), rings: [rectRing(x, z, w, d, deg)] };
  };
  return [
    // Travertine precinct pavement between the bridges on Tiber Island (keeps procedural blocks off the sacred island).
    sq(41.89060, 12.47740, 195, 36, 37, "square", "Inter Duos Pontes"),
    // Campus Codetanus / Nemus Caesarum open civic plaza inside the southern Aurelian Wall (Notitia Regio XIV).
    sq(41.88570, 12.47180, 120, 80, -12, "square", "Campus Codetanus"),
    // Horti Caesaris public terraced riverside gardens outside the south Aurelian Wall (Lanciani Tavola 33).
    sq(41.88250, 12.46600, 180, 100, 12, "garden", "Horti Caesaris"),
    // Wooded Janiculum slopes and sacred grove surrounding the Sanctuary of the Syrian Gods (Lucus Furrinae).
    sq(41.88480, 12.46460, 160, 130, 12, "trees", "Lucus Furrinae"),
    // Extra-mural Horti Getae hillside grove on the northern Janiculum slope west of the Aurelian Wall (Lanciani Tav. 27).
    sq(41.89200, 12.46340, 180, 160, 10, "trees", "Horti Getae"),
  ];
}

/** Transtiberim & Tiber Island street graph (Lanciani Tavole 20, 21, 27, 28, 33, 34) + Pons Aurelius crossing. */
export function buildTranstiberimWays(
  proj: CityProjection,
  tiber: RomeTiber,
  anchors: {
    regolaW: P;
    fabIsland: P;
    cesIsland: P;
    cesBank: P;
    aemW: P;
    subW: P;
  },
): RawWay[] {
  const p = (lat: number, lon: number): P => proj.project(lat, lon);
  const way = (kind: WayKind, name: string | undefined, widthM: number, points: P[], extra: Partial<RawWay> = {}): RawWay =>
    ({ kind, ...(name && { name }), widthM, points, ...extra });
  const insula = { fabric: "insula" } as const;
  const bridge = { flags: WAY_BRIDGE } as const;

  // Pons Aurelius (modern Ponte Sisto, Pleiades 726542221): connects Campus Martius (Regola) to Transtiberim.
  const [aurA, aurB] = bridgeLandings(proj, tiber, [41.89234, 12.47075]);
  const [aurWest, aurEast] = aurA[0] < aurB[0] ? [aurA, aurB] : [aurB, aurA];

  // Verified Lanciani junctions (all clear of every monument, wall segment and river bank).
  const n = {
    // Tiber Island footway nodes flanking Vicus Censorius (ending clear of temple podium steps).
    islandMid: p(41.89062, 12.47775),
    islandSE: p(41.89050, 12.47794),
    islandNW: p(41.89072, 12.47755),

    // Via Aurelia (Via della Lungaretta -> Via Aurelia Vetus -> Porta Aurelia, Lanciani Tav. 28 & 27).
    piscinula: p(41.88918, 12.47720),
    aureliaExcub: p(41.88930, 12.47480),
    aureliaCrisogono: p(41.88948, 12.47302),
    aureliaBalnea: p(41.88960, 12.47120),
    aureliaSeptJct: p(41.88965, 12.46940),
    aureliaClimbE: p(41.88935, 12.46730),
    aureliaClimbMid: p(41.88905, 12.46540),
    aureliaMillsN: p(41.88865, 12.46345),
    portaAureliaIn: p(41.88848, 12.46185),
    portaAureliaOut: p(41.88832, 12.46090),

    // Via Portuensis (Lanciani Tav. 28 & 34: Pons Aemilius straight SW through ancient Porta Portuensis).
    portuensisN: p(41.88845, 12.47765),
    portuensisCoriaria: p(41.88762, 12.47652),
    portuensisCeciliaS: p(41.88695, 12.47572),
    portuensisMid: p(41.88540, 12.47455),
    portuensisSouthIn: p(41.88320, 12.47280),
    portuensisGateApproach: p(41.88140, 12.47075),
    portaPortuensisIn: p(41.88080, 12.47005),
    portaPortuensisOut: p(41.87940, 12.46850),

    // Northern Transtiberim bank road (Pons Aurelius -> Porta Septimiana -> Cellae Vinariae -> Farnesina ruins).
    aurBankApproach: p(41.89190, 12.47015),
    aurRightMid: p(41.89075, 12.47210),
    aurRightE: p(41.89022, 12.47480),
    septimianaIn: p(41.89182, 12.46820),
    septimianaGateS: p(41.89205, 12.46768),
    septimianaGateN: p(41.89262, 12.46748),
    farnesinaQuay: p(41.89355, 12.46695),
    farnesinaNorth: p(41.89460, 12.46575),
    // Via Septimiana intra-mural spine (Tav. 27: Porta Septimiana SSE to Via Aurelia).
    septMid: p(41.89080, 12.46875),

    // Cross-streets inside Transtiberim (Via delle Fratte, Via di S. Francesco, Sublicius link; unnamed per policy).
    subliciusLink: p(41.88685, 12.47740),
    coriariaPlaza: p(41.88815, 12.47575),
    furInsulaW: p(41.88810, 12.47315),
    fratteMid: p(41.88715, 12.47330),
    fratteWest: p(41.88745, 12.47120),
    naumachiaN: p(41.88760, 12.46990),
    codetanusE: p(41.88625, 12.47410),
    portuensisWestLink: p(41.88320, 12.47080),
    // Extra-mural pedestrian path outside the south Aurelian Wall up through Horti Caesaris to Lucus Furrinae.
    furrinaPathS: p(41.88040, 12.46760),
    furrinaPathMid: p(41.88240, 12.46640),
    furrinaGate: p(41.88410, 12.46590),
    // Watermills service spur dropping south off Via Aurelia to MOLINAE inside the Aurelian Wall.
    millsAccess: p(41.88810, 12.46415),
    millsYard: p(41.88785, 12.46380),
  };

  return [
    // Pons Aurelius crossing & Campus Martius Regola link.
    way("main", "Pons Aurelius", 10.5, [aurEast, aurWest], bridge),
    way("street", undefined, 8.0, [anchors.regolaW, aurEast]),

    // Insula Tiberina: Vicus Censorius street between Pons Fabricius & Pons Cestius + island promenade footways.
    way("street", "Vicus Censorius", 6.0, [anchors.fabIsland, n.islandMid, anchors.cesIsland]),
    way("footway", undefined, 4.0, [n.islandNW, n.islandMid, n.islandSE]),

    // Via Aurelia: continuous basalt spine from Pons Aemilius west up Janiculum through Porta Aurelia.
    way("main", "Via Aurelia", 8.5, [
      anchors.aemW, n.piscinula, n.aureliaExcub, n.aureliaCrisogono, n.aureliaBalnea,
      n.aureliaSeptJct, n.aureliaClimbE, n.aureliaClimbMid, n.aureliaMillsN, n.portaAureliaIn, n.portaAureliaOut,
    ], insula),

    // Via Portuensis: straight imperial freight artery from Pons Aemilius SW through ancient Porta Portuensis.
    way("main", "Via Portuensis", 8.5, [
      anchors.aemW, n.portuensisN, n.portuensisCoriaria, n.portuensisCeciliaS,
      n.portuensisMid, n.portuensisSouthIn, n.portuensisGateApproach, n.portaPortuensisIn, n.portaPortuensisOut,
    ], insula),

    // Right-bank river road from Pons Aurelius SE to Pons Cestius, Piscinula and Pons Sublicius.
    way("street", undefined, 7.5, [aurWest, n.aurBankApproach, n.aurRightMid, n.aurRightE, anchors.cesBank, n.piscinula], insula),
    way("street", undefined, 7.0, [n.portuensisN, n.subliciusLink, anchors.subW], insula),

    // Northern Transtiberim road through Porta Septimiana to Cellae Vinariae Novae and Farnesina river quay.
    way("street", undefined, 7.5, [n.aurBankApproach, n.septimianaIn, n.septimianaGateS, n.septimianaGateN, n.farnesinaQuay, n.farnesinaNorth], insula),
    way("street", undefined, 7.5, [n.septimianaIn, n.septMid, n.aureliaSeptJct], insula),

    // Internal Transtiberim commercial grid (Excubitorium, Coriaria Septimiana, FUR Insulae, Naumachia, Campus Codetanus).
    way("street", undefined, 7.0, [n.piscinula, n.coriariaPlaza, n.portuensisCoriaria], insula),
    way("street", undefined, 7.0, [n.aureliaCrisogono, n.furInsulaW, n.fratteMid, n.codetanusE, n.portuensisMid], insula),
    way("street", undefined, 7.0, [n.portuensisCeciliaS, n.fratteMid, n.fratteWest, n.naumachiaN, n.aureliaSeptJct], insula),
    way("street", undefined, 6.5, [n.portuensisSouthIn, n.portuensisWestLink, n.codetanusE], insula),
    way("street", undefined, 6.0, [n.aureliaClimbMid, n.millsAccess, n.millsYard]),

    // Extra-mural pedestrian path outside the south Aurelian Wall through Horti Caesaris up to Lucus Furrinae.
    way("footway", undefined, 4.5, [n.portaPortuensisOut, n.furrinaPathS, n.furrinaPathMid, n.furrinaGate]),
  ];
}
