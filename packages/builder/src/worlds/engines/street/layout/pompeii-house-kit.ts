import { illuminated, ringArea, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { entryPiers, floorBorder, vault } from "./ancient-house-relief.ts";
import { houseFinishes } from "./pompeii-house-finishes.ts";
import { drawHouse } from "./ancient-house-kit.ts";
import { houseColumnOrder } from "./pompeii-house-column.ts";
import { floorMaterial, houseFloors } from "./pompeii-floors.ts";
import { drawStatueModel, solidsSink, statueModels } from "./pompeii-statues.ts";
import { drawCeiiFirstStyleFacade } from "./pompeii-abbondanza-pilot.ts";
import { drawPompeiiGardens, gardenOwnedRooms } from "./pompeii-garden-kit.ts";
import type { HouseRoom } from "./ancient-house-plan.ts";
import { course, jar } from "./ancient-shop-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import {
  drawBakeryCourt, drawHospitiumGuestRoom, drawKneadingRoom, drawLatrineRoom,
  drawStableRoom, drawStairRoom, drawWagonYard,
} from "./pompeii-bakery-hospitium-kit.ts";
import {
  POMPEII_BAKERY_SPECS, POMPEII_HOSPITIA_SPECS, POMPEII_THERMOPOLIA_SPECS, tabernaTradeFor,
} from "./pompeii-food-trade-data.ts";
import type { FitRecord, FitReport } from "./pompeii-food-trade-fit.ts";
import { drawTavernDining, drawThermopoliumRoom } from "./pompeii-food-trade-kit.ts";
import { drawBackStoreRoom, drawTabernaRoom } from "./pompeii-taberna-kit.ts";
import type { PompeiiHouse } from "./pompeii-house-plan.ts";
import { drawPompeiiWorkAndBathFittings } from "./pompeii-work-house-fittings.ts";
import type { Point3 } from "./street-path-types.ts";

const wood = "#774529", ivory = "#eee1c6", tuff = "#aa8f73", red = "#9e3824", marble = "#ece4d4";

function poet(m: CitySolids, id: string, cutaway: boolean): void {
  for (const [room, x, z, w, d] of [["3", -.9, -3.69, 5.62, 8.29], ["8", -1.82, 3.04, 4.27, 3.45], ["15", 8.31, 10.69, 5.03, 5.11]] as const) {
    m.tag(id + "/" + room + "/border");
    floorBorder(m, x, z, w, d);
  }
  m.tag(id + "/1/cave-canem");
  m.ground(-.71, -14.14, 1.31, 1.71, .024, ivory);
  for (const sign of [-1, 1]) {
    m.box(-.71 + sign * .62, .026, -14.14, .04, .008, 1.68, "#362829");
    m.box(-.71, .026, -14.14 + sign * .82, 1.24, .008, .04, "#362829");
  }
  m.tag(id + "/3/timber");
  for (const x of [-3.88, 2.14]) {
    if (!cutaway) m.box(x, 4.67, -3.69, .21, .33, 9.25, wood);
    for (const z of [-6.65, -1.62]) {
      m.box(x, 1.83, z, .23, .09, .26, wood);
      m.box(x, 1.92, z, .15, .1, .16, "#ae722f");
      m.box(x, 2.02, z, .058, .13, .06, illuminated("#ffbd61"));
    }
  }
  for (const i of [-1, 1]) {
    m.tag(id + "/2" + (i < 0 ? "a" : "b") + "/stock");
    const x = i < 0 ? -4.86 : 3.25;
    m.box(x, 0, -10.3, 2.85, .89, .73, wood);
    for (let j = 0; j < 4; j++) jar(m, x - 1 + j * .63, .89, -10.3, .16, j % 2 ? "#c5834f" : "#7f3928");
  }
  m.tag(id + "/8/table");
  m.box(-3.1, 0, 3.21, 1.3, .81, .56, wood);
  m.box(-3.1, .81, 3.21, 1.46, .08, .68, ivory);
  jar(m, -3.55, .89, 3.21, .13, "#965f35");
  m.tag(id + "/4/stairs");
  for (let i = 0; i < 12; i++) m.box(2.76 + i * .21, 0, -7.54, .21, .22 * (i + 1), .87, wood);
}

// Attested features of the House of the Faun (VI.12.2): Bronze Dancing Faun statuette on marble plinth in main
// impluvium 27, marble puteal, and the twin red-stuccoed Corinthian columns framing the Alexander Exedra 37.
function faunDetails(m: CitySolids, id: string, h: number, wallCap?: number): void {
  m.tag(id + "/27/faun-statue");
  const fx = -10.16, fz = -8.91;
  m.box(fx, -.18, fz, .76, .34, .76, marble);
  // The bronze dancing satyr of the atrium on a moulded plinth (pompeii-statues.ts, record faun-dancing-satyr).
  drawStatueModel(solidsSink(m), { ...statueModels["faun-dancing-satyr"]!, plinthM: .76 }, { x: fx, y: .16, z: fz, yaw: 0 });
  // Marble wellhead (puteal) on the south axis behind the main impluvium.
  course(m, fx, .01, -5.85, .36, .31, .68, marble, 14);
  m.oval(fx, .70, -5.85, .24, .24, "#382723", 12);

  // Twin red-stuccoed Corinthian columns framing the Alexander Mosaic Exedra 37 threshold.
  m.tag(id + "/37/exedra-columns");
  const top = wallCap !== undefined ? Math.min(h, wallCap) : h;
  const shaftTop = Math.max(1.5, top - .52);
  for (const cx of [-10.85, -7.19]) {
    m.box(cx, 0, 24.42, .56, .24, .56, marble);
    course(m, cx, .24, 24.42, .24, .21, .12, marble, 16);
    course(m, cx, .36, 24.42, .21, .185, shaftTop - .52, red, 16);
    course(m, cx, shaftTop - .16, 24.42, .185, .26, .16, ivory, 16);
    m.box(cx, shaftTop, 24.42, .52, .28, .52, ivory);
  }
}

// Attested features of the House of the Ceii (I.6.15): cocciopesto/amphora-rim impluvium border & marble puteal.
function ceiiDetails(m: CitySolids, id: string): void {
  m.tag(id + "/b/puteal");
  course(m, 2.72, .01, -7.05, .32, .28, .62, ivory, 14);
  m.oval(2.72, .64, -7.05, .21, .21, "#382723", 12);
}

function workplace(m: CitySolids, stair: boolean, detail: boolean, cutaway: boolean): void {
  if (stair) {
    if (!detail) return;
    for (let i = 0; i < 8; i++) {
      m.box(-4.84, 0, .39 + i * .32, .8, .19 * (i + 1), .32, wood);
      m.box(-3.86, 1.61 + .19 * i, 2.63 - i * .24, .62, .1, .24, wood);
      m.box(-3.86, 1.48 + .19 * i, 2.63 - i * .24, .12, .14, .24, "#5d3522");
    }
    m.box(-4.36, 1.37, 2.68, 1.82, .15, .24, wood);
    m.box(-3.87, 2.89, .94, 1.16, .15, .85, wood);
    m.tag("r7-i12-p20/g/latrine");
    m.box(-3.8, 0, 1.82, .81, .41, .58, tuff);
    m.oval(-3.8, .417, 1.82, .18, .13, "#47342c");
    m.box(-3.8, .01, 1.18, .13, .02, .72, "#725a4a");
    return;
  }
  const yaw = -Math.PI * .23;
  if (!detail) {
    m.box(-1.34, 2.87, -3.61, 6.83, .17, .97, wood, yaw);
    m.box(-1.56, 3.94, -3.87, 6.83, .09, .09, wood, yaw);
    return;
  }
  if (!cutaway) {
    for (let i = -5; i <= 5; i++) {
      m.box(-1.56 + i * .49, 3.04, -3.87 - i * .43, .08, .91, .08, wood);
      if (i % 2 === 0) m.box(-1.27 + i * .49, 2.68, -3.51 - i * .43, .13, .19, 1.24, wood, yaw);
    }
  }
  // Five ground-floor cells: excavated tuff masonry beds with integral raised stone pillows (zero other furniture).
  // Reconstructed upper floor (omitted on ground cutaway): wooden beds, not stone.
  for (const [x, z] of [[-2.29, 2.86], [-.34, 2.91], [1.82, 2.92], [.01, -2.16], [2.02, -3.18]] as const) {
    m.box(x, 0, z, 1, .48, 1.91, tuff);
    m.box(x, .48, z, 1.04, .08, 1.94, ivory);
    m.box(x, .56, z + Math.sign(z) * .78, 1, .1, .34, ivory);
    if (!cutaway) {
      m.box(x, 3.04, z, .94, .38, 1.86, wood);
      m.box(x, 3.42, z, .92, .14, 1.84, ivory);
      m.box(x, 3.56, z + Math.sign(z) * .72, .84, .12, .32, "#b5704a");
    }
  }
  course(m, -.25, 2.24, .48, .11, .21, .13, "#ad753a");
  m.box(-.25, 2.37, .48, .07, .15, .07, illuminated("#ffca75"));
}

function foodTradeMaterials(plan: PompeiiHouse): Record<string, Material> {
  const out: Record<string, Material> = {};
  const bak = POMPEII_BAKERY_SPECS[plan.id];
  const bar = POMPEII_THERMOPOLIA_SPECS[plan.id];
  const hosp = POMPEII_HOSPITIA_SPECS[plan.id];
  const hybrid = Boolean(bak?.domusHybrid || bar?.domusHybrid);
  const isFoodTrade = Boolean(bak || bar || hosp || plan.planKind === "shop-dwelling");
  for (const r of plan.rooms) {
    if (r.upper) continue;
    const key = `${plan.id}/${r.id}/floor`;
    const shopRoom = r.use === "taberna" || r.use === "shop" || Boolean(r.counter);
    // A domus that carries a bar or bakery keeps its domestic finishes: only the trade rooms get shop floors.
    const stable = Boolean(bak?.stable && r.use === "store" && Math.abs(ringArea(r.ring)) >= 14);
    if (hybrid && !shopRoom && r.use !== "bakery" && !stable) continue;
    if (r.use === "bakery" || hosp?.yardRooms?.includes(r.id)) out[key] = "#958376";
    else if (hosp?.stableRooms?.includes(r.id) || stable) out[key] = "#958778";
    else if (r.use === "triclinium" && isFoodTrade) out[key] = "#ede0c9";
    else if (shopRoom || isFoodTrade) {
      if (r.use !== "garden") out[key] = shopRoom ? floorMaterial("earth") : "#b58670";
    }
  }
  return out;
}

function furnishFoodTradeRoom(
  m: CitySolids, plan: PompeiiHouse, room: HouseRoom, detail: boolean, wallCap?: number, report?: FitReport,
): boolean {
  if (room.counter) {
    drawThermopoliumRoom(m, plan, room, detail, report);
    return true;
  }
  const bak = POMPEII_BAKERY_SPECS[plan.id];
  if (room.use === "bakery") {
    drawBakeryCourt(m, room, bak?.mills ?? 2, detail, report && ((r) => report({ ...r, attested: Boolean(bak?.attested) })));
    return true;
  }
  if (!detail) return false;
  const hosp = POMPEII_HOSPITIA_SPECS[plan.id];
  if (hosp) {
    if (hosp.yardRooms?.includes(room.id)) { drawWagonYard(m, room); return true; }
    if (hosp.stableRooms?.includes(room.id)) { drawStableRoom(m, room); return true; }
    if (hosp.diningRooms?.includes(room.id)) { drawTavernDining(m, room); return true; }
    if (room.use === "cubiculum") { drawHospitiumGuestRoom(m, room); return true; }
    if (room.use === "shop") {
      drawThermopoliumRoom(m, plan, { ...room, counter: { dolia: 3, straight: false, shape: "L", lararium: true } }, true, report);
      return true;
    }
    if (room.use === "taberna") { drawTabernaRoom(m, room, "wine", wallCap, report); return true; }
    if (room.use === "latrine") { drawLatrineRoom(m, room); return true; }
    if (room.use === "stairs") { drawStairRoom(m, room, wallCap); return true; }
    if (room.use === "store") { drawBackStoreRoom(m, room); return true; }
    return false;
  }
  const bar = POMPEII_THERMOPOLIA_SPECS[plan.id];
  // Atrium, tablinum, peristyle, cubicula and triclinia of a domus hybrid stay domestic: the bar or bakery owns only its shop rooms.
  const hybrid = Boolean(bak?.domusHybrid || bar?.domusHybrid);
  if (bak) {
    if (room.use === "taberna") { drawTabernaRoom(m, room, "bread", wallCap, report); return true; }
    if (room.use === "room" && !hybrid) { drawKneadingRoom(m, room); return true; }
    if (room.use === "store") {
      if (bak.stable && Math.abs(ringArea(room.ring)) >= 14) drawStableRoom(m, room);
      else drawBackStoreRoom(m, room);
      return true;
    }
  }
  if (bar && !hybrid) {
    if (room.use === "triclinium" && !(plan.id === "r1-i8-p9" && (room.id === "3" || room.id === "10"))) {
      return drawTavernDining(m, room);
    }
    if (room.use === "room") { drawTavernDining(m, room); return true; }
    if (room.use === "stairs") { drawStairRoom(m, room, wallCap); return true; }
    if (room.use === "store") { drawBackStoreRoom(m, room); return true; }
  }
  if (room.use === "taberna") {
    drawTabernaRoom(m, room, tabernaTradeFor(plan.id), wallCap, report);
    return true;
  }
  if (room.use === "latrine") { drawLatrineRoom(m, room); return true; }
  if (room.use === "stairs" && plan.special !== "poet") { drawStairRoom(m, room, wallCap); return true; }
  if (room.use === "store" && plan.planKind === "shop-dwelling") { drawBackStoreRoom(m, room); return true; }
  return false;
}

export interface PompeiiHouseMeshOptions {
  wallCap?: number | undefined;
  building?: MapBuilding | undefined;
  /** Receives one record per food-trade fixture group, so a dropped or shrunk fixture never goes unreported. */
  onFit?: (record: FitRecord) => void;
}

export function pompeiiHouseMesh(
  plan: PompeiiHouse,
  detail: boolean,
  materials?: Readonly<Record<string, Material>>,
  opts?: PompeiiHouseMeshOptions,
): CitySolids {
  const twoLevels = plan.special === "lupanar" || plan.special === "stair";
  const cutaway = opts?.wallCap !== undefined;
  const onFit = opts?.onFit;
  const report: FitReport | undefined = onFit && ((r) => onFit({ plan: plan.id, ...r }));
  const shade = [...plan.id].reduce((n, c) => n * 31 + c.charCodeAt(0), 0) % 4;
  const plaster = plan.special ? "#e5c290" : ["#e5c290", "#e2b474", "#e8d2ac", "#d6b398"][shade]!;
  const hosp = POMPEII_HOSPITIA_SPECS[plan.id];
  const pavedCourts = hosp?.yardRooms?.length ? new Set(hosp.yardRooms) : undefined;
  const gardenOwned = gardenOwnedRooms(plan);
  const m = drawHouse(plan, {
    height: plan.height, plaster, courts: plan.courts, rich: plan.special === "poet", interiorDado: true, finishes: houseFinishes,
    ...(twoLevels && { storey: 3.04 }),
    ...(plan.special === "lupanar" && { lintel: 2.12 }),
    ...(opts?.wallCap !== undefined && { wallCap: opts.wallCap }),
    ...(pavedCourts && { pavedCourts }),
    columnOrder: (room) => houseColumnOrder(plan.special, room.id.split("/").pop() ?? "", room.use, !!room.tetrastyle),
    ...(gardenOwned.size && { gardenOwned }),
    customRoom: (solids, room, isDetail) => furnishFoodTradeRoom(solids, plan, room, isDetail, opts?.wallCap, report),
    materials: { ...houseFloors(plan), ...foodTradeMaterials(plan), ...materials },
  }, detail);
  if (detail) drawPompeiiGardens(m, plan);
  const serviceSpecial = plan.special === "lupanar" || plan.special === "stair" || plan.special === "inn" || plan.special === "philippus"
    || plan.special === "placidus" || plan.special === "modestus";
  if (detail && (plan.special === "poet" || plan.special === "faun" || plan.special === "ceii" || serviceSpecial)) {
    entryPiers(m, plan, serviceSpecial, plan.special === "lupanar" ? 2.16 : 2.63);
  }
  if (detail && plan.special === "ceii" && !cutaway) drawCeiiFirstStyleFacade(m, plan, plan.height);
  m.tag(plan.id + "/fixtures");
  if (detail && plan.special === "lupanar" && !cutaway) vault(m, -2.36, 2.71, -.4, 1.34, 2.35, .58);
  if (plan.special === "poet" && detail) poet(m, plan.id, cutaway);
  if (plan.special === "faun" && detail) faunDetails(m, plan.id, plan.height, opts?.wallCap);
  if (plan.special === "ceii" && detail) ceiiDetails(m, plan.id);
  if (twoLevels) workplace(m, plan.special === "stair", detail, cutaway);
  if (detail) drawPompeiiWorkAndBathFittings(m, plan, opts?.building);
  return m;
}

export function housePoint(plan: PompeiiHouse, base: number, p: readonly number[]): Point3 {
  const [x, z] = plan.world(p[0]!, p[2]!);
  return [x, GROUND_Y + base + plan.sill + p[1]! / CITY_UNIT, z];
}
