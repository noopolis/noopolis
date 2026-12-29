// AD 320 Quirinal, Viminal, Pincian and eastern Via Lata (Regiones VI and VII) streets, squares and gardens from the Public
// Domain Lanciani Forma Urbis Romae Tavole 2, 3, 9, 10, 11, 15, 16, 17 and 22. Only names the plates or the sources give are
// used (Alta Semita, Vicus Longus, Vicus Patricius, Vicus Portae Viminalis, Via Salaria, Via Nomentana, Via Salaria Vetus,
// Vicus Caprarius, Vicus Corneliorum); other streets stay unnamed. Every row carries `quirinal` so ROME_HIDE_QUIRINAL=1
// leaves it out and the earlier districts stay byte-identical.
import type { CityProjection } from "@noopolis/model";
import type { CoverKind, WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { P } from "./city-map-geometry.ts";
import { rectRing } from "./city-map-bake-rome-monuments.ts";

interface QuirinalCover { kind: CoverKind; name?: string; ghost?: true; bare?: true; rings: P[][]; quirinal: true }
interface QuirinalWay { kind: WayKind; name?: string; widthM?: number; fabric?: "insula" | "domus"; points: P[]; quirinal: true }
type Ring = readonly (readonly [lat: number, lon: number])[];

/** The courts of the great baths and temples, the Praetorian camp ground, the markets and the imperial horti of Regio VI. */
export function buildQuirinalCovers(proj: CityProjection): QuirinalCover[] {
  const sq = (lat: number, lon: number, w: number, d: number, deg: number, kind: CoverKind, name?: string): QuirinalCover => {
    const [x, z] = proj.project(lat, lon);
    return { kind, ...(name && { name }), rings: [rectRing(x, z, w, d, deg)], quirinal: true };
  };
  const area = (ring: Ring, kind: CoverKind, name?: string): QuirinalCover =>
    ({ kind, ...(name && { name }), rings: [ring.map(([lat, lon]) => proj.project(lat, lon))], quirinal: true });
  return [
    // The open precinct of the Baths of Diocletian inside its wall, the exedra and the round halls (Tav. 10, 17).
    area([[41.90375, 12.49457], [41.90549, 12.49699], [41.90313, 12.49968], [41.90132, 12.49708], [41.90172, 12.49612], [41.90204, 12.4956], [41.90242, 12.4951], [41.90302, 12.49476]], "square", "Area Thermarum Diocletiani"),
    // The paved court of the great temple of Serapis and the ground of the Baths of Constantine with their round forecourt (Tav. 16).
    sq(41.89875, 12.486037, 92, 129, 2.5, "square"),
    sq(41.8984, 12.48756, 124, 212, -3.8, "square"),
    sq(41.900807, 12.488035, 92, 65, 48.6, "square"),
    sq(41.901291, 12.490576, 68, 70, 31.6, "square"),
    sq(41.900464, 12.489011, 47, 34, -38.8, "square", "Area Arae Incendii Neroniani"),
    sq(41.90193, 12.48912, 46, 52, 0, "square"),
    sq(41.90295, 12.48128, 125, 85, 73, "square"),
    sq(41.90255, 12.4827, 73, 45, 73, "square"),
    // The open ground of the Praetorian camp, its city wall torn down by Constantine (Tav. 11).
    { ...area([[41.90449, 12.50722], [41.90505, 12.5094], [41.90535, 12.50985], [41.90705, 12.50897], [41.90889, 12.50808], [41.90833, 12.5058], [41.90803, 12.50475], [41.9075, 12.50465], [41.90448, 12.5061]], "square", "Campus Castrorum Praetoriorum"), bare: true },
    // Campus Agrippae behind the Porticus Vipsania (Tav. 15).
    sq(41.90103, 12.48205, 128, 74, 72.5, "garden", "Campus Agrippae"),
    // The horti of Sallust: the terrace of the obelisk, the valley floor with its water, the north terrace and the south slope (Tav. 3, 9, 10).
    area([[41.9092, 12.48855], [41.9095, 12.4899], [41.90976, 12.49075], [41.91038, 12.49192], [41.9096, 12.4926], [41.9082, 12.4927], [41.9071, 12.4926], [41.9066, 12.4901], [41.9069, 12.4889], [41.9082, 12.4886]], "garden", "Horti Sallustiani"),
    area([[41.9082, 12.4927], [41.9087, 12.4938], [41.9089, 12.4956], [41.90865, 12.4969], [41.9077, 12.4962], [41.90705, 12.49475], [41.9069, 12.4938], [41.9071, 12.4926]], "garden", "Vallis Sallustiana"),
    area([[41.91038, 12.49192], [41.91074, 12.4933], [41.91072, 12.49515], [41.91066, 12.4962], [41.91069, 12.4977], [41.9089, 12.4981], [41.90865, 12.4969], [41.9089, 12.4956], [41.9087, 12.4938], [41.9082, 12.4927], [41.9096, 12.4926]], "garden", "Horti Sallustiani"),
    area([[41.9066, 12.4901], [41.9071, 12.4926], [41.9069, 12.4938], [41.9064, 12.4938], [41.9056, 12.4929], [41.9055, 12.4905], [41.906, 12.4902]], "garden", "Horti Sallustiani"),
    // The horti of the Acilii and of Lucullus on the Pincian (Tav. 2, 9): the hill top along the wall, the terrace of the hemicycle and the west slope.
    area([[41.9078, 12.48535], [41.90922, 12.48795], [41.9092, 12.48855], [41.9082, 12.4886], [41.9069, 12.4889], [41.9066, 12.4901], [41.90635, 12.4901], [41.90635, 12.48615], [41.9068, 12.486]], "garden", "Horti Aciliorum"),
    area([[41.90885, 12.48385], [41.90775, 12.48515], [41.9068, 12.486], [41.9062, 12.4857], [41.90595, 12.4836], [41.9065, 12.48285], [41.90775, 12.4826], [41.90772, 12.48335], [41.909, 12.48355]], "garden", "Horti Lucullani"),
    area([[41.90595, 12.4836], [41.9062, 12.4857], [41.90595, 12.48572], [41.9045, 12.48572], [41.904, 12.4855], [41.9043, 12.48505], [41.9055, 12.4837]], "garden", "Horti Lucullani"),
    // The parade ground of the praetorian and urban cohorts between the agger and the camp (Tav. 10).
    area([[41.9069, 12.4997], [41.90735, 12.5011], [41.9069, 12.5028], [41.9061, 12.5039], [41.9047, 12.5043], [41.9042, 12.5035], [41.9045, 12.5014], [41.9052, 12.5008], [41.9063, 12.5001]], "grass", "Campus Cohortium Praetoriarum"),
    // The horti of Lollia south of the great baths and the green fringe of the agger (Tav. 10, 17).
    area([[41.9008, 12.4976], [41.90205, 12.49995], [41.9012, 12.5005], [41.90045, 12.4992], [41.90025, 12.498]], "garden", "Horti Lolliani"),
    area([[41.90675, 12.4988], [41.90612, 12.4992], [41.905, 12.4999], [41.9052, 12.50055], [41.9063, 12.4999], [41.9069, 12.4994]], "garden"),
    area([[41.9043, 12.5005], [41.903, 12.5014], [41.9033, 12.5021], [41.90455, 12.5012]], "garden"),
    // The gardens of the Quirinal houses and the slope under the temple of Quirinus (Tav. 16).
    area([[41.90105, 12.4865], [41.90175, 12.4872], [41.90205, 12.4881], [41.90145, 12.4882], [41.9008, 12.4872]], "garden", "Horti Quirinales"),
  ];
}

/** The ground inside the walls where the houses and plots of the district stand. */
export const quirinalWithin = (proj: CityProjection): P[] => ([
  [41.8978, 12.4836], [41.8978, 12.5095], [41.90044, 12.5083], [41.90396, 12.50697], [41.9045, 12.507], [41.9078, 12.5046], [41.90776, 12.5037], [41.90822, 12.50222], [41.90908, 12.50138],
  [41.91021, 12.4993], [41.9106, 12.49855], [41.91069, 12.49775], [41.91066, 12.4962], [41.91072, 12.49515], [41.91074, 12.4933], [41.91038, 12.49192], [41.90976, 12.49075], [41.9095, 12.49],
  [41.90934, 12.48808], [41.90818, 12.48596], [41.90766, 12.48518], [41.90868, 12.48396], [41.90952, 12.4825], [41.91033, 12.48152], [41.9104, 12.4796], [41.9002, 12.4796], [41.8978, 12.4821],
] as const).map(([lat, lon]) => proj.project(lat, lon));

/** The gardens, courts and platforms whose ground lies in one graded terrace each. */
export const quirinalTerraces = (proj: CityProjection): P[][] => buildQuirinalCovers(proj).map((c) => c.rings[0]!);

/** Street graph of Regiones VI and VII. Ends that meet the earlier network are joined to it by the bake (joinLanes). */
export function buildQuirinalWays(proj: CityProjection): QuirinalWay[] {
  const p = (lat: number, lon: number): P => proj.project(lat, lon);
  const way = (kind: WayKind, name: string | undefined, widthM: number, points: P[], fabric?: "insula" | "domus"): QuirinalWay =>
    ({ kind, ...(name && { name }), widthM, points, ...(fabric && { fabric }), quirinal: true });
  const hillS = p(41.8978, 12.48648), semitaA = p(41.89965, 12.48716), semitaB = p(41.90038, 12.48833), semitaC = p(41.90117, 12.4895), semitaD = p(41.90208, 12.49081), semitaE = p(41.90287, 12.49212);
  const susanna = p(41.90433, 12.49378), semitaF = p(41.90467, 12.49437), thesanN = p(41.905259, 12.495320), semitaG = p(41.90601, 12.49652), semitaH = p(41.90668, 12.49755), collinaIn = p(41.90692, 12.49828);
  const collinaOut = p(41.90738, 12.49888), nomentanaA = p(41.90785, 12.5004), nomentanaIn = p(41.9084, 12.50183), salariaA = p(41.90885, 12.49841), salariaIn = p(41.91055, 12.49803);
  const longusA = p(41.8975, 12.4893), longusB = p(41.89864, 12.49026), longusC = p(41.89934, 12.49088), longusD = p(41.90016, 12.49151), longusE = p(41.90127, 12.49237), longusF = p(41.90326, 12.49302), longusN = p(41.904030, 12.493916);
  const thermN = p(41.90357, 12.49412), thermX = p(41.90325, 12.49428), thermW = p(41.90285, 12.49448), exedraW = p(41.90209, 12.4949), exedraS = p(41.90121, 12.49537), viminalW = p(41.90051, 12.49573), viminalA = p(41.9008, 12.49663), viminalB = p(41.90127, 12.49773);
  const viminalC = p(41.90196, 12.49908), viminalD = p(41.90242, 12.50017), viminalIn = p(41.902614, 12.500963), viminalOut = p(41.902804, 12.501461), campW = p(41.9036, 12.5033), campGate = p(41.90597, 12.50446);
  const patriciusA = p(41.8978, 12.4948), patriciusB = p(41.89871, 12.49637), patriciusC = p(41.8994, 12.4971), patriciusD = p(41.9001, 12.49773), patriciusE = p(41.90116, 12.49898), patriciusF = p(41.898876, 12.496524), pictorum = p(41.90016, 12.49686);
  const fortunasN = p(41.906813, 12.497948), fortunasA = p(41.9059, 12.49855), fortunasB = p(41.90491, 12.49898), fortunasC = p(41.90395, 12.49925), fortunasS = p(41.90315, 12.50017);
  const veterisN = p(41.90826, 12.48725), pincianaIn = p(41.9091, 12.48828), veterisB = p(41.90687, 12.48608), veterisC = p(41.90628, 12.48588), veterisD = p(41.90483, 12.48589), veterisE = p(41.90378, 12.48577), veterisS = p(41.90308, 12.4855);
  const virgoN = p(41.90262, 12.48395), caprariusB = p(41.89981, 12.48394), caprariusC = p(41.89922, 12.48425), caprariusD = p(41.89858, 12.48444), caprariusS = p(41.8978, 12.48477);
  const cavoN = p(41.9035, 12.4887), cavoW = p(41.9029, 12.4868), suariumE = p(41.90221, 12.48352), suariumN = p(41.902115, 12.483792), latinE = p(41.9012, 12.4846);
  const subagerM = p(41.90075, 12.50364), pomeriumN = p(41.902720, 12.507001);
  return [
    // Alta Semita along the ridge of the Quirinal from the Baths of Constantine to Porta Collina (Tav. 10, 16).
    way("main", "Alta Semita", 8, [semitaA, semitaB, semitaC, semitaD, semitaE, susanna, semitaF, thesanN, semitaG, semitaH, fortunasN, collinaIn, collinaOut], "domus"),
    way("main", "Via Nomentana", 7, [collinaOut, nomentanaA, nomentanaIn, p(41.90876, 12.50236), p(41.9096, 12.5036)]),
    way("main", "Via Salaria", 7, [collinaOut, salariaA, salariaIn, p(41.91099, 12.4981), p(41.912, 12.4982)]),
    // Vicus Corneliorum between the temple of Serapis and the Baths of Constantine, down to the Via Lata quarter (Tav. 16).
    way("street", "Vicus Corneliorum", 5, [hillS, p(41.8984, 12.48681), p(41.8992, 12.48684), semitaA]),
    // The street of the Porta Sanqualis down the west slope past the great stairs of Serapis (Tav. 16).
    way("street", undefined, 5, [semitaA, p(41.89953, 12.4866), p(41.89945, 12.4857), p(41.8993, 12.4848), caprariusC]),
    // Vicus Longus in the valley between the Quirinal and the Viminal (Tav. 10, 16, 22).
    way("street", "Vicus Longus", 6.5, [p(41.8974, 12.4895), longusA, longusB, longusC, longusD, longusE, p(41.90225, 12.49275), longusF, p(41.903429, 12.493068), longusN, susanna], "insula"),
    // Round the great exedra to the Vicus Portae Viminalis (Tav. 10, 17).
    way("street", undefined, 6.5, [longusF, p(41.90318, 12.4938), thermX, thermW, exedraW, exedraS, viminalW], "insula"),
    way("street", undefined, 6.5, [longusN, thermN, thermX]),
    way("main", "Vicus Portae Viminalis", 7, [longusD, p(41.90025, 12.4938), viminalW, p(41.900559, 12.495952), viminalA, viminalB, viminalC, viminalD, viminalIn, viminalOut], "insula"),
    way("street", undefined, 6.5, [viminalOut, campW, p(41.90424, 12.5051), campGate], "insula"),
    way("street", undefined, 6.5, [subagerM, p(41.90015, 12.5054), p(41.8985, 12.5078), p(41.8979, 12.5092), p(41.897411, 12.510225)], "insula"),
    way("street", undefined, 6, [campGate, p(41.9066, 12.5038), p(41.9075, 12.5022), nomentanaA], "insula"),
    // Vicus Subager outside the wall of the agger, and the lanes on to the road inside the city wall (Tav. 17; the lanes are reconstructed).
    way("street", "Vicus Subager", 6, [viminalOut, p(41.90227, 12.50278), p(41.90151, 12.50321), subagerM, p(41.90016, 12.50384), p(41.89876, 12.5038), p(41.89784, 12.50347)], "insula"),
    way("street", undefined, 5.5, [subagerM, p(41.90112, 12.50412), p(41.9022, 12.5059), pomeriumN], "insula"),
    way("street", undefined, 5, [p(41.90424, 12.5051), p(41.9041, 12.5067), pomeriumN, p(41.90135, 12.50755), p(41.90028, 12.50818), p(41.8985, 12.50925), p(41.89803, 12.50945), p(41.8979, 12.5092)]),
    way("street", undefined, 5, [campGate, p(41.90612, 12.5054), p(41.9067, 12.5078)]),
    // Vicus Patricius on past the Baths of Novatus up to the Viminal gate, and the slope named after it (Tav. 17).
    way("street", "Vicus Patricius", 6.5, [patriciusA, p(41.89804, 12.49533), patriciusB, patriciusF, patriciusC, patriciusD, patriciusE, viminalC], "insula"),
    way("street", "Clivus a Vico Patricio ad Thermas", 5.5, [patriciusF, pictorum, viminalA], "insula"),
    way("street", undefined, 5.5, [patriciusC, p(41.89895, 12.4984), p(41.8994, 12.5002), p(41.9012, 12.5011), viminalIn], "domus"),
    // The street of the three temples of Fortune inside the agger (Tav. 10).
    way("street", "Vicus ad Tres Fortunas", 6, [fortunasN, p(41.906588, 12.498078), fortunasA, fortunasB, fortunasC, fortunasS, viminalD], "domus"),
    way("street", undefined, 5.5, [thesanN, p(41.90515, 12.49545), p(41.90585, 12.49683), p(41.90535, 12.4978), fortunasB]),
    // Via Salaria Vetus from Porta Pinciana down to the Aqua Virgo and the Vicus Caprarius (Tav. 9, 15, 16).
    way("main", "Via Salaria Vetus", 6.5, [p(41.9105, 12.4882), p(41.90984, 12.48833), pincianaIn, veterisN, veterisB, veterisC, veterisD, veterisE, veterisS, p(41.90275, 12.48485), virgoN, suariumN, p(41.90197, 12.48375), latinE], "insula"),
    way("street", "Vicus Caprarius", 6, [latinE, p(41.9009, 12.48414), p(41.9002, 12.48364), caprariusB, caprariusC, caprariusD, caprariusS], "insula"),
    // The valley street under the Quirinal to the Alta Semita (Tav. 9, 16; its east half is reconstructed).
    way("street", undefined, 6, [veterisS, cavoW, cavoN, p(41.90425, 12.4905), p(41.9047, 12.4923), susanna], "insula"),
    way("street", undefined, 5.5, [veterisD, p(41.9049, 12.4882), p(41.90425, 12.4905)], "insula"),
    way("street", undefined, 5.5, [cavoN, p(41.90285, 12.4902), semitaD]),
    // From the Via Lata past the markets of the seventh region to the Aqua Virgo (Tav. 9, 15).
    way("street", undefined, 6, [p(41.90207, 12.48), p(41.90207, 12.48203), suariumE, suariumN], "insula"),
    way("street", undefined, 6, [p(41.90372, 12.47933), p(41.90395, 12.4817), p(41.9036, 12.48335), suariumE], "insula"),
    // Paths of the horti: along the valley of Sallust, over the north terrace and on the Pincian.
    way("footway", undefined, 3, [p(41.9047, 12.4923), p(41.90615, 12.49195), p(41.9073, 12.4921), p(41.90785, 12.4935), p(41.9081, 12.4953), p(41.9083, 12.49625), p(41.90875, 12.4967), salariaA]),
    way("footway", undefined, 3, [p(41.9073, 12.4921), p(41.909, 12.4925), p(41.9095, 12.4942), p(41.90935, 12.4958), p(41.90875, 12.4967)]),
    way("footway", undefined, 3, [veterisB, p(41.9071, 12.4851), p(41.90735, 12.48425), p(41.9067, 12.4841), veterisC]),
    // Into the court of the great baths on both sides of the exedra and round the bath block to the north-east door.
    way("footway", undefined, 4, [thermW, p(41.902906, 12.4948), p(41.903411, 12.495572), p(41.90375, 12.49545), p(41.9052, 12.49702), p(41.904225, 12.498215), p(41.90432, 12.49836), p(41.90439, 12.49847), fortunasC]),
    way("footway", undefined, 4, [exedraS, p(41.901707, 12.496136), p(41.902242, 12.496952), p(41.9018, 12.49748), p(41.90305, 12.4994), p(41.904225, 12.498215)]),
    way("footway", undefined, 4, [p(41.903411, 12.495572), p(41.902826, 12.496262), p(41.902242, 12.496952)]),
  ];
}
