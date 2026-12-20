// Per-house garden inputs for all Pompeii peristyles and gardens. Documented houses use their archaeology records
// (pompeii-garden-records.ts, pompeii-garden-records-more.ts); all other houses derive wealth, use and seed from
// their own P-LOD footprint, room count, court size, trade rooms and urban zone (small/poor houses get simple
// kitchen gardens, never rich ornament; SE Region I/II open plots reflect post-62 CE agricultural reuse).
import { ringArea, type Point2 } from "../../../shared/layout/index.ts";
import { courtOpening, type HouseRoom } from "./ancient-house-plan.ts";
import { fallbackCourtOpening } from "./ancient-garden-geometry.ts";
import type {
  AttestedFeature, AttestedPlant, CropKind, DoorSpot, GardenInput, GardenMode, Provenance, Rect, Side, Wealth,
} from "./ancient-garden-types.ts";
import { POMPEII_HOSPITIA_SPECS } from "./pompeii-food-trade-data.ts";
import {
  GOLDEN_CUPIDS_FEATURES, GOLDEN_CUPIDS_OSCILLA, GOLDEN_CUPIDS_PINAKES, STAIR_FORECOURT,
} from "./pompeii-garden-records.ts";
import {
  CEII_FEATURES, FAUN_36_FEATURES, FAUN_39_FEATURES, FOUNTAIN_HOUSE_FEATURES, FUGITIVES_PERGOLA, FUGITIVES_PLANTING,
  JULIA_FELIX_FEATURES, JULIA_FELIX_PLANTING, LUCRETIUS_FEATURES, MENANDER_FEATURES, POLYBIUS_FEATURES,
  POLYBIUS_PLANTS, QUARTIO_LOWER_FEATURES, QUARTIO_PLANTING, QUARTIO_UPPER_FEATURES, VETTII_FEATURES,
} from "./pompeii-garden-records-more.ts";
import type { PompeiiHouse } from "./pompeii-house-plan.ts";

export const GOLDEN_CUPIDS = "r6-i16-p7";

export interface GardenSpec {
  wealth: Wealth; mode: GardenMode; cropKind?: CropKind; seed: string; features?: readonly AttestedFeature[];
  attestedPlants?: readonly AttestedPlant[];
  plantingProvenance?: Provenance; noGeneratedPool?: boolean;
  apron?: { side: Side; depth: number; provenance?: Provenance };
  compass?: GardenInput["compass"];
  axial?: Readonly<Record<string, number>>;
  inferredMode?: boolean;
  note: string;
}

const LOCAL_AXES: GardenInput["compass"] = { N: [1, 0], S: [-1, 0], E: [0, -1], W: [0, 1] };
const GOLDEN_CUPIDS_COMPASS: GardenInput["compass"] = { N: [1, 0], S: [-1, 0], E: [0, -1], W: [0, 1] };

/** Documented Pompeii gardens, keyed by P-LOD plot id then room id or room use. */
export const GARDEN_SPECS: Readonly<Record<string, Readonly<Record<string, GardenSpec>>>> = {
  [GOLDEN_CUPIDS]: {
    f: {
      wealth: "rich", mode: "ornamental", seed: "golden-cupids-f", compass: GOLDEN_CUPIDS_COMPASS,
      apron: { side: "W", depth: 3, provenance: STAIR_FORECOURT },
      features: [...GOLDEN_CUPIDS_FEATURES, ...GOLDEN_CUPIDS_OSCILLA, ...GOLDEN_CUPIDS_PINAKES],
      axial: { o: 2.4 },
      note: "Rhodian peristyle of a large domus (VI.16.7, ~830 m2, H14 p. 234). Rich attested sculpture programme; planting reconstructed by analogy.",
    },
  },
  "r6-i15-p1": {
    l: {
      wealth: "rich", mode: "ornamental", seed: "vettii-l", features: VETTII_FEATURES,
      note: "House of the Vettii (VI.15.1): lavish Fourth Style peristyle fountain garden with marble basins, water-jet statuettes and marble tables.",
    },
  },
  "r6-i12-p2": {
    "36": {
      wealth: "rich", mode: "ornamental", seed: "faun-36", features: FAUN_36_FEATURES,
      note: "House of the Faun (VI.12.2): First Ionic peristyle with central marble fountain basin before the Alexander Exedra; repairs active in AD 79.",
    },
    "39": {
      wealth: "rich", mode: "ornamental", seed: "faun-39", features: FAUN_39_FEATURES, noGeneratedPool: true,
      note: "House of the Faun (VI.12.2): Great Doric peristyle garden 39 (24.5x27.5 m); no central pool attested, planting reconstructed by analogy.",
    },
  },
  "r1-i6-p15": {
    h: {
      wealth: "modest", mode: "ornamental", seed: "ceii-h", features: CEII_FEATURES, noGeneratedPool: true,
      note: "House of the Ceii (I.6.15): small walled viridarium with rainwater gutter to cistern and paradeisos/Nilotic wall paintings.",
    },
  },
  "r9-i13-p1": {
    cc: {
      wealth: "comfortable", mode: "reused", seed: "polybius-cc", features: POLYBIUS_FEATURES,
      attestedPlants: POLYBIUS_PLANTS, noGeneratedPool: true,
      note: "House of Julius Polybius (IX.13.1-3): Jashemski 1964/1966 digs (photos 1972-73): NW fig cavity, 5 large cavities, east/south small cavities, stake holes and four-holed pots; other species reconstructed.",
    },
  },
  "r1-i21-p2": {
    "12": {
      wealth: "modest", mode: "production", cropKind: "vineyard", seed: "fugitives-12",
      plantingProvenance: FUGITIVES_PLANTING, noGeneratedPool: true,
      apron: { side: "N", depth: 3.5, provenance: FUGITIVES_PERGOLA },
      note: "Garden of the Fugitives (I.21.2): post-62 CE commercial vineyard (Jashemski root cavities, Venner JRA) with staked vine rows and pergola.",
    },
  },
  "r2-i2-p2": {
    i: {
      wealth: "rich", mode: "ornamental", seed: "quartio-i", features: QUARTIO_UPPER_FEATURES,
      plantingProvenance: QUARTIO_PLANTING,
      note: "House of Octavius Quartio / Loreius Tiburtinus (II.2.2): upper terrace garden with transverse euripus canal.",
    },
    l: {
      wealth: "rich", mode: "reused", cropKind: "orchard", seed: "quartio-l", features: QUARTIO_LOWER_FEATURES,
      plantingProvenance: QUARTIO_PLANTING,
      note: "House of Octavius Quartio (II.2.2): lower garden bisected by longitudinal euripus canal with Jashemski-attested orchard and ornamental beds.",
    },
  },
  "r2-i4-p3": {
    "9": {
      wealth: "rich", mode: "reused", cropKind: "orchard", seed: "julia-felix-9", features: JULIA_FELIX_FEATURES,
      plantingProvenance: JULIA_FELIX_PLANTING,
      note: "Praedia of Julia Felix (II.4.3): great post-62 CE leisure and orchard peristyle park (3385 m2) around a central euripus canal with marble/terracotta statuettes.",
    },
    "8": {
      wealth: "rich", mode: "ornamental", seed: "julia-felix-8", noGeneratedPool: true,
      note: "Praedia of Julia Felix (II.4.3): secondary courtyard garden 8; planting reconstructed by analogy.",
    },
  },
  "r9-i3-p5": {
    "29": {
      wealth: "rich", mode: "ornamental", seed: "lucretius-29", features: LUCRETIUS_FEATURES,
      note: "House of Marcus Lucretius (IX.3.5): raised theatrical viridarium with rear aedicula fountain, Bacchic statuettes and hanging oscilla.",
    },
  },
  "r1-i10-p4": {
    c: {
      wealth: "rich", mode: "ornamental", seed: "menander-c", features: MENANDER_FEATURES, noGeneratedPool: true,
      note: "House of the Menander (I.10.4): grand peristyle garden with perimeter gutter; planting reconstructed by analogy.",
    },
    garden: {
      wealth: "modest", mode: "production", cropKind: "kitchen", seed: "menander-service", noGeneratedPool: true, inferredMode: true,
      note: "House of the Menander (I.10.4): rear service/kitchen garden inferred from domestic service wing.",
    },
  },
  "r6-i8-p22": {
    "10": {
      wealth: "comfortable", mode: "ornamental", seed: "large-fountain-10",
      features: FOUNTAIN_HOUSE_FEATURES("large-fountain", "Garden 10, House of the Large Fountain (VI.8.22)", [2.2, 1.0]),
      note: "House of the Large Fountain (VI.8.22): small garden focused on the attested mosaic nymphaeum fountain.",
    },
  },
  "r6-i8-p23": {
    "10": {
      wealth: "comfortable", mode: "ornamental", seed: "small-fountain-10",
      features: FOUNTAIN_HOUSE_FEATURES("small-fountain", "Peristyle 10, House of the Small Fountain (VI.8.23)", [2.4, 1.4]),
      note: "House of the Small Fountain (VI.8.23): peristyle garden with attested mosaic nymphaeum fountain.",
    },
  },
};

export interface GardenSpace { room: HouseRoom; opening: Rect; kind: "peristyle" | "garden" }

/** All candidate peristyle and garden rooms with an open court (before overlap deduplication), skipping hospitia wagon yards. */
export function gardenCandidates(plan: PompeiiHouse): GardenSpace[] {
  const paved = new Set(POMPEII_HOSPITIA_SPECS[plan.id]?.yardRooms ?? []);
  const nested = new Set<string>();
  for (const outer of plan.rooms) if (outer.use === "peristyle" && outer.holes?.length) {
    for (const r of plan.rooms) if (r !== outer && outer.holes.includes(r.ring)) nested.add(r.id);
  }
  const all: GardenSpace[] = [];
  for (const room of plan.rooms) {
    if (room.use !== "peristyle" && room.use !== "garden") continue;
    if (room.use === "peristyle" && room.holes?.length) continue;
    if (paved.has(room.id)) continue;
    const opening = plan.courts[room.id] ?? courtOpening(room) ?? fallbackCourtOpening(room);
    if (opening) all.push({ room, opening, kind: room.use === "peristyle" || nested.has(room.id) ? "peristyle" : "garden" });
  }
  return all;
}

/** The planted spaces of a plan, one garden per space. Overlapping openings keep the larger space so no ground is planted twice. */
export function gardenSpaces(plan: PompeiiHouse): GardenSpace[] {
  const all = gardenCandidates(plan);
  const size = ({ opening: [l, r, a, b] }: GardenSpace): number => (r - l) * (b - a);
  const kept: GardenSpace[] = [];
  for (const s of [...all].sort((p, q) => size(q) - size(p))) {
    const clash = kept.some(({ opening: o }) => Math.min(o[1], s.opening[1]) - Math.max(o[0], s.opening[0]) > 0
      && Math.min(o[3], s.opening[3]) - Math.max(o[2], s.opening[2]) > 0);
    if (!clash) kept.push(s);
  }
  return all.filter((s) => kept.includes(s));
}

function isSeAgriZone(plotId: string): boolean {
  const m = /^r(\d+)-i(\d+)-/.exec(plotId);
  if (!m) return false;
  const reg = Number(m[1]), ins = Number(m[2]);
  return reg === 2 || (reg === 1 && ins >= 14);
}

export function specFor(plan: PompeiiHouse, space: GardenSpace): GardenSpec {
  const bySpace = GARDEN_SPECS[plan.id];
  const found = bySpace?.[space.room.id] ?? bySpace?.[space.room.use];
  if (found) return found;
  const plotM2 = Math.abs(ringArea(plan.plot));
  const courtM2 = (space.opening[1] - space.opening[0]) * (space.opening[3] - space.opening[2]);
  const rooms = plan.rooms.length;
  const hasTrade = plan.planKind === "shop-dwelling" || plan.rooms.some((r) => r.use === "bakery" || r.use === "taberna");
  const wealth: Wealth = (plotM2 > 750 || courtM2 > 120 || (space.kind === "peristyle" && rooms >= 16)) ? "rich"
    : (plotM2 > 400 || courtM2 > 55 || (space.kind === "peristyle" && courtM2 > 35)) ? "comfortable" : "modest";
  // Small/modest back gardens get simple kitchen gardens, not rich ornament; SE Region I/II open plots reflect post-62 CE agriculture.
  if (isSeAgriZone(plan.id) && (courtM2 > 90 || (space.kind === "garden" && courtM2 > 30))) {
    const cropKind: CropKind = courtM2 > 160 ? "vineyard" : "orchard";
    return {
      wealth: wealth === "rich" ? "comfortable" : wealth, mode: "production", cropKind, seed: plan.id + "/" + space.room.id,
      noGeneratedPool: true, inferredMode: true,
      note: `Inferred post-62 CE ${cropKind} in SE Pompeii agricultural zone (Venner JRA; Jashemski 1979); no individual root record.`,
    };
  }
  if (wealth === "modest" && space.kind === "garden") {
    return {
      wealth: "modest", mode: "production", cropKind: "kitchen", seed: plan.id + "/" + space.room.id,
      noGeneratedPool: true, inferredMode: true,
      note: "Inferred modest domestic kitchen garden from small house footprint and walled garden room (reconstructed by analogy).",
    };
  }
  if (hasTrade && space.kind === "garden") {
    return {
      wealth: wealth === "rich" ? "comfortable" : wealth, mode: "reused", cropKind: "kitchen", seed: plan.id + "/" + space.room.id,
      noGeneratedPool: true, inferredMode: true,
      note: "Inferred mixed kitchen/ornamental reuse behind a shop or workshop house (post-62 CE analogy).",
    };
  }
  return {
    wealth, mode: "ornamental", seed: plan.id + "/" + space.room.id, inferredMode: true,
    note: `Inferred ${wealth} ornamental ${space.kind} from house footprint (${Math.round(plotM2)} m2) and court size (${Math.round(courtM2)} m2).`,
  };
}

export function gardenInput(plan: PompeiiHouse, space: GardenSpace): GardenInput {
  const spec = specFor(plan, space), id = space.room.id;
  const doors: DoorSpot[] = plan.doors.filter(([a, b]) => a === id || b === id).map(([a, b, x, z, w]) => {
    const other = a === id ? b : a;
    return { id: other, at: [x, z] as Point2, width: spec.axial?.[other] ?? w };
  });
  return {
    id: plan.id + "/" + id, kind: space.kind, court: space.opening, ring: space.room.ring, wealth: spec.wealth, mode: spec.mode,
    ...(spec.cropKind && { cropKind: spec.cropKind }),
    compass: spec.compass ?? LOCAL_AXES, doors, features: [...(spec.features ?? [])], seed: spec.seed,
    ...(spec.attestedPlants && { attestedPlants: spec.attestedPlants }),
    ...(spec.plantingProvenance && { plantingProvenance: spec.plantingProvenance }),
    ...(spec.noGeneratedPool && { noGeneratedPool: spec.noGeneratedPool }),
    ...(spec.apron && { apron: { side: spec.apron.side, depth: spec.apron.depth, provenance: spec.apron.provenance ?? STAIR_FORECOURT } }),
  };
}
