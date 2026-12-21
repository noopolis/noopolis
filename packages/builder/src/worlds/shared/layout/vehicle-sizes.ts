// Real vehicle sizes, in metres, and how a metre is drawn. People set the street's scale: an adult is drawn about
// 1.22 model units tall (look-person-traits.ts) and stands about 1.72 m, so a vehicle drawn true to the people
// beside it takes this many model units per metre. Every road and transit vehicle is built from these figures, and
// the simulation's bodies, parking bays and queues use the same ones, so what is drawn is what keeps its distance.

/** Height of the drawn average adult, model units (held to the people look by vehicle-sizes.test.ts). */
export const PERSON_MODEL_HEIGHT = 1.22;
/** Height of an average adult, metres. */
export const PERSON_HEIGHT_M = 1.72;
/** Model units per metre for anything drawn beside people. */
export const MODEL_PER_METRE = PERSON_MODEL_HEIGHT / PERSON_HEIGHT_M;

/** Metres as model units. */
export const metres = (value: number): number => value * MODEL_PER_METRE;

export interface VehicleSize {
  /** Over the bumpers or couplers, metres. */
  readonly length: number;
  /** Body width without mirrors, metres. */
  readonly width: number;
  /** Roof over the road or rail head, without a lowered pantograph, metres. */
  readonly height: number;
}

// Each figure follows a common vehicle of its kind on these cities' streets: a mid-size saloon (VW Passat class), a
// hatchback (Golf), a small hatchback (Polo), a kei car, a long-wheelbase delivery van (Sprinter), a 12 m city bus
// (VDL Citea, Mercedes Citaro, the colectivos' OH 1621 bodies), an Enviro500 double-decker (BVG), a 30 m
// five-section low-floor tram (GVB 15G CAF Urbos, BVG Flexity F8Z), one car of an S-Bahn BR 481 pair, and the cars
// of Berlin's small and large profile U-Bahn and Buenos Aires' Subte.
export const VEHICLE_SIZES = {
  sedan: { length: 4.7, width: 1.83, height: 1.47 },
  hatchback: { length: 4.28, width: 1.79, height: 1.46 },
  "compact-hatchback": { length: 4.05, width: 1.75, height: 1.46 },
  kei: { length: 3.4, width: 1.48, height: 1.75 },
  taxi: { length: 4.7, width: 1.83, height: 1.5 },
  van: { length: 5.93, width: 2.02, height: 2.46 },
  bus: { length: 12, width: 2.55, height: 3.05 },
  "double-decker-bus": { length: 13.8, width: 2.55, height: 4.06 },
  tram: { length: 30.4, width: 2.4, height: 3.5 },
  "sbahn-car": { length: 18.4, width: 3.14, height: 3.6 },
  "metro-small": { length: 12.8, width: 2.3, height: 3.4 },
  "metro-large": { length: 16.5, width: 2.65, height: 3.5 },
} as const satisfies Readonly<Record<string, VehicleSize>>;

export type VehicleSizeId = keyof typeof VEHICLE_SIZES;

/** A size in model units: length, width and height. */
export const modelSize = (id: VehicleSizeId): readonly [number, number, number] => {
  const size = VEHICLE_SIZES[id];
  return [metres(size.length), metres(size.width), metres(size.height)];
};

/** The road vehicle a traffic mode drives, for its size. */
export const roadVehicleSize = (mode: string | undefined): VehicleSize =>
  mode === "van" ? VEHICLE_SIZES.van : mode === "taxi" ? VEHICLE_SIZES.taxi : VEHICLE_SIZES.sedan;

/** The gap a driver leaves to the car ahead when it stops in a queue, metres. */
export const QUEUE_GAP_M = 1.6;
