import type { MapBox as Rect } from "./city-map-buildings.ts";
// PBMP / P-LOD, CC BY. IDs expand to urn:p-lod:id:<plot>-space-<room>.
// Thresholds are reconstructed at contacts of the measured clear-floor polygons, in local metres.
import { cityMapFiles } from "#city-maps";
import type { Point2 } from "../../../shared/layout/index.ts";
import { romanHousePlan, type HouseRoom, type HouseDoor, type HousePlan, type RoomUse } from "./ancient-house-plan.ts";
import { inferRomanHouseRoles } from "./ancient-house-roles.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";

const poet = "r6-i8-p5", faun = "r6-i12-p2", ceii = "r1-i6-p15";
const lupanar = "r7-i12-p18", stair = "r7-i12-p20", inn = "r7-i5-p17", philippus = "r7-i2-p33";
// P-LOD named bakeries and district bakery inventory. Equipment locations are reconstructed.
const bakeries = new Set(["r7-i12-p13","r7-i2-p3","r6-i3-p3","r6-i6-p4","r7-i1-p36","r7-i12-p11","r9-i3-p12","r7-i16-p9"]);
// District shop inventory, P-LOD and Ellis 2004. Unmeasured counters use three vessels.
const bars = new Set([
  "r9-i1-p13","r9-i1-p15","r9-i1-p6","r9-i1-p8","r9-i2-p25","r9-i3-p13","r9-i7-p23",
  "r9-i7-p24","r9-i7-p25","r9-i7-p26","r6-i2-p1","r6-i3-p20","r6-i4-p8","r7-i11-p1",
  "r7-i11-p13","r7-i12-p15","r7-i12-p34","r7-i13-p20","r7-i13-p24","r7-i15-p10","r7-i15-p5",
  "r7-i16-p7","r7-i5-p14","r7-i6-p34","r7-i7-p18","r7-i9-p22","r7-i9-p57","r8-i3-p15","r1-i4-p11",
]);
const dolia: Record<string,number> = { "r9-i7-p24":6, "r7-i11-p1":4, "r7-i12-p15":2, "r7-i6-p34":3 };
// Attested room uses from published Pompeian excavation plans (Mau 1899; Hoffmann & Faber 2009; Michel 1990).
const uses: Record<string, Record<string, RoomUse>> = {
  [poet]: { 1:"fauces", "2a":"taberna", "2b":"taberna", 3:"atrium", 4:"stairs", 5:"cubiculum",
    "6a":"cubiculum", "6b":"cubiculum", "6c":"store", "6d":"cubiculum", 7:"ala", 8:"tablinum", 9:"corridor",
    10:"peristyle", 12:"cubiculum", 13:"kitchen", 14:"cubiculum", 15:"triclinium", 16:"corridor", 17:"store" },
  [faun]: {
    1:"taberna", 2:"taberna", 3:"taberna", 4:"taberna",
    26:"fauces", 53:"fauces", 52:"fauces", 6:"fauces",
    27:"atrium", 7:"atrium", 29:"ala", 30:"ala", 15:"ala",
    5:"cubiculum", 28:"cubiculum", 31:"cubiculum", 32:"cubiculum", 10:"cubiculum", 11:"cubiculum",
    8:"cubiculum", 9:"cubiculum", 12:"cubiculum", 13:"cubiculum", 14:"cubiculum",
    33:"tablinum", 34:"triclinium", 35:"triclinium", 16:"corridor", 51:"cubiculum", 17:"triclinium", 18:"store",
    36:"peristyle", 19:"corridor", 20:"latrine", 21:"kitchen", 22:"store", 23:"store", 24:"store", 25:"store",
    37:"triclinium", 38:"corridor", 42:"triclinium", 43:"cubiculum", 44:"triclinium",
    40:"peristyle", 39:"garden",
    45:"store", 46:"cubiculum", 47:"corridor", 48:"store", 49:"store", 50:"store", 55:"store",
  },
  [ceii]: {
    a:"fauces", i:"kitchen", c:"cubiculum", b:"atrium", bprime:"stairs",
    d:"tablinum", k:"corridor", e:"triclinium", h:"garden",
    f:"cubiculum", g:"store", l:"cubiculum", m:"store",
  },
  [lupanar]: { 1:"corridor", a:"corridor", b:"cubiculum", c:"cubiculum", d:"cubiculum", e:"cubiculum", f:"cubiculum", h:"corridor" },
  [stair]: { g:"stairs" },
  [inn]: { 1:"shop", 2:"kitchen", 3:"store" },
  [philippus]: { 1:"shop" },
};
const tetrastyleRooms: Record<string, ReadonlySet<string>> = {
  [faun]: new Set(["7"]),
  [ceii]: new Set(["b"]),
};
const unroofedRooms: Record<string, ReadonlySet<string>> = {
  [faun]: new Set(["39"]),
  [ceii]: new Set(["h"]),
};
const attestedCourts: Record<string, Record<string, Rect>> = {
  [poet]: { 3:[-2.1,.19,-5.24,-2.14], 10:[-2.78,2.92,7.49,13.21] },
  [faun]: {
    27:[-11.86,-8.46,-11.31,-6.51],
    7:[2.62,5.62,-8.86,-5.26],
    36:[-15.2,1.28,8.8,20.62],
    39:[-15.35,9.15,34.65,62.1],
  },
  [ceii]: {
    b:[1.52,3.92,-10.84,-7.84],
    h:[-2.5,2.75,1.25,10.4],
  },
};
const doors: Record<string, HouseDoor[]> = {
  [poet]: [
    ["street","1",-.65,-16.24,1.66],["street","2a",-4.55,-16.6,3.98],["street","2b",2.84,-16.05,3.4],
    ["1","2a",-1.74,-15,.93],["1","2b",.31,-14.8,.93],["1","3",-1.06,-8.34,2.18],
    ["3","4",2.62,-7.55,1.14],["3","5",-4.19,-7.45,.88],["3","6a",-4,-3.82,1.28],
    ["3","6b",-4,-.78,1.1],["8","6c",-4.49,3.65,1.06],["3","6d",2.57,-4.45,1.25],
    ["3","7",2.31,-.77,2.84],["3","8",-1.78,.85,3.62],["3","9",1.58,.74,1.05],
    ["9","10",1.6,5.35,1.05],["8","10",-1.75,5.36,3.76],["10","12",3.9,5.34,1.28],
    ["10","13",5.66,6.7,.81],["10","14",-4.54,7.7,1.08],["10","15",4.73,10.64,2.9],
    ["10","16",-4.49,12.95,1.58],["10","17",-4.64,10.64,1.05],["street","16",-7.62,13,1.4],
  ],
  [inn]: [["street","1",-.04,-7.7,3.97],["1","2",-1.2,-1.47,1],["2","3",-1.51,2.27,1]],
  [philippus]: [["street","1",0,-3.24,3],["street","1",-2.88,-.55,2.75]],
  [lupanar]: [["street","1",-1.73,-3.04,1.16],["street","a",3,.24,1.34],["1","a",-1.66,0,1.16],
    ["a","b",-1.99,1.12,.91],["a","c",.24,1.3,.81],["a","d",2.18,1.28,.88],
    ["a","e",-.42,-.42,.84],["a","f",1.79,-.41,.78],["a","h",-2.9,.45,.79],["privy","h",-3.77,.35,.87]],
  [stair]: [["street","g",-4.83,-.4,1.17],["privy","g",-3.77,.35,.87]],
};
// Local doorway overrides so key entrances and grand axial thresholds cut cleanly at attested widths.
const doorFixes: Record<string, readonly HouseDoor[]> = {
  "r8-i2-p39": [["street", "a", .58, -31.16, .79], ["a", "b", 1.025, -26.48, .55]],
  "r8-i2-p36": [["street", "m1", -3.355, -24.83, .67]],
  [faun]: [
    ["street", "26", -10.15, -22.37, 2.3],
    ["26", "53", -10.15, -19.65, 2.3],
    ["53", "27", -10.15, -16.82, 2.5],
    ["27", "33", -9.91, -0.92, 4.2],
    ["33", "36", -9.91, 4.73, 3.8],
    ["36", "37", -9.02, 24.4, 5.4],
    ["37", "40", -9.02, 29.92, 4.4],
    ["street", "52", 3.99, -21.33, 1.85],
    ["52", "6", 4.0, -16.86, 1.85],
    ["6", "7", 4.0, -13.09, 2.0],
  ],
  [ceii]: [
    ["street", "a", 2.6, -18.73, 1.45],
    ["a", "b", 2.6, -14.44, 1.55],
    ["b", "d", -0.05, -4.36, 3.1],
    ["d", "h", -0.05, 0.94, 2.4],
    ["b", "k", 2.98, -4.27, 1.1],
    ["k", "h", 2.98, 1.17, 1.1],
  ],
};

export interface PompeiiHouse extends HousePlan {
  world(x: number,z: number): Point2;
  courts: Record<string,Rect>;
  place?: { id: string; stand: Point2; staff: Point2 };
  height: number;
  // Scene units above the terrain seat. Keep the service floor clear of the raised pedestrian pavement.
  sill: number;
  special?: "poet" | "faun" | "ceii" | "inn" | "philippus" | "lupanar" | "stair";
}
const cache = new WeakMap<MapBuilding,PompeiiHouse>();
const specials: Record<string, PompeiiHouse["special"]> = {
  [poet]:"poet", [faun]:"faun", [ceii]:"ceii", [inn]:"inn", [philippus]:"philippus", [lupanar]:"lupanar", [stair]:"stair",
};
export function pompeiiHouse(b: MapBuilding): PompeiiHouse | undefined {
  const known = cache.get(b);
  if (known) return known;
  const row = cityMapFiles("pompeii")?.houses?.[b.box.join()];
  if (!row || b.hidden || b.outline) return undefined;
  const {id,cx,cz,degrees,shops,spaces,domus,reconstructed} = row;
  const u = Math.cos(degrees*Math.PI/180), v = Math.sin(degrees*Math.PI/180);
  const world = (x: number,z: number): Point2 => [cx+(x*u+z*v)/CITY_UNIT,cz+(x*v-z*u)/CITY_UNIT];
  const plot = b.rings[0]!.map(([x,z]): Point2 => [((x-cx)*u+(z-cz)*v)*CITY_UNIT,((x-cx)*v-(z-cz)*u)*CITY_UNIT]);
  const rooms: HouseRoom[] = [];
  for (const [label,xy] of Object.entries(spaces)) {
    const ring: Point2[] = [];
    for (let i=0;i<xy.length;i+=2) ring.push([xy[i]!/100,xy[i+1]!/100]);
    rooms.push({
      id: label, ring, use: uses[id]?.[label] ?? "room",
      ...(tetrastyleRooms[id]?.has(label) && { tetrastyle: true }),
      ...(unroofedRooms[id]?.has(label) && { unroofed: true }),
    });
  }

  const smallCivic = b.use === "civic" && rooms.length < 5;
  const isDomus = domus ?? (b.use === "house" || (b.use === "civic" && !smallCivic));
  const shopOnly = !(domus && rooms.length >= 5) && (b.use === "shop" || b.use === "works" || smallCivic);
  const hasShops = shops || (!!domus && b.use === "shop");
  let planKind: HousePlan["planKind"];
  if (id === poet || id === faun) planKind = "atrium-peristyle";
  else if (id === ceii) planKind = "atrium";
  else if (uses[id]) planKind = "shop-dwelling";

  const plan = romanHousePlan({
    id, plot, rooms, shops: hasShops, shopOnly, domus: isDomus,
    ...(reconstructed && { reconstructed: true }),
    ...(planKind && { planKind }),
    ...(!uses[id] && rooms.length && {
      inferRoles: (fittedPlot, fittedRooms) => inferRomanHouseRoles(fittedPlot, fittedRooms, {
        domus: isDomus, shops: hasShops, shopOnly, isBakery: bakeries.has(id), isBar: bars.has(id),
      }).planKind,
    }),
    ...(doors[id] && { doors: [...doors[id]] }),
  });
  const fixes = doorFixes[id];
  if (fixes) {
    for (const fix of fixes) {
      const idx = plan.doors.findIndex(([a, b]) => (a === fix[0] && b === fix[1]) || (a === fix[1] && b === fix[0]));
      if (idx >= 0) plan.doors[idx] = [...fix];
      else if (fix[0] === "street") plan.doors.unshift([...fix]);
      else plan.doors.push([...fix]);
    }
  }
  if (id === "r6-i6-p21") {
    const back = plan.rooms.find(r => r.id === "back");
    if (back) back.use = "bakery";
  }
  if (bars.has(id)) {
    const sales = plan.rooms.find(r => r.id === plan.doors[0]?.[1]);
    if (sales) {
      sales.use = "shop";
      sales.counter = { dolia:dolia[id] ?? 3, straight:id === "r7-i12-p15" };
    }
  }
  if (id === lupanar) {
    // Reconstruct the upper five rooms off a separate gallery. Never connect them to the ground corridor.
    for (const r of [...plan.rooms]) {
      if (r.id === "h") continue;
      plan.rooms.push({ ...r, id:"upper-"+r.id, upper:true });
    }
    for (const [a,b,x,z,w] of doors[lupanar]!) {
      if (b !== "h" && a !== "street") plan.doors.push(["upper-"+a,"upper-"+b,x,z,w]);
    }
    plan.doors.push(["landing","upper-a",-3.25,.97,.94],["balcony","upper-1",-1.73,-3.04,1.12]);
  }
  if (id === stair) plan.doors.push(["landing","g",-3.25,.97,.94]);
  const special = specials[id];
  const house: PompeiiHouse = { ...plan, world, ...(special && {special}),
    sill: special && special !== "poet" && special !== "faun" && special !== "ceii" ? .13 : 0,
    height: id === stair || id === lupanar ? 6.25 : id === faun ? 5.8 : id === poet ? 5.2 : id === ceii ? 4.85 : id === inn || id === philippus ? 3.9 : 4.65,
    courts: attestedCourts[id] ?? {},
  };
  if (id === lupanar) house.place = { id:"vii-12-18-lupanar", stand:world(-1.75,-1.5), staff:world(0,.45) };
  if (id === inn) house.place = { id:"vii-5-17-thermopolium", stand:world(.3,-7.05), staff:world(.25,-5.21) };
  if (id === philippus) house.place = { id:"vii-2-33-thermopolium", stand:world(.3,-2.62), staff:world(.25,-.85) };
  cache.set(b,house);
  return house;
}

export function hasHousePlot(b: MapBuilding): boolean {
  return !b.hidden && !b.outline && !!cityMapFiles("pompeii")?.houses?.[b.box.join()];
}

export function servicePlace(city: string,b: MapBuilding | undefined,id: string): { door: Point2; stand: Point2; sill: number } | undefined {
  if (city !== "pompeii" || !b) return undefined;
  const house = pompeiiHouse(b);
  if (!house?.place || !id.endsWith(house.place.id)) return undefined;
  const door = house.doors.find(([from]) => from === "street");
  return door && { door:house.world(door[2],door[3]), stand:house.place.stand, sill:house.sill };
}
