// Street vehicles at their actual size. Only a city with the right space uses the longer bodies.
// Every model ships 3 LODs (near <= 400 KB & <= 22.1k tris, mid <= 3.8k, far <= 650) with named PBR
// material slots, zero brand signs, blank plates in local colours, and welded weighted normals.

import type { CarBody, CarWreck } from "../layout/index.ts";

const EUROPEAN_CARS = [
  "hatch-compact-a",
  "hatch-compact-b",
  "hatch-city",
  "estate-mid",
  "estate-compact",
  "suv-compact-a",
  "suv-compact-b",
  "van-delivery-a",
  "saloon-mid",
] as const;
export const STREET_CAR_IDS = [...EUROPEAN_CARS, "box-city", "pickup-crew", "suv-large", "hatch-classic"] as const;

export type StreetCarId = (typeof STREET_CAR_IDS)[number];

export interface StreetCarSpec {
  readonly id: StreetCarId;
  readonly category: "hatchback" | "estate" | "suv" | "saloon" | "van" | "pickup";
  readonly lengthM: number;
  readonly widthM: number;
  readonly heightM: number;
}

/** The cars that have a close file: a cabin behind clear glass, whole lamps and brakes, at their true width. */
export const CLOSE_CARS: ReadonlySet<StreetCarId> = new Set(STREET_CAR_IDS);
/** Up to here from the eye (city units) a car shows its close file. */
export const CLOSE_REACH = 6.25;

export const STREET_CAR_SPECS: Readonly<Record<StreetCarId, StreetCarSpec>> = {
  "hatch-compact-a": { id: "hatch-compact-a", category: "hatchback", lengthM: 3.86, widthM: 1.73, heightM: 1.41 },
  "hatch-compact-b": { id: "hatch-compact-b", category: "hatchback", lengthM: 3.88, widthM: 1.66, heightM: 1.44 },
  "hatch-city": { id: "hatch-city", category: "hatchback", lengthM: 2.70, widthM: 1.56, heightM: 1.54 },
  "estate-mid": { id: "estate-mid", category: "estate", lengthM: 4.78, widthM: 1.84, heightM: 1.50 },
  "estate-compact": { id: "estate-compact", category: "estate", lengthM: 4.58, widthM: 1.78, heightM: 1.44 },
  "suv-compact-a": { id: "suv-compact-a", category: "suv", lengthM: 4.48, widthM: 1.85, heightM: 1.64 },
  "suv-compact-b": { id: "suv-compact-b", category: "suv", lengthM: 4.62, widthM: 1.88, heightM: 1.64 },
  "saloon-mid": { id: "saloon-mid", category: "saloon", lengthM: 4.68, widthM: 1.82, heightM: 1.46 },
  "box-city": { id: "box-city", category: "hatchback", lengthM: 3.395, widthM: 1.475, heightM: 1.79 },
  "pickup-crew": { id: "pickup-crew", category: "pickup", lengthM: 5.79, widthM: 2.03, heightM: 1.93 },
  "suv-large": { id: "suv-large", category: "suv", lengthM: 5.18, widthM: 2.03, heightM: 1.91 },
  "hatch-classic": { id: "hatch-classic", category: "hatchback", lengthM: 3.81, widthM: 1.65, heightM: 1.407 },
  "van-delivery-a": { id: "van-delivery-a", category: "van", lengthM: 5.20, widthM: 1.98, heightM: 2.36 },
};

// Realistic canal-street car mix: more hatchbacks, estates and small SUVs, few vans.
const CANAL_CAR_MIX: readonly StreetCarId[] = [
  "hatch-compact-a", "estate-mid", "suv-compact-a", "hatch-compact-b",
  "estate-compact", "suv-compact-b", "hatch-compact-a", "estate-mid",
  "hatch-city", "hatch-compact-b", "suv-compact-a", "estate-compact",
  "suv-compact-b", "hatch-compact-a", "estate-mid", "hatch-compact-b",
  "hatch-city", "estate-compact", "suv-compact-a", "van-delivery-a",
];

// Berlin's registered cars by paint, in percent (KBA): black 27, grey and silver 28, white 19, blue 11, red 6, others 9.
const SHARES: readonly (readonly [paint: string, percent: number])[] = [
  ["#1b1d1f", 14], ["#212325", 13], ["#3b3f43", 9], ["#5f6467", 9], ["#84898b", 10], ["#bcbdb9", 19], ["#16233a", 7], ["#24446a", 4], ["#561417", 4], ["#6f1a17", 2],
  ["#26352b", 3], ["#5d4f3f", 3], ["#8a6a1f", 2], ["#6b3315", 1],
];
/** The paint a number of 0 up to 1 draws, each as often as its share. */
export function paintOf(chance: number): string {
  let left = chance * 100;
  return SHARES.find(([, percent]) => (left -= percent) < 0)?.[0] ?? SHARES[0]![0];
}

// Dutch passenger registrations, 2025, cumulative per thousand (RDW). The first group ranges from charcoal
// to silver. Shade keeps the distinct colours assigned to two nearby bays when both draw the same colour family.
export function registeredPaint(draw: number, shade: number): number {
  const tone = draw < 107 ? 0x383a3e : draw < 220 ? 0x73767a : draw < 332 ? 0xa2a6a8
    : draw < 583 ? 0x1a1b20 : draw < 734 ? 0xcacbc9 : draw < 856 ? 0x18233b
    : draw < 931 ? 0x1b302c : draw < 969 ? 0x5d1529 : draw < 981 ? 0xb99138
    : draw < 992 ? 0x554539 : draw < 998 ? 0x994b24 : 0x493846;
  return tone + ((shade % 12) - 5) * 0x010101;
}

// Muted real European street paints: greys, black, white, dark blue, and subtle rare burgundy.
export const STREET_CAR_PAINTS: readonly number[] = [
  0x2c3036, // dark charcoal grey
  0x15171b, // jet black
  0x545961, // mid metallic grey
  0xa6abb2, // silver grey
  0xe2e4e7, // pearl white
  0x1b2b44, // dark navy blue
  0x3a3f47, // slate grey
  0x15171b, // black
  0x6e737b, // cool steel grey
  0xe2e4e7, // white
  0x22324d, // deep steel blue
  0x421a1c, // dull dark red, as the red cars on the canals (~8%)
];

export const STREET_VAN_PAINTS: readonly number[] = [
  0xe5e7ea, // white delivery van
  0xe5e7ea,
  0x9ba0a7, // silver tradesman van
  0x2f3339, // dark grey commercial van
];

export interface StreetCarPlacement {
  readonly id: StreetCarId;
  readonly at: readonly [number, number, number];
  readonly yaw: number;
  readonly paintHex: number;
  readonly scale: number;
  /** True only for actively driving vehicles; parked cars keep headlights and taillights dark at night. */
  readonly moving?: boolean;
  readonly braking?: boolean;
  readonly signal?: number;
  readonly taxi?: boolean;
  /** Stands at the edge of a canal, so the water mirrors it. */
  readonly quay?: boolean;
  /** Its driver sits on the right, as in a city that drives on the left. */
  readonly right?: boolean;
  /** After a crash: its dents, how much of them is there yet (0 to 1), and whether its hazard lights are lit just now. */
  readonly wreck?: { readonly dents: CarWreck; readonly body: CarBody; readonly share: number; readonly blink: boolean };
  /** How far its nose dips and its body leans on the springs (radians). */
  readonly debris?: import("../layout/index.ts").CrashAppearance["debris"];
  readonly tilt?: readonly [dip: number, lean: number];
  /** Has a plain car in its tile's props, which stands there wherever this one is not drawn. */
  readonly plain?: boolean;
}

/** Exact horizontal clearance (metres) from point (px, pz) to a car oriented bounding box (rotY = -yaw). */
export function carBodyClearanceM(
  cx: number,
  cz: number,
  yaw: number,
  id: StreetCarId,
  px: number,
  pz: number,
  metresPerUnit: number,
): number {
  const spec = STREET_CAR_SPECS[id];
  const rotY = -yaw;
  const fx = Math.sin(rotY), fz = Math.cos(rotY);
  const rx = Math.cos(rotY), rz = -Math.sin(rotY);
  const dx = (px - cx) * metresPerUnit, dz = (pz - cz) * metresPerUnit;
  const along = Math.abs(dx * fx + dz * fz) - spec.lengthM * 0.5;
  const across = Math.abs(dx * rx + dz * rz) - spec.widthM * 0.5;
  return Math.hypot(Math.max(0, along), Math.max(0, across));
}

const SAME_TYPE_RADIUS_M = 40;
const SAME_PAINT_RADIUS_M = 16;

// Direct mapping from baked StreetAssetKind vehicle slots to the original fleet IDs.
// Preserves global cross-tile >= 40 m type spacing computed during city baking.
export const KIND_TO_CAR_ID: Readonly<Record<string, StreetCarId>> = {
  "car-hatch-a": "hatch-compact-a",
  "car-hatch-b": "hatch-compact-b",
  "car-city-a": "hatch-city",
  "car-saloon-a": "estate-mid",
  "car-saloon-b": "estate-compact",
  "car-suv-a": "suv-compact-a",
  "car-saloon-d": "suv-compact-b",
  "van-delivery-a": "van-delivery-a",
};

/** The paints a baked kind may have. */
export const streetCarPaints = (kind: string): readonly number[] => kind.startsWith("van-") ? STREET_VAN_PAINTS : STREET_CAR_PAINTS;

/** Deterministic mapping from baked street vehicle kind & position to a shared European car with >=40 m type spread. */
export function resolveStreetCar(
  kind: string,
  x: number,
  z: number,
  nearby: readonly StreetCarPlacement[] = [],
  metresPerUnit = 2.4,
  keepType = false,
  paint?: number,
): { id: StreetCarId; paintHex: number } {
  const hash = Math.abs(Math.imul(Math.round(x * 37), 2654435761) ^ Math.imul(Math.round(z * 53), 2246822519)) >>> 0;
  const hash2 = Math.abs(Math.imul(Math.round(x * 97), 1597334677) ^ Math.imul(Math.round(z * 71), 3812015801)) >>> 0;
  const usedIds = new Set<StreetCarId>();
  const usedPaints = new Set<number>();
  const typeLimU = SAME_TYPE_RADIUS_M / metresPerUnit;
  const paintLimU = SAME_PAINT_RADIUS_M / metresPerUnit;
  for (const c of nearby) {
    const d = Math.hypot(c.at[0] - x, c.at[2] - z);
    if (d < typeLimU) usedIds.add(c.id);
    if (d < paintLimU) usedPaints.add(c.paintHex);
  }
  const pickPaint = (palette: readonly number[], start: number): number => {
    for (let i = 0; i < palette.length; i++) {
      const p = palette === STREET_CAR_PAINTS ? registeredPaint(start % 1000, (start >>> 16) + i) : palette[(start + i) % palette.length]!;
      if (!usedPaints.has(p)) return p;
    }
    return palette === STREET_CAR_PAINTS ? registeredPaint(start % 1000, start >>> 16) : palette[start % palette.length]!;
  };
  const direct = kind === "car-saloon-a" && hash % 3 === 0 ? "saloon-mid" : KIND_TO_CAR_ID[kind], chosen = paint === undefined ? undefined : streetCarPaints(kind)[paint];
  if (direct && keepType && chosen !== undefined) {
    const paintHex = kind.startsWith("van-") ? chosen : registeredPaint(hash2 % 1000, paint!);
    return { id: direct, paintHex };
  }
  if (direct && (keepType || !usedIds.has(direct))) {
    return { id: direct, paintHex: pickPaint(streetCarPaints(direct), hash2) };
  }
  const pickFrom = (pool: readonly StreetCarId[], start: number): StreetCarId => {
    for (let i = 0; i < pool.length; i++) {
      const cand = pool[(start + i) % pool.length]!;
      if (!usedIds.has(cand)) return cand;
    }
    for (let i = 0; i < EUROPEAN_CARS.length; i++) {
      const cand = EUROPEAN_CARS[(start + i) % EUROPEAN_CARS.length]!;
      if (!usedIds.has(cand)) return cand;
    }
    return pool[start % pool.length]!;
  };
  const id = kind.startsWith("van-")
    ? pickFrom(["van-delivery-a", "estate-mid", "suv-compact-a"], hash)
    : pickFrom(CANAL_CAR_MIX, hash);
  return { id, paintHex: pickPaint(id.startsWith("van-") ? STREET_VAN_PAINTS : STREET_CAR_PAINTS, hash2) };
}
