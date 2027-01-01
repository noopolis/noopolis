// Pure leaf schema for baked real-city road traffic files (packages/registry/cities/<id>/traffic.json).
// Kept free of layout imports so city-map-settled.ts and city-map-files-*.ts stay acyclic.

export const CITY_TRAFFIC_VERSION = 1;

export interface BakedTrafficNode {
  readonly index: number;
  readonly at: readonly number[];
  readonly heading: number;
}

export interface BakedTrafficLink {
  readonly from: number;
  readonly to: number;
  readonly section: string;
  readonly classes: readonly string[];
  readonly lanes: number;
  readonly oneway: boolean;
  readonly half?: number | undefined;
}

export interface BakedTrafficPlace {
  readonly id: string;
  readonly label: string;
  readonly kind: string;
  readonly at: readonly number[];
  readonly heading: number;
  readonly capacity: number;
  readonly classes: readonly string[];
  readonly spots: readonly (readonly number[])[];
}

export interface BakedTrafficSignal {
  readonly id: string;
  readonly node: number;
  readonly at: readonly number[];
  readonly poleAt: readonly number[];
  /** Where the pole stood before it moved out of a lane: the oldest saves are compiled with it. */
  readonly poleFrom?: readonly number[] | undefined;
  readonly heading: number;
  readonly cycleTicks: number;
  readonly openTicks: number;
  readonly offsetTicks: number;
}

export interface BakedTrafficCrossing {
  readonly node: number;
  readonly at: readonly number[];
}

export interface BakedCityTrafficFile {
  readonly version: number;
  readonly buildings: number;
  readonly ways: number;
  readonly scale: number;
  readonly stopHash: string;
  readonly nodes: readonly BakedTrafficNode[];
  readonly links: readonly BakedTrafficLink[];
  readonly parking: readonly BakedTrafficPlace[];
  readonly depots: readonly BakedTrafficPlace[];
  readonly taxiRanks: readonly BakedTrafficPlace[];
  readonly signals: readonly BakedTrafficSignal[];
  readonly crossings: readonly BakedTrafficCrossing[];
  readonly bikeLinks: readonly (readonly (readonly number[])[])[];
  readonly tramOnlyLinks: readonly (readonly (readonly number[])[])[];
}
