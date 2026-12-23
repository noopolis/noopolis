// AD 320 Esquiline Part B (Esquiline plateau and Sessorium) streets, squares and gardens from the Public Domain Lanciani
// Forma Urbis Romae Tavole 23, 24, 30, 31 and 32. Only names the plates or the sources give are used (Clivus Suburanus,
// Via Labicana, Via Praenestina, Via Tiburtina, Via Merulana, Vicus Fori Esquilini); other streets stay unnamed. Every row carries `esquilineB` so ROME_HIDE_ESQUILINE_B=1
// leaves it out and the earlier districts stay byte-identical.
import type { CityProjection } from "@noopolis/model";
import type { CoverKind, WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { rectRing } from "./city-map-bake-rome-monuments.ts";

interface EsquilineBCover { kind: CoverKind; name?: string; rings: P[][]; esquilineB: true }
interface EsquilineBWay { kind: WayKind; name?: string; widthM?: number; fabric?: "insula" | "domus"; alley?: true; points: P[]; esquilineB: true }

/** The market square outside Porta Esquilina, the square of Spes Vetus and the imperial horti of Regio V. */
export function buildEsquilineBCovers(proj: CityProjection): EsquilineBCover[] {
  const sq = (lat: number, lon: number, w: number, d: number, deg: number, kind: CoverKind, name?: string): EsquilineBCover => {
    const [x, z] = proj.project(lat, lon);
    return { kind, ...(name && { name }), rings: [rectRing(x, z, w, d, deg)], esquilineB: true };
  };
  const park = (ring: readonly (readonly [number, number])[], kind: CoverKind, name: string): EsquilineBCover =>
    ({ kind, name, rings: [ring.map(([lat, lon]) => proj.project(lat, lon))], esquilineB: true });
  return [
    sq(41.89549, 12.50285, 62, 34, 14, "square", "Forum Esquilinum"),
    sq(41.89143, 12.51472, 36, 42, 21, "square", "Ad Spem Veterem"),
    // The horti fill the ground the plates give them, up to the streets, the scarps and the city wall.
    park([[41.89464, 12.50326], [41.89448, 12.5043], [41.89402, 12.50573], [41.89378, 12.50638], [41.89312, 12.50733], [41.8931, 12.50747], [41.89284, 12.50789], [41.89263, 12.50807], [41.89228, 12.50822], [41.89185, 12.50816], [41.89183, 12.50753], [41.89174, 12.50576], [41.89171, 12.50358], [41.89178, 12.50317], [41.89333, 12.5031]], "garden", "Horti Lamiani"),
    park([[41.89161, 12.50307], [41.89165, 12.50576], [41.89177, 12.50813], [41.89107, 12.50729], [41.89106, 12.50715], [41.89078, 12.50539], [41.89078, 12.50344], [41.89089, 12.503]], "garden", "Horti Maiani"),
    park([[41.89519, 12.50894], [41.89591, 12.50857], [41.89622, 12.50868], [41.89676, 12.51042], [41.89684, 12.51052], [41.89647, 12.51112], [41.89553, 12.51205], [41.89457, 12.51306], [41.89378, 12.51385], [41.89333, 12.51371], [41.89312, 12.51297], [41.89305, 12.51221], [41.8935, 12.5114], [41.8945, 12.51052], [41.89474, 12.50937]], "garden", "Horti Liciniani"),
    park([[41.88942, 12.51606], [41.89006, 12.51563], [41.89049, 12.51493], [41.89073, 12.51514], [41.88986, 12.51716], [41.88912, 12.51878], [41.88836, 12.5178], [41.88785, 12.5171], [41.88767, 12.51636], [41.88771, 12.51576], [41.88801, 12.51565], [41.88843, 12.51552], [41.889, 12.51568]], "garden", "Horti Variani"),
    park([[41.89519, 12.50152], [41.8951, 12.50282], [41.89453, 12.5028], [41.89367, 12.50268], [41.89284, 12.5026], [41.89284, 12.50176], [41.8936, 12.5014], [41.89365, 12.50112], [41.89425, 12.50112], [41.89436, 12.5015]], "garden", "Horti Maecenatis"),
    park([[41.8921, 12.51417], [41.89238, 12.51422], [41.89258, 12.5149], [41.89218, 12.51517], [41.89173, 12.51506], [41.89167, 12.5146]], "garden", "Horti Epaphroditiani"),
    park([[41.89698, 12.50448], [41.89716, 12.50545], [41.89657, 12.50601], [41.89626, 12.5049]], "garden", "Horti Tauriani"),
    park([[41.8951, 12.50411], [41.89498, 12.50453], [41.89488, 12.50509], [41.89538, 12.50661], [41.8954, 12.50678], [41.89593, 12.50749], [41.89609, 12.50789], [41.89529, 12.5086], [41.89471, 12.50835], [41.89405, 12.50803], [41.8946, 12.50601], [41.89502, 12.50435]], "garden", "Campus Esquilinus"),
    // The paved floor of the sanctuary of Isis runs on round its walls (Tav. 30).
    sq(41.891188, 12.50025, 92, 68, -74.6, "square"),
    // The paved precinct of the Baths of Helena and their cistern (its line is reconstructed), and the basalt paving round
    // the tomb of Eurysaces outside the gate (Tav. 32).
    { kind: "square", rings: [([[41.88967, 12.51354], [41.89032, 12.51378], [41.89047, 12.51421], [41.89014, 12.51453], [41.89008, 12.51447], [41.88954, 12.5143]] as const).map(([lat, lon]) => proj.project(lat, lon))], esquilineB: true },
    sq(41.89142, 12.51549, 30, 40, 21, "square"),
    // Outside Porta Praenestina, in the fork of the two roads.
    park([[41.89143, 12.51573], [41.89144, 12.51876], [41.89024, 12.51876], [41.89125, 12.51584]], "garden", "Horti Torquatiani"),
    // Planted beds on both sides of the pillared walk of the Horti Lamiani.
    ...[41.8932, 41.8929, 41.8926].flatMap((lat) => [12.50408, 12.50474].map((lon) => sq(lat, lon, 14, 6, -80, "flowerbed"))),
  ];
}

/** The gardens, lawns and squares whose ground lies in one graded terrace each. */
export const esquilineBTerraces = (proj: CityProjection): P[][] =>
  buildEsquilineBCovers(proj).filter((c) => c.kind !== "flowerbed").map((c) => c.rings[0]!);

/** Regio V street graph, joined to the Clivus Suburanus and to Part A's Via Labicana at the foot of the Oppian. */
export function buildEsquilineBWays(proj: CityProjection, a: { esquilineE: P; labicanaE: P; patricius: P }): EsquilineBWay[] {
  const p = (lat: number, lon: number): P => proj.project(lat, lon);
  const way = (kind: WayKind, name: string | undefined, widthM: number, points: P[], fabric?: "insula" | "domus"): EsquilineBWay =>
    ({ kind, ...(name && { name }), widthM, points, ...(fabric && { fabric }), esquilineB: true });
  const clivusN = p(41.895828, 12.500298), forumW = p(41.89576, 12.50232), fork = p(41.89549, 12.50285), labicanaA = p(41.89503, 12.50318);
  const bufaloS = p(41.89352, 12.5081), bufaloN = p(41.8945, 12.50845), tiburN = p(41.89655, 12.5077);
  const valleyM = p(41.88956, 12.50261), valleyE = p(41.890087, 12.510445), spes = p(41.8915, 12.51447), laneS = p(41.891923, 12.512699);
  const walkS = p(41.88976, 12.505096), marketS = p(41.8962, 12.50218), marketN = p(41.89784, 12.50347), walkN = p(41.894602, 12.505165), walkM = p(41.89267, 12.50439), merulanaM = p(41.89284, 12.50277);
  const auditoriumW = p(41.893935, 12.50044), saleW = p(41.8923, 12.500049), aufidiaW = p(41.889814, 12.515194), cisternaE = p(41.890387, 12.514677), iseumS = p(41.890768, 12.49937);
  const auditoriumN = p(41.893969, 12.5008), aufidiaN = p(41.889961, 12.515488), macellumS = p(41.89664, 12.50205), castrenseN = p(41.88826, 12.5153);
  const praeW = p(41.891506, 12.515223), labW = p(41.891374, 12.515157), sessorium = p(41.88915, 12.51553);
  // A street that passes under an aqueduct does so square to it, through the middle of one arch.
  return [
    // Clivus Suburanus from the Subura through Porta Esquilina (the Arch of Gallienus) to the Forum Esquilinum (Tav. 23).
    way("main", "Clivus Suburanus", 6.5, [a.esquilineE, clivusN, p(41.895778, 12.501358), forumW, fork], "insula"),
    // Via Labicana: south of the Nymphaeum of Alexander along the plateau to Porta Praenestina (Tav. 24, 31, 32).
    way("main", "Via Labicana", 8, [
      fork, labicanaA, p(41.89494, 12.5038), walkN, p(41.894065, 12.506676), bufaloS, p(41.89269, 12.510377), laneS, spes,
    ], "insula"),
    way("main", "Via Labicana", 5.5, [spes, labW, p(41.89131, 12.5154), p(41.89105, 12.5162), p(41.8904, 12.5181), p(41.8901, 12.519)]),
    way("main", "Via Praenestina", 5.5, [spes, praeW, p(41.891545, 12.5154), p(41.89152, 12.5162), p(41.8915, 12.519)]),
    // Via Tiburtina: north of the Nymphaeum to Porta Tiburtina (Tav. 24).
    way("main", "Via Tiburtina", 8, [fork, p(41.89572, 12.50345), p(41.89598, 12.505), tiburN, p(41.89746, 12.51031), p(41.89775, 12.5109)], "insula"),
    // The paved street of the market building and its loop back to the Via Tiburtina (Tav. 23).
    way("street", undefined, 6.5, [forumW, marketS, macellumS, p(41.89731, 12.50257), p(41.8979, 12.5031), marketN, p(41.89755, 12.5054), tiburN], "insula"),
    // Vicus Fori Esquilini: the wide paved street east of the market (Tav. 23).
    way("street", "Vicus Fori Esquilini", 7, [marketS, p(41.89655, 12.5023), p(41.89684, 12.5025), p(41.8975, 12.50303), marketN], "insula"),
    // Via Merulana: straight south from the Forum Esquilinum between the gardens (Tav. 23, 30), down to the valley road.
    way("street", "Via Merulana", 6.5, [labicanaA, p(41.89402, 12.50291), merulanaM, p(41.892228, 12.502712), p(41.89137, 12.50263), p(41.89023, 12.50262), valleyM], "domus"),
    // The paved lane past the Sette Sale and the west side of the Iseum (Tav. 30).
    way("street", undefined, 6, [clivusN, auditoriumW, p(41.8938, 12.50045), p(41.892576, 12.500163), saleW, p(41.891573, 12.499747), iseumS, p(41.88948, 12.49925)], "domus"),
    // The valley road under the gardens from the Colosseum valley to Spes Vetus (Tav. 31 "strada spaziosa").
    way("main", undefined, 8, [a.labicanaE, p(41.88948, 12.49925), valleyM, walkS, p(41.890134, 12.50646), valleyE, p(41.890909, 12.512704), spes], "domus"),
    // Lanes of the Horti Liciniani: past the Vicus Licinianus to the domed hall and back to the Via Labicana (Tav. 24).
    way("street", undefined, 5.5, [bufaloS, bufaloN, p(41.8953, 12.5088), p(41.896157, 12.508058), p(41.89631, 12.50795), tiburN]),
    way("street", undefined, 5.5, [bufaloN, p(41.894387, 12.510074), p(41.894002, 12.510728), p(41.89345, 12.51122), p(41.89269, 12.510377)], "domus"),
    way("street", undefined, 5, [laneS, p(41.8923, 12.51299), p(41.89305, 12.51245), p(41.8937, 12.51215), p(41.893786, 12.512047)], "domus"),
    // The paved road inside the city wall through the Horti Liciniani, past the castellum of the aqueducts (Tav. 24).
    way("street", undefined, 5, [p(41.89746, 12.51031), p(41.897083, 12.510468), p(41.896922, 12.510553), p(41.89671, 12.51057), p(41.89616, 12.51112), p(41.89503, 12.512), p(41.8946, 12.51265), p(41.89367, 12.51297), p(41.89305, 12.51245)]),
    // The pillared walk through the Horti Lamiani (Tav. 24, 31) and a reconstructed way in from the Via Merulana.
    way("footway", undefined, 3.5, [walkN, p(41.8934, 12.50462), walkM, p(41.892128, 12.504616), p(41.89177, 12.50489), p(41.8908, 12.50489), walkS]),
    way("footway", undefined, 3, [p(41.892228, 12.502712), p(41.892128, 12.504616)]),
    // Short ways in to the hall of Maecenas, the cistern of the Sette Sale and the domus of Aufidia.
    way("footway", undefined, 2.5, [auditoriumW, auditoriumN]),
    way("footway", undefined, 2.5, [saleW, p(41.892359, 12.499822)]),
    way("footway", undefined, 2.5, [aufidiaW, aufidiaN]),
    // The paved road beside the cistern to the Sessorium and the Castrense (Tav. 32), and the lane south of the baths.
    way("street", undefined, 6.5, [spes, p(41.890947, 12.514139), p(41.890787, 12.514333), cisternaE, aufidiaW, p(41.88963, 12.51536), sessorium, p(41.888608, 12.51543), castrenseN], "domus"),
    way("street", undefined, 6, [valleyE, p(41.88958, 12.511936), p(41.889405, 12.512107), p(41.88937, 12.5127), p(41.88895, 12.5143), sessorium], "domus"),
    // On to the drawn doors, each way ending at the foot of the steps: the city gate of the Castrense, the south gate of the
    // market, the porch of the hall of Maecenas, the palace hall and the great aula, the court of the baths, the house of
    // Aufidia, the pylon gate of Isis and the terrace of the Horti Lamiani.
    way("street", undefined, 6.5, [castrenseN, p(41.888228, 12.515115), p(41.888155, 12.515053)]),
    way("footway", undefined, 3, [macellumS, p(41.896614, 12.501997), p(41.896679, 12.501855)]),
    way("footway", undefined, 2.5, [auditoriumN, p(41.893879, 12.501115), p(41.893816, 12.501436), p(41.893901, 12.501469)]),
    way("footway", undefined, 4, [sessorium, p(41.889103, 12.515925)]),
    way("footway", undefined, 4, [castrenseN, p(41.888349, 12.515468)]),
    way("footway", undefined, 3, [cisternaE, p(41.89021, 12.514745), p(41.890112, 12.5146), p(41.889806, 12.514302)]),
    way("footway", undefined, 2.5, [aufidiaN, p(41.890169, 12.515708)]),
    way("footway", undefined, 4, [iseumS, p(41.89083, 12.500116)]),
    way("footway", undefined, 3, [walkM, p(41.892669, 12.504882)]),
    // The alley up the Cispian between the older houses, from the Vicus Patricius to the stair of the Odyssey house.
    { ...way("footway", undefined, 1.8, [
      a.patricius, p(41.896029, 12.49417), p(41.895962, 12.494306), p(41.895917, 12.494356), p(41.895851, 12.49462), p(41.895845, 12.494667), p(41.895892, 12.494702), p(41.895944, 12.494728),
    ]), alley: true },
  ];
}
