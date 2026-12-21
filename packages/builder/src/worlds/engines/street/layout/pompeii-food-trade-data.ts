// Surveyed and catalogued Pompeii AD 79 food-and-trade inventory (layout layer: zero three.js).
// Sources: PBMP / P-LOD (CC BY, p-lod.org), Ellis 2004, Mayeske 1972 / Monteix 2016, Mau 1899 (PD; bakers ch. 47, inns and wineshops ch. 49).
import type { RoomUse } from "./ancient-house-plan.ts";

export type CounterShape = "L" | "U" | "straight";
export type TabernaTrade = "wine" | "fish" | "pottery" | "bread" | "cloth" | "provisions";

export interface ThermopoliumSpec {
  readonly dolia: number;
  readonly shape: CounterShape;
  /** True only when shops-thermopolia.json records this count for a P-LOD parcel whose own spaces carry the counter. */
  readonly attested: boolean;
  readonly boiler?: boolean;
  readonly lararium?: boolean;
  readonly domusHybrid?: boolean;
  /** Recorded parcel when it is merged into a host plot (see POMPEII_SPACE_ALIASES) and its room id prefix. */
  readonly parcel?: string;
  readonly roomPrefix?: string;
}

export interface BakerySpec {
  readonly mills: number;
  readonly oven: boolean;
  readonly attested: boolean;
  readonly stable?: boolean;
  readonly workRoom?: string;
  readonly domusHybrid?: boolean;
}

export interface HospitiumSpec {
  readonly attested: boolean;
  readonly rooms: Readonly<Record<string, RoomUse>>;
  readonly stableRooms?: readonly string[];
  readonly yardRooms?: readonly string[];
  readonly diningRooms?: readonly string[];
  readonly unroofedRooms?: readonly string[];
}

const DEFAULT_BAR: ThermopoliumSpec = { dolia: 3, shape: "L", attested: false, lararium: true };
const HYBRID_BAR: ThermopoliumSpec = { dolia: 3, shape: "L", attested: false, lararium: true, domusHybrid: true };

// Counter shape and dolia count recorded in shops-thermopolia.json (Ellis 2004, JRA 17, 371-384; Parco Archeologico), keyed by the
// plot that holds the recorded parcel's own P-LOD spaces. `attested` holds only when the JSON row carries that P-LOD id.
const RECORDED_BARS: Readonly<Record<string, ThermopoliumSpec>> = {
  "r1-i8-p9": { dolia: 12, shape: "U", attested: true, boiler: true, lararium: true, parcel: "r1-i8-p8", roomPrefix: "" },
  "r9-i11-p2": { dolia: 4, shape: "L", attested: true, boiler: true, lararium: true },
  "r9-i7-p24": { dolia: 6, shape: "L", attested: true, lararium: true },
  "r7-i11-p1": { dolia: 4, shape: "L", attested: true, lararium: true },
  "r7-i12-p15": { dolia: 2, shape: "straight", attested: true, lararium: true },
  "r7-i6-p34": { dolia: 3, shape: "L", attested: true, lararium: true },
  "r1-i2-p8": { dolia: 4, shape: "L", attested: true, lararium: true },
  "r2-i1-p1": { dolia: 4, shape: "L", attested: true, lararium: true },
  "r6-i1-p17": { dolia: 3, shape: "L", attested: true, lararium: true },
  "r6-i10-p2": { dolia: 4, shape: "L", attested: true, lararium: true, parcel: "r6-i10-p1", roomPrefix: "p1-" },
  "r6-i8-p12": { dolia: 4, shape: "L", attested: true, lararium: true, domusHybrid: true, parcel: "r6-i8-p9", roomPrefix: "p9-" },
  "r7-i2-p45": { dolia: 5, shape: "L", attested: true, lararium: true, domusHybrid: true, parcel: "r7-i2-p44", roomPrefix: "p44-" },
  "r7-i4-p4": { dolia: 4, shape: "L", attested: true, lararium: true },
  // JSON rows without a P-LOD id (I.11.11, V.3 Regio V thermopolium): the count is recorded, the parcel is not.
  "r1-i11-p12": { dolia: 5, shape: "L", attested: false, lararium: true, domusHybrid: true },
  "r5-i3-p10": { dolia: 8, shape: "L", attested: false, lararium: true, domusHybrid: true },
};

// Recorded counts with no parcel to hold them: VI.8.8 (r6-i8-p8) has an area in P-LOD but no polygon and no spaces.
export const POMPEII_UNBOUND_RECORDED_BARS: Readonly<Record<string, { dolia: number; why: string }>> = {
  "VI.8.8": { dolia: 3, why: "r6-i8-p8 has no property polygon and no spaces in P-LOD, so no plan can hold the counter" },
};

// All remaining excavated Pompeii thermopolia, cauponae and popinae (P-LOD CC BY + Ellis 2004).
// Unmeasured counters use the Pompeian median (L-shaped, 3 dolia, reconstructed).
const STANDARD_BAR_IDS: readonly string[] = [
  "r9-i2-p25", "r7-i13-p24", "r1-i1-p1", "r1-i1-p2", "r1-i10-p13", "r1-i11-p1", "r1-i12-p3", "r1-i12-p5",
  "r1-i13-p16", "r1-i2-p1", "r1-i2-p13", "r1-i2-p18", "r1-i3-p11", "r1-i3-p2", "r1-i3-p22", "r1-i3-p28",
  "r1-i4-p11", "r1-i4-p27", "r1-i7-p14", "r1-i7-p8", "r1-i8-p10", "r1-i9-p11", "r1-i9-p4", "r2-i2-p3",
  "r2-i8-p2", "r3-i11-p1", "r3-i6-p4", "r3-i6-p6", "r3-i8-p4", "r9-i1-p13", "r9-i1-p15", "r9-i1-p6",
  "r9-i1-p8", "r9-i12-p8", "r9-i14-p1", "r9-i3-p13", "r7-i2-p33", "r7-i5-p17", "r9-i7-p23", "r9-i7-p25", "r9-i7-p26", "r5-i1-p1", "r5-i1-p13",
  "r5-i2-p3", "r5-i4-p6", "r6-i1-p18", "r6-i1-p5", "r6-i10-p3", "r6-i13-p17", "r6-i14-p1", "r6-i16-p12",
  "r6-i16-p2", "r6-i16-p40", "r6-i2-p1", "r6-i3-p20", "r6-i4-p1", "r6-i4-p8", "r7-i11-p13", "r7-i12-p34",
  "r7-i13-p20", "r7-i15-p10", "r7-i15-p5", "r7-i16-p7", "r7-i3-p9", "r7-i5-p14", "r7-i7-p18", "r7-i9-p22",
  "r7-i9-p57", "r8-i3-p15",
];

// Atrium/peristyle domus carrying a street-front thermopolium: preserve domestic rooms intact.
const DOMUS_HYBRID_BAR_IDS: readonly string[] = [
  "r1-i2-p20", "r3-i10-p6", "r5-i2-p19", "r6-i1-p2", "r6-i15-p16", "r7-i9-p33", "r9-i9-p1",
];

export const POMPEII_THERMOPOLIA_SPECS: Readonly<Record<string, ThermopoliumSpec>> = {
  ...Object.fromEntries(STANDARD_BAR_IDS.map((id) => [id, DEFAULT_BAR])),
  ...Object.fromEntries(DOMUS_HYBRID_BAR_IDS.map((id) => [id, HYBRID_BAR])),
  ...RECORDED_BARS,
};

// All 19 audit bakeries and P-LOD pistrina with millstone counts (Mayeske 1972; Monteix 2016; shops-bakeries.json).
export const POMPEII_BAKERY_SPECS: Readonly<Record<string, BakerySpec>> = {
  "r7-i1-p36": { mills: 4, oven: true, stable: true, attested: true, workRoom: "b" },
  "r7-i2-p20": { mills: 4, oven: true, stable: true, attested: true, workRoom: "b22-b", domusHybrid: true },
  "r7-i2-p3": { mills: 4, oven: true, stable: true, attested: true, workRoom: "o" },
  "r9-i3-p12": { mills: 4, oven: true, stable: true, attested: true, workRoom: "i" },
  "r6-i3-p3": { mills: 4, oven: true, stable: true, attested: true, workRoom: "8" },
  "r6-i6-p21": { mills: 3, oven: true, stable: true, attested: true, workRoom: "5" },
  "r1-i12-p1": { mills: 3, oven: true, stable: true, attested: true, workRoom: "7" },
  "r7-i12-p11": { mills: 3, oven: true, stable: true, attested: true, workRoom: "d" },
  "r9-i1-p3": { mills: 3, oven: true, attested: true, workRoom: "f" },
  "r1-i3-p27": { mills: 3, oven: true, attested: true, domusHybrid: true },
  "r5-i3-p8": { mills: 3, oven: true, attested: true, domusHybrid: true },
  "r7-i12-p13": { mills: 2, oven: true, attested: true, workRoom: "d" },
  "r6-i6-p4": { mills: 2, oven: true, attested: true, workRoom: "3" },
  "r1-i8-p7": { mills: 2, oven: true, attested: true, workRoom: "1" },
  "r6-i5-p15": { mills: 2, oven: true, attested: true, workRoom: "3" },
  "r7-i16-p9": { mills: 2, oven: true, attested: false, workRoom: "3" },
  "r6-i13-p6": { mills: 2, oven: true, attested: false, domusHybrid: true },
  "r6-i15-p6": { mills: 2, oven: true, attested: false, domusHybrid: true },
  "r7-i4-p29": { mills: 2, oven: true, attested: false, domusHybrid: true },
};

// Attested room uses for Thermopolium of Vetutius Placidus (I.8.8-9, P-LOD r1-i8-p8/p9)
// and Bakery of Modestus (VII.1.36, Mau 1899 ch. 47; Monteix 2016).
export const POMPEII_FOOD_TRADE_USES: Readonly<Record<string, Readonly<Record<string, RoomUse>>>> = {
  "r1-i8-p9": {
    1: "shop", 2: "triclinium", 3: "triclinium", 4: "room", 5: "kitchen",
    6: "cubiculum", 7: "stairs", 8: "cubiculum", 9: "garden", 10: "triclinium",
  },
  "r7-i1-p36": {
    a: "taberna", b: "bakery", d: "room", e: "cubiculum", f: "room",
    g: "store", h: "store", i: "store", k: "store", l: "cubiculum", m: "triclinium",
  },
  "r9-i11-p2": {
    1: "shop", "p3-1": "stairs", "p3-2": "triclinium",
  },
  "r6-i6-p21": {
    1: "taberna", 2: "room", 3: "store", 4: "room", 5: "bakery", 6: "cubiculum", 7: "store",
  },
};

export const POMPEII_FOOD_TRADE_UNROOFED: Readonly<Record<string, ReadonlySet<string>>> = {
  "r1-i8-p9": new Set(["9"]),
  "r1-i1-p8": new Set(["d"]),
  "r7-i11-p11": new Set(["v"]),
};

// Attested room programs for the five Pompeii hospitia and inns (Mau 1899 ch. 49 on inns; P-LOD parcels).
export const POMPEII_HOSPITIA_SPECS: Readonly<Record<string, HospitiumSpec>> = {
  "r1-i1-p8": {
    attested: true,
    rooms: {
      a: "taberna", b: "triclinium", c: "kitchen", d: "garden", e: "cubiculum",
      f: "cubiculum", g: "store", h: "latrine",
      "p6-a": "taberna", "p7-a": "stairs", "p9-a": "shop", "p9-b": "store",
    },
    yardRooms: ["d"],
    stableRooms: ["g"],
    diningRooms: ["b"],
    unroofedRooms: ["d"],
  },
  "r7-i1-p45": {
    attested: true,
    rooms: { f: "shop", a: "corridor", b: "triclinium", c: "kitchen", d: "cubiculum", e: "cubiculum" },
    diningRooms: ["b"],
  },
  "r7-i11-p11": {
    attested: true,
    rooms: {
      a: "fauces", b: "triclinium", c: "taberna", d: "taberna", e: "taberna",
      f: "cubiculum", g: "store", h: "cubiculum", i: "corridor", k: "triclinium",
      l: "corridor", m: "triclinium", n: "cubiculum", o: "cubiculum", p: "kitchen",
      q: "cubiculum", r: "cubiculum", s: "cubiculum", t: "store", u: "cubiculum",
      v: "garden", 1: "cubiculum", 2: "store", y: "latrine",
    },
    yardRooms: ["v"],
    stableRooms: ["t"],
    diningRooms: ["b", "k", "m"],
    unroofedRooms: ["v"],
  },
  "r9-i1-p28": {
    attested: false,
    rooms: { a: "triclinium", b: "cubiculum", c: "cubiculum", d: "kitchen", e: "taberna", f: "shop" },
    diningRooms: ["a"],
  },
  "r6-i17-p1": {
    attested: true,
    rooms: {
      1: "taberna", 2: "taberna", 3: "cubiculum", 4: "triclinium", 5: "store",
      6: "cubiculum", 7: "cubiculum", 8: "triclinium", 9: "kitchen", 10: "cubiculum",
      11: "cubiculum", 12: "taberna", 13: "taberna", 14: "corridor", 15: "cubiculum",
      16: "kitchen", 17: "cubiculum", 18: "cubiculum", 19: "cubiculum", 20: "store",
      21: "cubiculum", 22: "cubiculum", 23: "store", 24: "latrine",
    },
    yardRooms: ["1"],
    stableRooms: ["5", "20"],
    diningRooms: ["4", "8"],
  },
};

export const POMPEII_TABERNA_TRADES: Readonly<Record<string, TabernaTrade>> = {
  "r7-i4-p20": "wine",
  "r7-i9-p55": "fish",
  "r7-i1-p49": "pottery",
};

const TRADE_CYCLE: readonly TabernaTrade[] = ["wine", "pottery", "cloth", "provisions", "fish"];

export function tabernaTradeFor(plotId: string, isBakeryFront = false): TabernaTrade {
  if (isBakeryFront) return "bread";
  const named = POMPEII_TABERNA_TRADES[plotId];
  if (named) return named;
  let h = 2166136261;
  for (let i = 0; i < plotId.length; i++) h = Math.imul(h ^ plotId.charCodeAt(i), 16777619);
  return TRADE_CYCLE[(h >>> 0) % TRADE_CYCLE.length]!;
}

// Multi-door P-LOD space aliases (0.0% geometric overlap verified against host property polygons).
export const POMPEII_SPACE_ALIASES: Readonly<Record<string, { host: string; prefix: string }>> = {
  "r1-i8-p8": { host: "r1-i8-p9", prefix: "" },
  "r9-i11-p3": { host: "r9-i11-p2", prefix: "p3-" },
  "r6-i6-p17": { host: "r6-i6-p21", prefix: "" },
  "r7-i2-p22": { host: "r7-i2-p20", prefix: "b22-" },
  "r1-i9-p12": { host: "r1-i9-p11", prefix: "p12-" },
  "r1-i11-p10": { host: "r1-i11-p12", prefix: "p10-" },
  "r6-i10-p1": { host: "r6-i10-p2", prefix: "p1-" },
  "r7-i9-p56": { host: "r7-i9-p55", prefix: "p56-" },
  "r1-i1-p6": { host: "r1-i1-p8", prefix: "p6-" },
  "r1-i1-p7": { host: "r1-i1-p8", prefix: "p7-" },
  "r1-i1-p9": { host: "r1-i1-p8", prefix: "p9-" },
  // Recorded thermopolia whose P-LOD property has no polygon: their own spaces sit inside these host plots (no overlap).
  "r6-i8-p9": { host: "r6-i8-p12", prefix: "p9-" },
  "r7-i2-p44": { host: "r7-i2-p45", prefix: "p44-" },
};

// Reconstructed shop-parcel overrides on domus-hybrids where a street taberna/bakery room must keep domestic roles intact.
export const POMPEII_HOSPITIUM_IDS: ReadonlySet<string> = new Set(Object.keys(POMPEII_HOSPITIA_SPECS));
